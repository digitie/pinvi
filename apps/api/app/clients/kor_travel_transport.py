"""kor-travel-transport service export client (ADR-086) — `docs/integrations/kor-travel-transport.md`.

PinVi 서버가 transport의 token 보호 service export(`/v1/service/exports/*`)를 Map을 거치지 않고 직접 읽는다.
지금은 주유소 상세(가격 등급·지역 비교·30일 가격 이력)만 쓰고, 공항 운항·주차·지하철 시간표 export가 같은
client에 메서드로 붙는다(`_get_export`가 공통 전송·오류 의미를 맡는다).

- 인증: `X-Kor-Travel-Transport-Service-Token` 헤더. 토큰은 로그·오류 메시지에 싣지 않는다(API 호출 로그는
  URL만 남긴다). 토큰이 틀리거나 접속 주소가 allowlist 밖이면 transport는 code 없는 404(경로 은닉)나 gateway
  403을 낸다.
- 재시도 0회. 사용자가 연 시트의 요청이고 transport 쪽 handler 상한이 25초다. 연결은 짧게(2초) 끊고 읽기 상한은
  export마다 다르다(가격 분포 30초 — 식은 전국 가격 색인 첫 적재를 덮는다, 가격 이력 10초).
- worker당 동시 호출 상한(4) — 운영 gateway의 export 동시 상한(6)을 Map과 나눠 쓴다. 꽉 차면 1.5초까지 자리를
  기다리고 그래도 없으면 `BULKHEAD_FULL`이다. 전송 실패가 이어지면 회로를 연다(`_resilience.TransportCircuit`).
- 성공 응답만 process-local TTL 캐시에 둔다(5분, uni_id + 유종). 가격 통계 세대는 약 8시간 주기라 짧은 캐시로
  충분하고, 404·503은 캐시하지 않는다(다음 세대·재시도에서 풀릴 수 있다).

**경로는 이 모듈의 문자열 리터럴로만 둔다** — 검색·계약 대조가 소스에서 바로 보이게 한다.
"""

from __future__ import annotations

import asyncio
import copy
import logging
import time
from collections import OrderedDict
from collections.abc import AsyncIterator, Callable, Mapping
from contextlib import asynccontextmanager
from typing import Annotated, Any, Final

import httpx
from fastapi import Depends, FastAPI, Request, status

from app.clients._resilience import BULKHEAD_REJECTIONS, TransportCircuit
from app.core.config import Settings, settings
from app.db import session as db_session
from app.middleware.api_call_logging import ApiCallLoggingClient, api_call_event_hooks

logger = logging.getLogger(__name__)

SERVICE_TOKEN_HEADER: Final = "X-Kor-Travel-Transport-Service-Token"  # noqa: S105 - 헤더 이름
#: transport price-distribution이 받는 유종 코드 다섯 개(그 밖의 값은 transport가 422).
FUEL_PRODUCT_CODES: Final = ("B027", "D047", "B034", "K015", "C004")

_FUEL_DISTRIBUTION_PATH: Final = (
    "/v1/service/exports/fuel-stations/{station_key}/price-distribution"
)
_FUEL_HISTORY_PATH: Final = "/v1/service/exports/fuel-stations/{station_key}/price-history"

CONNECT_TIMEOUT_SECONDS: Final = 2.0
#: 가격 분포 read timeout — transport 권장 30초(최소 15초). 식은 cache 첫 요청이 transport의 code 있는 503
#: (handler 상한 25초) 대신 PinVi 쪽 timeout으로 끝나지 않게 한다.
DISTRIBUTION_READ_TIMEOUT_SECONDS: Final = 30.0
#: 가격 이력 read timeout — transport 권장 10초(문장 상한 3초 + 연결 대기 여유).
HISTORY_READ_TIMEOUT_SECONDS: Final = 10.0
#: 30일 x 유종 몇 개는 보통 한 페이지다. 넘치면 `has_more`로 잘렸음을 알린다(다음 페이지는 읽지 않는다).
HISTORY_PAGE_LIMIT: Final = 1000
_MAX_CONCURRENCY: Final = 4
#: 동시 상한이 찼을 때 자리를 기다리는 시간. 넘으면 `BULKHEAD_FULL`(대기열을 길게 두지 않는다).
_SLOT_WAIT_SECONDS: Final = 1.5
_CACHE_TTL_SECONDS: Final = 300.0
_CACHE_MAX_ENTRIES: Final = 512
#: Retry-After 상한(transport 최대값 3600초 — 공개 통계 세대 없음).
_MAX_RETRY_AFTER_SECONDS: Final = 3600


class KorTravelTransportError(Exception):
    """kor-travel-transport export 호출 실패의 베이스."""


class KorTravelTransportNotFound(KorTravelTransportError):
    """404. ``code``는 transport problem code(``STATION_NOT_FOUND`` 등). code 없는 404는 ``None``이다 —
    모르는 키일 수도, 인증 실패(경로 은닉)일 수도 있다. 뜻은 export마다 호출부가 정한다."""

    def __init__(self, message: str, *, code: str | None = None) -> None:
        super().__init__(message)
        self.code = code


class KorTravelTransportUnavailable(KorTravelTransportError):
    """지금 읽을 수 없음.

    ``code``는 transport problem code(``EXPORT_NO_PUBLISHED_STATISTICS``·``EXPORT_QUERY_TIMEOUT``·
    ``EXPORT_NO_HISTORY``·``EXPORT_BUSY``·``TRANSIENT_DB``) 또는 PinVi 쪽 분류(``UPSTREAM_AUTH``·
    ``UPSTREAM_TIMEOUT``·``UPSTREAM_UNAVAILABLE``·``UPSTREAM_REJECTED``·``UPSTREAM_CONTRACT``·
    ``BULKHEAD_FULL``·``CIRCUIT_OPEN``)다. ``retry_after``는 transport가 준 `Retry-After` 초(없으면 None).
    """

    def __init__(self, message: str, *, code: str, retry_after: int | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.retry_after = retry_after


def _problem_code(resp: httpx.Response) -> str | None:
    try:
        payload = resp.json()
    except ValueError:
        return None
    if isinstance(payload, Mapping):
        value = payload.get("code")
        if isinstance(value, str) and value:
            return value
    return None


def _retry_after(resp: httpx.Response) -> int | None:
    raw = resp.headers.get("Retry-After")
    if raw is None:
        return None
    try:
        seconds = int(raw.strip())
    except ValueError:
        return None  # HTTP-date 형식은 transport가 쓰지 않는다.
    return max(1, min(seconds, _MAX_RETRY_AFTER_SECONDS))


class _TtlCache:
    """성공 응답 본문만 담는 TTL + LRU. 멀티 워커 공유는 하지 않는다."""

    def __init__(self, *, ttl_seconds: float, max_entries: int, clock: Callable[[], float]) -> None:
        self._ttl = ttl_seconds
        self._max = max(1, max_entries)
        self._clock = clock
        self._store: OrderedDict[tuple[str, ...], tuple[float, dict[str, Any]]] = OrderedDict()

    def get(self, key: tuple[str, ...]) -> dict[str, Any] | None:
        hit = self._store.get(key)
        if hit is None:
            return None
        expires_at, body = hit
        if self._clock() >= expires_at:
            del self._store[key]
            return None
        self._store.move_to_end(key)
        # 호출자가 본문을 고쳐도 캐시가 오염되지 않게 사본을 준다.
        return copy.deepcopy(body)

    def put(self, key: tuple[str, ...], body: dict[str, Any]) -> None:
        if self._ttl <= 0:
            return
        self._store[key] = (self._clock() + self._ttl, copy.deepcopy(body))
        self._store.move_to_end(key)
        while len(self._store) > self._max:
            self._store.popitem(last=False)


class KorTravelTransportClient:
    """transport service export 읽기 전용 client (httpx.AsyncClient 1개)."""

    def __init__(
        self,
        http: httpx.AsyncClient,
        *,
        service_token: str,
        max_concurrent_requests: int = _MAX_CONCURRENCY,
        slot_wait_seconds: float = _SLOT_WAIT_SECONDS,
        cache_ttl_seconds: float = _CACHE_TTL_SECONDS,
        cache_max_entries: int = _CACHE_MAX_ENTRIES,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        token = service_token.strip()
        if not token:
            raise ValueError("kor-travel-transport service token이 비어 있습니다.")
        if max_concurrent_requests < 1:
            raise ValueError("max_concurrent_requests는 양수여야 합니다.")
        self._http = http
        self._headers = {SERVICE_TOKEN_HEADER: token}
        self._slots = asyncio.Semaphore(max_concurrent_requests)
        self._slot_wait_seconds = slot_wait_seconds
        self._circuit = TransportCircuit(clock=clock)
        self._cache = _TtlCache(
            ttl_seconds=cache_ttl_seconds, max_entries=cache_max_entries, clock=clock
        )

    async def aclose(self) -> None:
        await self._http.aclose()

    async def _get_export(
        self,
        path: str,
        *,
        params: Mapping[str, str | int] | None = None,
        read_timeout: float,
    ) -> dict[str, Any]:
        """export GET 하나. 200 본문 dict를 돌려주고 나머지는 위 예외로 바꾼다."""
        try:
            # 식은 cache의 가격 분포 한 건이 수 초를 잡을 수 있다 — 바로 거절하지 않고 잠깐 기다린다.
            await asyncio.wait_for(self._slots.acquire(), timeout=self._slot_wait_seconds)
        except TimeoutError as exc:
            BULKHEAD_REJECTIONS.labels(provider="kor_travel_transport", scope="all").inc()
            raise KorTravelTransportUnavailable(
                "kor-travel-transport 동시 호출 상한 — 호출하지 않음", code="BULKHEAD_FULL"
            ) from exc
        try:
            token = self._circuit.acquire()
            if token is None:
                raise KorTravelTransportUnavailable(
                    "kor-travel-transport 회로 열림 — 호출하지 않음", code="CIRCUIT_OPEN"
                )
            try:
                resp = await self._http.get(
                    path,
                    params=dict(params) if params else None,
                    headers=self._headers,
                    timeout=httpx.Timeout(read_timeout, connect=CONNECT_TIMEOUT_SECONDS),
                )
            except httpx.TimeoutException as exc:
                if self._circuit.failure(token):
                    logger.warning("kor_travel_transport.circuit_open")
                raise KorTravelTransportUnavailable(
                    f"kor-travel-transport 시간 초과({type(exc).__name__})", code="UPSTREAM_TIMEOUT"
                ) from exc
            except httpx.HTTPError as exc:
                if self._circuit.failure(token):
                    logger.warning("kor_travel_transport.circuit_open")
                raise KorTravelTransportUnavailable(
                    f"kor-travel-transport 요청 실패({type(exc).__name__})",
                    code="UPSTREAM_UNAVAILABLE",
                ) from exc
            except BaseException:
                self._circuit.release(token)
                raise
            # 응답이 왔다 — code 있는 503(세대 없음·문장 상한)은 연결 장애가 아니라 회로를 열지 않는다.
            if (
                resp.status_code >= status.HTTP_500_INTERNAL_SERVER_ERROR
                and _problem_code(resp) is None
            ):
                if self._circuit.failure(token):
                    logger.warning("kor_travel_transport.circuit_open")
            else:
                self._circuit.success(token)
            return self._unwrap(resp)
        finally:
            self._slots.release()

    @staticmethod
    def _unwrap(resp: httpx.Response) -> dict[str, Any]:
        sc = resp.status_code
        kind = "price-distribution" if resp.request.url.path.endswith("distribution") else "export"
        if sc == status.HTTP_200_OK:
            try:
                body = resp.json()
            except ValueError as exc:
                raise KorTravelTransportUnavailable(
                    "kor-travel-transport 응답이 JSON이 아닙니다.", code="UPSTREAM_CONTRACT"
                ) from exc
            if not isinstance(body, dict):
                raise KorTravelTransportUnavailable(
                    "kor-travel-transport 응답 셰입이 다릅니다.", code="UPSTREAM_CONTRACT"
                )
            return body
        code = _problem_code(resp)
        if sc == status.HTTP_404_NOT_FOUND:
            raise KorTravelTransportNotFound(f"kor-travel-transport 404 ({kind})", code=code)
        if sc in (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN):
            # 토큰 미주입·allowlist 밖(gateway 403)이 가장 흔한 원인이다. 토큰 값은 남기지 않는다.
            logger.warning("kor_travel_transport.auth_rejected", extra={"status": sc, "kind": kind})
            raise KorTravelTransportUnavailable(
                f"kor-travel-transport {sc} ({kind})", code="UPSTREAM_AUTH"
            )
        if sc >= status.HTTP_500_INTERNAL_SERVER_ERROR:
            logger.info(
                "kor_travel_transport.unavailable",
                extra={"status": sc, "kind": kind, "code": code},
            )
            raise KorTravelTransportUnavailable(
                f"kor-travel-transport {sc} ({kind})",
                code=code
                or (
                    "UPSTREAM_TIMEOUT"
                    if sc == status.HTTP_504_GATEWAY_TIMEOUT
                    else "UPSTREAM_UNAVAILABLE"
                ),
                retry_after=_retry_after(resp),
            )
        # PinVi가 입력을 먼저 검증하므로 그 밖의 응답(304·409·422 등)은 계약 어긋남이다.
        logger.warning(
            "kor_travel_transport.rejected", extra={"status": sc, "kind": kind, "code": code}
        )
        raise KorTravelTransportUnavailable(
            f"kor-travel-transport {sc} ({kind})", code="UPSTREAM_REJECTED"
        )

    # ── 주유소 상세 (transport `docs/service-fuel-station-detail.md`) ─────────────────────

    async def fuel_price_distribution(
        self, station_key: str, *, product_code: str | None = None
    ) -> dict[str, Any]:
        """가격 등급·지역 비교·시군구 분포. 본문 = ``{meta, station_key, station, distribution}``.

        ``product_code``를 빼면 transport가 휘발유(팔지 않으면 경유→고급휘발유→LPG→등유)를 고른다.
        """
        if product_code is not None and product_code not in FUEL_PRODUCT_CODES:
            raise ValueError(f"지원하지 않는 유종 코드: {product_code!r}")
        key = ("fuel-distribution", station_key, product_code or "")
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        body = await self._get_export(
            _FUEL_DISTRIBUTION_PATH.format(station_key=station_key),
            params={"product_code": product_code} if product_code else None,
            read_timeout=DISTRIBUTION_READ_TIMEOUT_SECONDS,
        )
        self._cache.put(key, body)
        return body

    async def fuel_price_history(self, station_key: str) -> dict[str, Any]:
        """최근 30일(transport 기본 창) 모든 유종 가격 이력. 본문 = ``{meta, station_key, items, has_more}``.

        ``items``는 최신순이고 ``price``는 null일 수 있다.
        """
        key = ("fuel-history", station_key)
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        body = await self._get_export(
            _FUEL_HISTORY_PATH.format(station_key=station_key),
            params={"limit": HISTORY_PAGE_LIMIT},
            read_timeout=HISTORY_READ_TIMEOUT_SECONDS,
        )
        self._cache.put(key, body)
        return body


def transport_exports_configured(app_settings: Settings) -> bool:
    """base URL과 service token이 둘 다 있어야 켜진다(공백뿐인 값은 빈 값 = 꺼짐, 설정 검증이 막는다)."""
    token = app_settings.pinvi_kor_travel_transport_service_token
    return bool(
        app_settings.pinvi_kor_travel_transport_base_url.strip()
        and token is not None
        and token.get_secret_value().strip()
    )


def transport_exports_half_configured(app_settings: Settings) -> bool:
    """URL과 token 중 하나만 있다 — 배선 실수다(기능은 꺼진 채). 기동 때 경고한다."""
    token = app_settings.pinvi_kor_travel_transport_service_token
    has_url = bool(app_settings.pinvi_kor_travel_transport_base_url.strip())
    has_token = bool(token is not None and token.get_secret_value().strip())
    return has_url != has_token


def create_kor_travel_transport_client(app_settings: Settings) -> KorTravelTransportClient | None:
    """설정이 없으면 None(기능 꺼짐)."""
    token = app_settings.pinvi_kor_travel_transport_service_token
    if token is None or not transport_exports_configured(app_settings):
        return None
    http = ApiCallLoggingClient(
        base_url=app_settings.pinvi_kor_travel_transport_base_url.strip(),
        timeout=httpx.Timeout(HISTORY_READ_TIMEOUT_SECONDS, connect=CONNECT_TIMEOUT_SECONDS),
        event_hooks=api_call_event_hooks(
            db_session.async_session_factory, provider="kor_travel_transport"
        ),
    )
    return KorTravelTransportClient(http, service_token=token.get_secret_value())


@asynccontextmanager
async def kor_travel_transport_client_lifespan(app: FastAPI) -> AsyncIterator[None]:
    client = create_kor_travel_transport_client(settings)
    app.state.kor_travel_transport_client = client
    if client is None:
        if transport_exports_half_configured(settings):
            logger.warning(
                "kor_travel_transport.half_configured",
                extra={"detail": "BASE_URL과 SERVICE_TOKEN 중 하나만 설정됨 — 기능 꺼짐"},
            )
        else:
            logger.info("kor_travel_transport.disabled")
    else:
        base_url = settings.pinvi_kor_travel_transport_base_url.strip()
        logger.info(
            "kor_travel_transport.client_ready",
            extra={"base_url": base_url, "scheme": base_url.split("://", 1)[0]},
        )
    try:
        yield
    finally:
        if client is not None:
            await client.aclose()
        app.state.kor_travel_transport_client = None


def get_optional_kor_travel_transport_client(request: Request) -> KorTravelTransportClient | None:
    client = getattr(request.app.state, "kor_travel_transport_client", None)
    return client if isinstance(client, KorTravelTransportClient) else None


OptionalKorTravelTransportClientDep = Annotated[
    KorTravelTransportClient | None, Depends(get_optional_kor_travel_transport_client)
]
