"""kor-travel-geo v2 REST client (geocoding/주소/행정구역) — `docs/integrations/kor-travel-geo.md`.

ADR-025: 사용자 대면 geocoding은 `kor-travel-geo`의 v2 REST API를 직접 HTTP 호출한다.
in-process import / DB 직접 접근을 사용자 경로에서 쓰지 않는다. 좌표는 항상 `(lon, lat)`.

응답 최상위는 kor-travel-map과 달리 공통 헤더 `{status, query_id, input, ...}` 형태(envelope
`data` 없음). geocode/reverse/search는 `candidates[]`를, `/v2/regions/within-radius`는
level별 그룹 배열(`center, radius_km, sido[], sigungu[], emd[]`)을 함께 싣는다(geo ADR-060·062).
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import AsyncIterator, Callable, Mapping, Sequence
from contextlib import asynccontextmanager
from typing import Annotated, Any, Literal

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, status
from kortravelcommon.backoff import exponential_delay, retry_after_seconds
from kortravelcommon.circuit import TransportCircuit

from app.clients._resilience import BULKHEAD_REJECTIONS
from app.core.config import Settings, settings
from app.middleware.api_call_logging import ApiCallLoggingClient, api_call_event_hooks

logger = logging.getLogger(__name__)

#: geo가 동시 조회 제한으로 거절했을 때(429)의 내부 code. 공개 응답에는 싣지 않는다.
GEO_BUSY_CODE = "UPSTREAM_BUSY"
#: 429 뒤 기다렸다 한 번 다시 보내는 간격의 상한(초). geo가 더 오래 기다리라고 하면 다시 보내지 않는다.
_BUSY_RETRY_MAX_SECONDS = 1.0
#: 첫 429를 받기까지 이만큼(초) 지났으면 다시 보내지 않는다. 재시도까지 합친 시간은 이 값 + 대기 1초 +
#: 한 번의 제한 시간을 넘지 않는다.
_BUSY_RETRY_DEADLINE_SECONDS = 2.5

#: 실패를 함께 세는 조회의 묶음.
CircuitName = Literal["screen", "background", "safety"]


class KorTravelGeoError(Exception):
    """kor-travel-geo 호출 실패의 베이스."""


class KorTravelGeoUnavailable(KorTravelGeoError):
    """타임아웃 / 연결 실패 / 5xx / 429 (재시도 소진)."""

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        retry_after_seconds: float | None = None,
        attempts_left: int = 0,
    ) -> None:
        self.code = code
        #: geo가 429에 실은 ``Retry-After``(초). 없으면 None.
        self.retry_after_seconds = retry_after_seconds
        #: 429를 받았을 때 이 호출에 남아 있던 전송 횟수.
        self.attempts_left = attempts_left
        super().__init__(message)


class KorTravelGeoBadRequest(KorTravelGeoError):
    """4xx 요청 오류."""

    def __init__(self, message: str, *, code: str | None = None) -> None:
        self.code = code
        super().__init__(message)


class KorTravelGeoClient:
    """kor-travel-geo v2 REST 전송 전용 client (httpx.AsyncClient 1개)."""

    def __init__(
        self,
        http: httpx.AsyncClient,
        *,
        api_key: str | None = None,
        max_attempts: int = 3,
        backoff_base_seconds: float = 0.2,
        max_concurrent_requests: int = 16,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._http = http
        self._api_key = (api_key or "").strip()
        self._max_attempts = max(1, max_attempts)
        self._backoff_base_seconds = backoff_base_seconds
        if max_concurrent_requests < 1:
            raise ValueError("max_concurrent_requests는 양수여야 합니다.")
        self._slots = asyncio.Semaphore(max_concurrent_requests)
        self._clock = clock
        # 배경 조회는 제한 시간이 짧아 먼저 끊긴다. 그 실패가 화면 조회의 회로를 열지 않게 따로 둔다. 일정의 산불위험예보도 산사태 안내의 회로를
        # 열지 않게 나눈다.
        self._circuits: dict[CircuitName, TransportCircuit] = {
            name: TransportCircuit(clock=clock) for name in ("screen", "background", "safety")
        }

    async def aclose(self) -> None:
        await self._http.aclose()

    async def _post(
        self,
        path: str,
        payload: Mapping[str, Any],
        *,
        max_attempts: int | None = None,
        attempt_timeout_seconds: float | None = None,
        circuit: CircuitName = "screen",
    ) -> dict[str, Any]:
        """한 번 보내고, geo가 붐벼 거절(429)했으면 짧게 기다려 한 번만 더 보낸다.

        기다리는 동안 동시 호출 자리를 놓는다. 쥐고 기다리면 붐비지 않는 다른 조회까지 막힌다.
        """
        guard = self._circuits[circuit]
        started = self._clock()
        try:
            return await self._send(
                guard,
                path,
                payload,
                max_attempts=max_attempts,
                attempt_timeout_seconds=attempt_timeout_seconds,
            )
        except KorTravelGeoUnavailable as exc:
            wait = max(self._backoff_base_seconds, exc.retry_after_seconds or 0.0)
            if (
                exc.code != GEO_BUSY_CODE
                or exc.attempts_left < 1
                or wait > _BUSY_RETRY_MAX_SECONDS
                or self._clock() - started > _BUSY_RETRY_DEADLINE_SECONDS
            ):
                raise
        await asyncio.sleep(wait)
        return await self._send(
            guard,
            path,
            payload,
            max_attempts=1,
            attempt_timeout_seconds=attempt_timeout_seconds,
        )

    async def _send(
        self,
        circuit: TransportCircuit,
        path: str,
        payload: Mapping[str, Any],
        *,
        max_attempts: int | None,
        attempt_timeout_seconds: float | None,
    ) -> dict[str, Any]:
        """자리와 회로를 얻어 보내고 결과를 회로에 알린다."""
        if self._slots.locked():
            BULKHEAD_REJECTIONS.labels(provider="kor_travel_geo", scope="all").inc()
            raise KorTravelGeoUnavailable(
                "kor-travel-geo 동시 호출 상한 — 호출하지 않음", code="BULKHEAD_FULL"
            )
        async with self._slots:
            token = circuit.acquire()
            if token is None:
                raise KorTravelGeoUnavailable(
                    "kor-travel-geo 회로 열림 — 호출하지 않음", code="CIRCUIT_OPEN"
                )
            try:
                result = await self._post_with_retries(
                    path,
                    payload,
                    max_attempts=max_attempts,
                    attempt_timeout_seconds=attempt_timeout_seconds,
                )
            except KorTravelGeoUnavailable as exc:
                if exc.code in {"POOL_TIMEOUT", "AUTH_NOT_CONFIGURED"}:
                    circuit.release(token)
                elif exc.code == GEO_BUSY_CODE:
                    # geo가 답했으므로 전송 실패로 세지 않는다. 회로가 열리면 다른 조회까지 막힌다.
                    circuit.success(token)
                else:
                    circuit.failure(token)
                raise
            except KorTravelGeoBadRequest:
                circuit.success(token)
                raise
            except BaseException:
                circuit.release(token)
                raise
            circuit.success(token)
            return result

    async def _post_with_retries(
        self,
        path: str,
        payload: Mapping[str, Any],
        *,
        max_attempts: int | None = None,
        attempt_timeout_seconds: float | None = None,
    ) -> dict[str, Any]:
        """transient(타임아웃/연결/5xx) 시 지수 백오프 재시도 후 최상위 dict 반환.

        429는 여기서 기다리지 않고 바로 올린다(``_post``가 자리를 놓고 한 번 다시 보낸다).
        `max_attempts`/`attempt_timeout_seconds`는 호출 단위 덮어쓰기다(기본은 client 설정).
        """
        last: KorTravelGeoUnavailable | None = None
        body = {k: v for k, v in payload.items() if v is not None}
        attempts = self._max_attempts if max_attempts is None else max(1, max_attempts)
        request_timeout: Any = (
            httpx.USE_CLIENT_DEFAULT if attempt_timeout_seconds is None else attempt_timeout_seconds
        )
        for attempt in range(attempts):
            try:
                resp = await self._http.post(
                    path, headers=self._auth_headers(), json=body, timeout=request_timeout
                )
            except httpx.PoolTimeout as exc:
                raise KorTravelGeoUnavailable(
                    f"kor-travel-geo 연결 풀 대기 초과({path})", code="POOL_TIMEOUT"
                ) from exc
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last = KorTravelGeoUnavailable(f"kor-travel-geo 요청 실패({path}): {exc!r}")
            else:
                if resp.status_code >= status.HTTP_500_INTERNAL_SERVER_ERROR:
                    last = KorTravelGeoUnavailable(f"kor-travel-geo {resp.status_code} ({path})")
                elif resp.status_code == status.HTTP_429_TOO_MANY_REQUESTS:
                    logger.warning(
                        "kor_travel_geo.unavailable", extra={"path": path, "code": GEO_BUSY_CODE}
                    )
                    raise KorTravelGeoUnavailable(
                        f"kor-travel-geo 동시 조회 제한({path})",
                        code=GEO_BUSY_CODE,
                        retry_after_seconds=retry_after_seconds(resp.headers.get("Retry-After")),
                        attempts_left=attempts - attempt - 1,
                    )
                else:
                    return self._unwrap(resp)
            if attempt + 1 < attempts:
                await asyncio.sleep(exponential_delay(self._backoff_base_seconds, attempt))
        logger.warning(
            "kor_travel_geo.unavailable", extra={"path": path, "code": last.code if last else None}
        )
        raise last or KorTravelGeoUnavailable(f"kor-travel-geo 요청 실패({path})")

    @staticmethod
    def _unwrap(resp: httpx.Response) -> dict[str, Any]:
        sc = resp.status_code
        if sc >= status.HTTP_400_BAD_REQUEST:
            raise KorTravelGeoBadRequest(f"kor-travel-geo {sc}", code=_error_code(resp))
        body = resp.json()
        if not isinstance(body, dict):
            raise KorTravelGeoError(f"예상치 못한 응답 셰입({resp.request.url.path})")
        return body

    def _auth_headers(self) -> dict[str, str]:
        if not self._api_key:
            raise KorTravelGeoUnavailable(
                "kor-travel-geo v2 공개 API key가 설정되지 않았습니다.", code="AUTH_NOT_CONFIGURED"
            )
        return {"X-KTG-API-Key": self._api_key}

    # ── v2 endpoint (docs/integrations/kor-travel-geo.md §3) ───────────────────

    async def geocode(
        self,
        *,
        query: str,
        sig_cd: str | None = None,
        bjd_cd: str | None = None,
        limit: int | None = None,
    ) -> dict[str, Any]:
        """주소 → 좌표. data = {status, query_id, input, candidates[]}."""
        return await self._post(
            "/v2/geocode",
            {"query": query, "sig_cd": sig_cd, "bjd_cd": bjd_cd, "limit": limit},
        )

    async def reverse(
        self,
        *,
        lon: float,
        lat: float,
        radius_m: int | None = None,
        include_region: bool = True,
        include_zipcode: bool = True,
        max_attempts: int | None = None,
        attempt_timeout_seconds: float | None = None,
        background: bool = False,
    ) -> dict[str, Any]:
        """좌표 → 주소/행정구역. data = {status, candidates[]}.

        장소 시도 배경 조회(`services/poi_region`)는 `max_attempts=1`과 짧은 timeout을 넘기고,
        `background=True`로 화면 조회와 다른 회로를 쓴다.
        """
        return await self._post(
            "/v2/reverse",
            {
                "lon": lon,
                "lat": lat,
                "radius_m": radius_m,
                "include_region": include_region,
                "include_zipcode": include_zipcode,
            },
            max_attempts=max_attempts,
            attempt_timeout_seconds=attempt_timeout_seconds,
            circuit="background" if background else "screen",
        )

    async def search(
        self,
        *,
        query: str,
        kind: str | None = None,
        sig_cd: str | None = None,
        page: int | None = None,
        size: int | None = None,
        max_attempts: int | None = None,
        attempt_timeout_seconds: float | None = None,
    ) -> dict[str, Any]:
        """주소/도로명/행정구역/장소 검색(자동완성). data = {status, total, candidates[]}.

        자동완성 호출부는 `max_attempts=1`과 짧은 `attempt_timeout_seconds`를 넘긴다 — 짧은 검색어에서 geo가
        DB statement timeout(504 E0504)을 내면 그건 재시도해도 같은 결과다.
        """
        return await self._post(
            "/v2/search",
            {"query": query, "type": kind, "sig_cd": sig_cd, "page": page, "size": size},
            max_attempts=max_attempts,
            attempt_timeout_seconds=attempt_timeout_seconds,
        )

    async def regions_within_radius(
        self,
        *,
        lon: float,
        lat: float,
        radius_km: float,
        levels: Sequence[str] | None = None,
        max_attempts: int | None = None,
        attempt_timeout_seconds: float | None = None,
        circuit: CircuitName = "screen",
    ) -> dict[str, Any]:
        """좌표 반경 내 행정구역(level별 그룹).

        v2 계약: `radius_km`(≤500) + `levels`(sido|sigungu|emd, 비어있지 않음).
        data = {status, center, radius_km, sido[], sigungu[], emd[]} (구 candidate[] 폐지).
        `circuit`은 실패를 함께 세는 묶음이다. 화면 밖의 조회는 화면의 회로를 열지 않게 다른 이름을 쓴다.
        """
        return await self._post(
            "/v2/regions/within-radius",
            {
                "lon": lon,
                "lat": lat,
                "radius_km": radius_km,
                "levels": list(levels) if levels else None,
            },
            max_attempts=max_attempts,
            attempt_timeout_seconds=attempt_timeout_seconds,
            circuit=circuit,
        )

    async def healthz(self) -> dict[str, Any]:
        # 진단 GET도 같은 provider 상한을 쓴다. 본 요청의 회로 판정은 변경하지 않는다.
        if self._slots.locked():
            BULKHEAD_REJECTIONS.labels(provider="kor_travel_geo", scope="all").inc()
            raise KorTravelGeoUnavailable(
                "kor-travel-geo 동시 호출 상한 — 호출하지 않음", code="BULKHEAD_FULL"
            )
        async with self._slots:
            resp = await self._http.get("/v1/healthz")
            body = resp.json()
            return body if isinstance(body, dict) else {"status": "unknown"}


def _error_code(resp: httpx.Response) -> str | None:
    try:
        payload = resp.json()
    except ValueError:
        return None
    if isinstance(payload, Mapping):
        for key in ("code", "error_code"):
            value = payload.get(key)
            if isinstance(value, str):
                return value
        error = payload.get("error")
        if isinstance(error, Mapping) and isinstance(error.get("code"), str):
            return str(error["code"])
    return None


def create_kor_travel_geo_client(app_settings: Settings) -> KorTravelGeoClient:
    http = ApiCallLoggingClient(
        base_url=app_settings.pinvi_kor_travel_geo_base_url,
        timeout=app_settings.pinvi_kor_travel_geo_timeout_seconds,
        event_hooks=api_call_event_hooks(provider="kor_travel_geo"),
    )
    return KorTravelGeoClient(
        http,
        api_key=(
            app_settings.pinvi_kor_travel_geo_api_key.get_secret_value()
            if app_settings.pinvi_kor_travel_geo_api_key is not None
            else ""
        ),
        max_attempts=app_settings.pinvi_kor_travel_geo_max_attempts,
        max_concurrent_requests=app_settings.pinvi_kor_travel_geo_max_concurrency,
    )


@asynccontextmanager
async def kor_travel_geo_client_lifespan(app: FastAPI) -> AsyncIterator[None]:
    client = create_kor_travel_geo_client(settings)
    app.state.kor_travel_geo_client = client
    logger.info(
        "kor_travel_geo.client_ready", extra={"base_url": settings.pinvi_kor_travel_geo_base_url}
    )
    try:
        yield
    finally:
        await client.aclose()
        app.state.kor_travel_geo_client = None


def get_kor_travel_geo_client(request: Request) -> KorTravelGeoClient:
    client = getattr(request.app.state, "kor_travel_geo_client", None)
    if not isinstance(client, KorTravelGeoClient):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "GEOCODING_SERVICE_UNAVAILABLE",
                "message": "geocoding 서비스가 일시적으로 사용 불가합니다.",
            },
        )
    return client


KorTravelGeoClientDep = Annotated[KorTravelGeoClient, Depends(get_kor_travel_geo_client)]
