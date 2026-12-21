"""여행과 공유 화면, 장소와 관리자, 영역 관측을 위한 Weather 인증 클라이언트.

공개 REST client(`kor_travel_weather.py`, 인증 없음·재시도 있음)와 **따로** 둔다. 이 표면은 token이 있어야 열리고
재시도하지 않으며 오류 의미가 다르다. 설계는 transport export client(`kor_travel_transport.py`)와 같다.

- 인증: `x-kor-travel-weather-service-token` 헤더. 토큰은 로그·오류 메시지에 싣지 않는다(API 호출 로그는 URL만 남긴다).
  없거나 틀리면 401, 운영에서 weather 쪽 token이 설정되지 않았으면 표면이 꺼져 404 ``Not Found``다(옛 weather의 라우트
  부재도 같은 404다) — 둘 다 "모른다"(``Unavailable``)로 올린다. ``/resolve``의 "반경 안에 위치 없음" 404만
  ``NotFound``다. weather는 두 404에 같은 problem code(``HTTP_ERROR``)를 주므로 ``detail`` 문장(``Not Found``)으로 가른다.
- 재시도 0회. 사용자가 연 화면의 요청이고 weather DB 경로의 마감이 15초다. 연결 2초, 읽기 20초(weather 권장).
- worker당 동시 상한 4. 꽉 차면 1.5초까지 자리를 기다리고 그래도 없으면 ``BULKHEAD_FULL``이다. 전송 실패·code 없는
  5xx가 이어지면 회로를 연다(`kortravelcommon.circuit.TransportCircuit`, 3회 → 120초). code 있는 503(``DETAIL_UNAVAILABLE`` —
  weather는 살아 있다)은 회로에 세지 않는다.
- 503은 `Retry-After`(weather는 5초)를 그대로 ``retry_after``로 싣는다.
- ``/resolve`` 결과(원천 위치 집합)만 process-local TTL 캐시에 둔다(좌표 + 반경, 10분). 값 묶음(``/locations/batch``)은
  캐시하지 않는다 — weather가 Valkey 세대를 읽으므로 PinVi가 한 겹 더 두면 신선도 문구가 거짓이 된다(ADR-076과 같은 이유).

**경로는 이 모듈의 문자열 리터럴로만 둔다** — 계약 게이트(`test_kor_travel_weather_detail_contract.py`)가 vendored
weather OpenAPI와 대조한다.
"""

from __future__ import annotations

import asyncio
import json as json_codec
import logging
import math
import re
import time
from collections import OrderedDict
from collections.abc import AsyncIterator, Callable, Mapping, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Any, Final, Literal

import httpx
from fastapi import Depends, FastAPI, Request, status
from kortravelcommon.backoff import retry_after_integer
from kortravelcommon.circuit import TransportCircuit
from kortravelcommon.feature import GeoPoint

from app.clients._resilience import BULKHEAD_REJECTIONS
from app.core.config import Settings, settings
from app.middleware.api_call_logging import ApiCallLoggingClient, api_call_event_hooks

logger = logging.getLogger(__name__)

SERVICE_TOKEN_HEADER: Final = "x-kor-travel-weather-service-token"  # noqa: S105 - 헤더 이름

_RESOLVE_PATH: Final = "/v1/service/weather/resolve"
_BATCH_PATH: Final = "/v1/service/weather/locations/batch"

DetailSection = Literal["current", "forecasts", "daily_summaries", "alerts"]
DetailForecastStyle = Literal["ultra_short", "short", "mid", "external"]

#: ``POST /locations/batch`` ``location_ids`` 상한(weather `DetailBatchRequest.location_ids.maxItems`).
MAX_BATCH_IDS: Final = 50
#: ``daily_days`` 범위(weather `DetailBatchRequest.daily_days`, 오늘 포함).
MAX_DAILY_DAYS: Final = 14
#: ``/resolve`` ``radius_m`` 상한(100 km).
MAX_RADIUS_M: Final = 100_000.0
DEFAULT_RADIUS_M: Final = 20_000.0
#: ``/resolve`` 좌표 범위(weather 계약 — 밖이면 422다).
LAT_RANGE: Final = (33.0, 43.0)
LON_RANGE: Final = (124.0, 132.0)

CONNECT_TIMEOUT_SECONDS: Final = 2.0
#: weather 권장 read timeout — DB 경로 마감(15초)보다 길게 잡아 code 있는 503이 PinVi timeout보다 먼저 닿게 한다.
READ_TIMEOUT_SECONDS: Final = 20.0
_MAX_CONCURRENCY: Final = 4
_SLOT_WAIT_SECONDS: Final = 1.5
RESOLVE_CACHE_TTL_SECONDS: Final = 600.0
_CACHE_MAX_ENTRIES: Final = 1024
#: Retry-After 상한(초). weather는 5초를 준다.
_MAX_RETRY_AFTER_SECONDS: Final = 3600
#: weather가 라우트 부재·운영 token 미설정에 주는 404 ``detail``(FastAPI/Starlette 기본 문장).
_ROUTE_NOT_FOUND_DETAIL: Final = "Not Found"
#: 인증 거절·표면 꺼짐을 기억하는 시간(초). weather 쪽 token이 빠졌을 때 상세를 열 때마다 왕복하지 않게 한다.
LATCH_SECONDS: Final = 60.0
_LATCHED_CODES: Final = frozenset({"UPSTREAM_AUTH", "UPSTREAM_DISABLED"})
#: 부분이 "모른다"인 상태(weather ADR-107 — `unavailable`·`not_loaded`는 "없다"가 아니다).
UNKNOWN_STATUSES: Final = frozenset({"not_loaded", "unavailable"})
#: resolve가 부분마다 고르는 예보 style — 배치 묶음의 `forecasts.<style>`과 같은 이름이다.
FORECAST_STYLES: Final[tuple[str, ...]] = ("ultra_short", "short", "mid", "external")


def weather_in_bounds(lat: float, lon: float) -> bool:
    """Weather의 서비스 범위는 Pinvi 저장 좌표보다 북쪽으로 넓다."""
    try:
        point = GeoPoint(lat=lat, lon=lon)
    except (TypeError, ValueError, OverflowError):
        return False
    return point.in_bounds(
        west=LON_RANGE[0], south=LAT_RANGE[0], east=LON_RANGE[1], north=LAT_RANGE[1]
    )


class KorTravelWeatherDetailError(Exception):
    """weather service 상세 읽기 실패의 베이스."""


class KorTravelWeatherDetailNotFound(KorTravelWeatherDetailError):
    """``/resolve`` 404 — 요청 반경 안에 활성 위치가 없다(확인된 "없음")."""


class KorTravelWeatherDetailUnavailable(KorTravelWeatherDetailError):
    """지금 읽을 수 없음("모른다" — "없다"가 아니다).

    ``code``는 weather problem code(``DETAIL_UNAVAILABLE``) 또는 PinVi 쪽 분류(``UPSTREAM_AUTH``·``UPSTREAM_DISABLED``·
    ``UPSTREAM_TIMEOUT``·``UPSTREAM_UNAVAILABLE``·``UPSTREAM_REJECTED``·``UPSTREAM_CONTRACT``·``BULKHEAD_FULL``·
    ``CIRCUIT_OPEN``)다. ``retry_after``는 weather가 준 `Retry-After` 초(없으면 None).
    """

    def __init__(self, message: str, *, code: str, retry_after: int | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.retry_after = retry_after


@dataclass(frozen=True, slots=True)
class ResolvePick:
    """resolve가 부분 하나에 고른 위치(값이 실제로 있는 가장 가까운 위치)와 그 상태."""

    status: str
    location_id: str | None


@dataclass(frozen=True, slots=True)
class ResolvedSources:
    """``/resolve``에서 PinVi가 쓰는 것만 — 원천 위치 집합과 부분별 선택.

    ``picks`` 키는 ``current``·``forecasts.<style>``·``daily_summaries``다.
    """

    source_location_ids: tuple[str, ...]
    picks: Mapping[str, ResolvePick]

    @property
    def degraded(self) -> bool:
        """어느 부분이든 "모른다"면 True — 그런 해석은 캐시하지 않는다."""
        return any(pick.status in UNKNOWN_STATUSES for pick in self.picks.values())


def _contract(message: str) -> KorTravelWeatherDetailUnavailable:
    return KorTravelWeatherDetailUnavailable(message, code="UPSTREAM_CONTRACT")


def _parse_pick(raw: object, *, part: str) -> ResolvePick:
    if not isinstance(raw, Mapping) or not isinstance(raw.get("status"), str):
        raise _contract(f"weather resolve 응답의 {part} 선택이 object가 아닙니다.")
    source = raw.get("source")
    location_id: str | None = None
    if source is not None:
        if not isinstance(source, Mapping) or not isinstance(source.get("location_id"), str):
            raise _contract(f"weather resolve 응답의 {part}.source가 맞지 않습니다.")
        location_id = source["location_id"]
    if raw["status"] not in {"ok", "no_data", *UNKNOWN_STATUSES} or (raw["status"] == "ok") != bool(
        location_id
    ):
        raise _contract(f"weather resolve 응답의 {part} 상태와 선택이 맞지 않습니다.")
    return ResolvePick(status=raw["status"], location_id=location_id)


def parse_resolved(data: Mapping[str, Any]) -> ResolvedSources:
    """resolve ``data``에서 위치 집합과 부분별 선택만 꺼낸다(계약이 어긋나면 ``UPSTREAM_CONTRACT``)."""
    raw_ids = data.get("source_location_ids")
    if (
        not isinstance(raw_ids, list)
        or not raw_ids
        or not all(isinstance(i, str) and i.strip() for i in raw_ids)
    ):
        raise _contract("weather resolve 응답의 source_location_ids가 문자열 배열이 아닙니다.")
    forecasts = data.get("forecasts")
    if not isinstance(forecasts, Mapping):
        raise _contract("weather resolve 응답의 forecasts가 object가 아닙니다.")
    picks = {
        "current": _parse_pick(data.get("current"), part="current"),
        "daily_summaries": _parse_pick(data.get("daily_summaries"), part="daily_summaries"),
    }
    for style in FORECAST_STYLES:
        picks[f"forecasts.{style}"] = _parse_pick(forecasts.get(style), part=f"forecasts.{style}")
    if any(p.location_id and p.location_id not in raw_ids for p in picks.values()):
        raise _contract("weather가 선택한 지점이 원천 목록에 없습니다.")
    return ResolvedSources(source_location_ids=tuple(dict.fromkeys(raw_ids)), picks=picks)


def _checked_resolution(
    data: Mapping[str, Any], lat: float, lon: float, radius_m: float
) -> ResolvedSources:
    """단건과 일괄 조회가 같은 캐시를 쓰므로 저장 전 요청 일치 여부를 함께 검사한다."""
    requested = data.get("requested")
    if not isinstance(requested, Mapping) or (
        requested.get("latitude"),
        requested.get("longitude"),
        requested.get("radius_m"),
    ) != (lat, lon, radius_m):
        raise _contract("weather 좌표 또는 반경이 요청과 다릅니다.")
    return parse_resolved(data)


def _problem(resp: httpx.Response) -> tuple[str | None, str | None]:
    """RFC 7807 본문의 ``(code, detail)``. 해석할 수 없으면 둘 다 None."""
    try:
        payload = resp.json()
    except ValueError:
        return None, None
    if not isinstance(payload, Mapping):
        return None, None
    code = payload.get("code")
    detail = payload.get("detail")
    return (
        code if isinstance(code, str) and code else None,
        detail if isinstance(detail, str) else None,
    )


def _retry_after(resp: httpx.Response) -> int | None:
    raw = resp.headers.get("retry-after")
    seconds = retry_after_integer(raw, ascii_digits_only=False)
    if seconds is None:
        return None
    return max(1, min(seconds, _MAX_RETRY_AFTER_SECONDS))


def _aware(value: datetime, *, field_name: str) -> str:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError(f"{field_name}는 aware datetime이어야 합니다.")
    return value.isoformat()


class KorTravelWeatherDetailClient:
    """weather ``/v1/service/weather/*`` 읽기 전용 client (httpx.AsyncClient 1개)."""

    def __init__(
        self,
        http: httpx.AsyncClient,
        *,
        service_token: str,
        max_concurrent_requests: int = _MAX_CONCURRENCY,
        slot_wait_seconds: float = _SLOT_WAIT_SECONDS,
        resolve_cache_ttl_seconds: float = RESOLVE_CACHE_TTL_SECONDS,
        cache_max_entries: int = _CACHE_MAX_ENTRIES,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        token = service_token.strip()
        if not token:
            raise ValueError("kor-travel-weather service token이 비어 있습니다.")
        if max_concurrent_requests < 1:
            raise ValueError("max_concurrent_requests는 양수여야 합니다.")
        self._http = http
        # httpx 헤더 변환 전에 전송할 수 없는 자격은 버린다.
        self._headers = {SERVICE_TOKEN_HEADER: token} if re.fullmatch(r"[!-~]+", token) else None
        self._slots = asyncio.Semaphore(max_concurrent_requests)
        self._slot_wait_seconds = slot_wait_seconds
        self._circuit = TransportCircuit(clock=clock)
        self._clock = clock
        self._resolve_ttl = resolve_cache_ttl_seconds
        self._cache_max = max(1, cache_max_entries)
        self._resolve_cache: OrderedDict[
            tuple[float, float, float], tuple[float, ResolvedSources | None]
        ] = OrderedDict()
        self._pending: dict[str, asyncio.Task[httpx.Response]] = {}
        self._latched: tuple[float, str] | None = None

    async def aclose(self) -> None:
        tasks = list(self._pending.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await self._http.aclose()

    # ── 전송 ──────────────────────────────────────────────────────────────────────────────

    async def _send(
        self,
        method: Literal["GET", "POST"],
        path: str,
        *,
        params: Mapping[str, str | float] | None = None,
        json: Mapping[str, Any] | None = None,
    ) -> httpx.Response:
        if self._headers is None:
            raise KorTravelWeatherDetailUnavailable(
                "날씨 서비스 인증 헤더 형식 오류", code="UPSTREAM_AUTH"
            )
        # 같은 요청의 진행 중인 읽기만 공유한다. 한 화면의 취소가 다른 화면의 대기를 끊지 않는다.
        key = json_codec.dumps([method, path, params, json], sort_keys=True)
        task = self._pending.get(key)
        if task is None:
            task = asyncio.create_task(self._request(method, path, params=params, json=json))
            self._pending[key] = task

            def done(finished: asyncio.Task[httpx.Response]) -> None:
                self._pending.pop(key, None)
                if not finished.cancelled():
                    finished.exception()

            task.add_done_callback(done)
        return await asyncio.shield(task)

    async def _request(
        self,
        method: Literal["GET", "POST"],
        path: str,
        *,
        params: Mapping[str, str | float] | None,
        json: Mapping[str, Any] | None,
    ) -> httpx.Response:
        try:
            await asyncio.wait_for(self._slots.acquire(), timeout=self._slot_wait_seconds)
        except TimeoutError as exc:
            BULKHEAD_REJECTIONS.labels(provider="kor_travel_weather_detail", scope="all").inc()
            raise KorTravelWeatherDetailUnavailable(
                "kor-travel-weather 상세 동시 호출 상한 — 호출하지 않음", code="BULKHEAD_FULL"
            ) from exc
        try:
            self._raise_if_latched()
            token = self._circuit.acquire()
            if token is None:
                raise KorTravelWeatherDetailUnavailable(
                    "kor-travel-weather 상세 회로 열림 — 호출하지 않음",
                    code="CIRCUIT_OPEN",
                    retry_after=max(1, math.ceil(self._circuit.remaining_open_seconds())),
                )
            try:
                resp = await self._http.request(
                    method,
                    path,
                    params=dict(params) if params else None,
                    json=dict(json) if json is not None else None,
                    headers=self._headers,
                    timeout=httpx.Timeout(READ_TIMEOUT_SECONDS, connect=CONNECT_TIMEOUT_SECONDS),
                )
            except httpx.TimeoutException as exc:
                if self._circuit.failure(token):
                    logger.warning("kor_travel_weather_detail.circuit_open")
                raise KorTravelWeatherDetailUnavailable(
                    f"kor-travel-weather 상세 시간 초과({type(exc).__name__})",
                    code="UPSTREAM_TIMEOUT",
                ) from exc
            except httpx.HTTPError as exc:
                if self._circuit.failure(token):
                    logger.warning("kor_travel_weather_detail.circuit_open")
                raise KorTravelWeatherDetailUnavailable(
                    f"kor-travel-weather 상세 요청 실패({type(exc).__name__})",
                    code="UPSTREAM_UNAVAILABLE",
                ) from exc
            except BaseException:
                self._circuit.release(token)
                raise
            # 응답이 왔다 — code 있는 503(`DETAIL_UNAVAILABLE`)은 weather가 살아 있다는 뜻이라 회로를 열지 않는다.
            if (
                resp.status_code >= status.HTTP_500_INTERNAL_SERVER_ERROR
                and _problem(resp)[0] is None
            ):
                if self._circuit.failure(token):
                    logger.warning("kor_travel_weather_detail.circuit_open")
            else:
                self._circuit.success(token)
            return resp
        finally:
            self._slots.release()

    def _raise_if_latched(self) -> None:
        if self._latched is None:
            return
        until, code = self._latched
        remaining = until - self._clock()
        if remaining <= 0:
            self._latched = None
            return
        raise KorTravelWeatherDetailUnavailable(
            f"kor-travel-weather 상세 {code} 기억 중 — 호출하지 않음",
            code=code,
            retry_after=max(1, math.ceil(remaining)),
        )

    def _data_or_latch(self, resp: httpx.Response, *, kind: str) -> dict[str, Any]:
        """``_data`` + 인증 거절·표면 꺼짐은 ``LATCH_SECONDS`` 동안 기억해 부르지 않고 같은 오류를 준다."""
        try:
            return self._data(resp, kind=kind)
        except KorTravelWeatherDetailUnavailable as exc:
            if exc.code in _LATCHED_CODES:
                self._latched = (self._clock() + LATCH_SECONDS, exc.code)
                exc.retry_after = int(LATCH_SECONDS)
            raise

    @staticmethod
    def _data(resp: httpx.Response, *, kind: str) -> dict[str, Any]:
        """200 envelope의 ``data`` dict. 나머지 상태는 위 예외로 바꾼다."""
        sc = resp.status_code
        if sc == status.HTTP_200_OK:
            try:
                body = resp.json()
            except ValueError as exc:
                raise KorTravelWeatherDetailUnavailable(
                    "kor-travel-weather 상세 응답이 JSON이 아닙니다.", code="UPSTREAM_CONTRACT"
                ) from exc
            data = body.get("data") if isinstance(body, Mapping) else None
            if not isinstance(data, dict):
                raise KorTravelWeatherDetailUnavailable(
                    "kor-travel-weather 상세 응답 셰입이 다릅니다.", code="UPSTREAM_CONTRACT"
                )
            return data
        code, detail = _problem(resp)
        if sc in (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN):
            # 토큰 미주입·불일치가 가장 흔한 원인이다. 토큰 값은 남기지 않는다.
            logger.warning(
                "kor_travel_weather_detail.auth_rejected", extra={"status": sc, "kind": kind}
            )
            raise KorTravelWeatherDetailUnavailable(
                f"kor-travel-weather 상세 {sc} ({kind})", code="UPSTREAM_AUTH"
            )
        if sc == status.HTTP_404_NOT_FOUND:
            # "반경 안 위치 없음"은 weather problem 본문(code·detail)이 있고 detail이 라우트 404 문장이 아닐 때만이다 —
            # 본문 없는 404(앞단 proxy 등)를 "없음"으로 읽어 빈 카드를 만들지 않는다.
            if (
                kind == "resolve"
                and code is not None
                and detail is not None
                and detail != _ROUTE_NOT_FOUND_DETAIL
            ):
                raise KorTravelWeatherDetailNotFound("요청 반경 안에 weather 위치가 없습니다.")
            # 운영 weather에 service read token이 없거나(표면 꺼짐) 옛 weather라 라우트가 없다.
            logger.warning("kor_travel_weather_detail.surface_missing", extra={"kind": kind})
            raise KorTravelWeatherDetailUnavailable(
                f"kor-travel-weather 상세 표면 없음({kind})", code="UPSTREAM_DISABLED"
            )
        if sc >= status.HTTP_500_INTERNAL_SERVER_ERROR:
            logger.info(
                "kor_travel_weather_detail.unavailable",
                extra={"status": sc, "kind": kind, "code": code},
            )
            raise KorTravelWeatherDetailUnavailable(
                f"kor-travel-weather 상세 {sc} ({kind})",
                code=code
                or (
                    "UPSTREAM_TIMEOUT"
                    if sc == status.HTTP_504_GATEWAY_TIMEOUT
                    else "UPSTREAM_UNAVAILABLE"
                ),
                retry_after=_retry_after(resp),
            )
        # PinVi가 입력을 먼저 검증하므로 그 밖의 응답(304·422 등)은 계약 어긋남이다.
        logger.warning(
            "kor_travel_weather_detail.rejected", extra={"status": sc, "kind": kind, "code": code}
        )
        raise KorTravelWeatherDetailUnavailable(
            f"kor-travel-weather 상세 {sc} ({kind})", code="UPSTREAM_REJECTED"
        )

    # ── /resolve ──────────────────────────────────────────────────────────────────────────

    async def resolve(
        self, *, lat: float, lon: float, radius_m: float | None = None
    ) -> ResolvedSources:
        """좌표 → 원천 위치 집합과 부분별 선택. 반경 안에 위치가 없으면 ``KorTravelWeatherDetailNotFound``.

        같은 (좌표, 반경)의 성공·"없음"은 10분 동안 다시 묻지 않는다(위치 목록은 writer 세대마다만 바뀐다). 단 어느
        부분이든 `not_loaded`·`unavailable`인 해석은 캐시하지 않는다 — 적재 전·장애 중의 선택을 10분 동안 붙잡지 않게.
        캐시에는 위치 집합과 선택만 둔다(응답 원문·신선도는 두지 않는다).
        """
        if not weather_in_bounds(lat, lon):
            raise ValueError("weather 좌표 범위를 벗어났습니다.")
        if radius_m is not None and not 0 < radius_m <= MAX_RADIUS_M:
            raise ValueError(f"radius_m은 0 초과 {MAX_RADIUS_M} 이하여야 합니다: {radius_m}")
        effective_radius = DEFAULT_RADIUS_M if radius_m is None else radius_m
        key = (lat, lon, effective_radius)
        hit = self._resolve_cache_get(key)
        if hit is not None:
            found, resolved = hit
            if not found:
                raise KorTravelWeatherDetailNotFound("요청 반경 안에 weather 위치가 없습니다.")
            assert resolved is not None
            return resolved
        params: dict[str, str | float] = {"lat": lat, "lon": lon}
        if radius_m is not None:
            params["radius_m"] = radius_m
        resp = await self._send("GET", _RESOLVE_PATH, params=params)
        try:
            data = self._data_or_latch(resp, kind="resolve")
        except KorTravelWeatherDetailNotFound:
            self._resolve_cache_put(key, None)
            raise
        resolved = _checked_resolution(data, lat, lon, effective_radius)
        if not resolved.degraded:
            self._resolve_cache_put(key, resolved)
        return resolved

    async def resolve_batch(
        self, coords: Sequence[tuple[float, float]], *, radius_m: float
    ) -> list[ResolvedSources | None]:
        """입력 순서대로 반환한다. 반경 내 위치가 없는 좌표만 None이다."""
        if not 1 <= len(coords) <= MAX_BATCH_IDS or not 0 < radius_m <= MAX_RADIUS_M:
            raise ValueError("weather 좌표 수 또는 반경이 범위를 벗어났습니다.")
        found: dict[tuple[float, float], ResolvedSources | None] = {}
        pending = []
        for lat, lon in dict.fromkeys(coords):
            if not weather_in_bounds(lat, lon):
                raise ValueError("weather 좌표 범위를 벗어났습니다.")
            hit = self._resolve_cache_get((lat, lon, radius_m))
            if hit is None:
                pending.append((lat, lon))
            else:
                found[lat, lon] = hit[1]
        if pending:
            resp = await self._send(
                "POST",
                _RESOLVE_PATH + "/batch",
                json={
                    "coordinates": [{"lat": lat, "lon": lon} for lat, lon in pending],
                    "radius_m": radius_m,
                },
            )
            items = self._data_or_latch(resp, kind="resolve_batch").get("items")
            if (
                not isinstance(items, list)
                or len(items) != len(pending)
                or not all(x is None or isinstance(x, dict) for x in items)
            ):
                raise _contract("weather 좌표 일괄 응답의 길이나 형식이 다릅니다.")
            # 전부 검증하기 전에는 캐시를 갱신하지 않는다. 순서가 바뀐 응답은 다른 장소에 섞지 않는다.
            parsed = [
                _checked_resolution(item, y, x, radius_m) if item is not None else None
                for (y, x), item in zip(pending, items, strict=True)
            ]
            for coord, result in zip(pending, parsed, strict=True):
                found[coord] = result
                if result is None or not result.degraded:
                    self._resolve_cache_put((*coord, radius_m), result)
        return [found[c] for c in coords]

    async def markers(
        self, *, bbox: tuple[float, float, float, float], limit: int
    ) -> dict[str, Any]:
        """국내 화면 영역의 최신 관측을 받는다."""
        resp = await self._send(
            "GET",
            "/v1/service/weather/markers",
            params={"bbox": ",".join(map(str, bbox)), "limit": limit},
        )
        return self._data_or_latch(resp, kind="markers")

    def forget_resolve(self, *, lat: float, lon: float) -> None:
        """그 좌표의 resolve 캐시(반경 전부)를 지운다 — 고른 위치가 배치에서 `missing`(세대가 바뀌었다)일 때 호출자가 부른다.

        지우지 않으면 지난 세대의 선택을 캐시 수명(10분) 동안 계속 묻는다.
        """
        target = (lat, lon)
        for key in [k for k in self._resolve_cache if (k[0], k[1]) == target]:
            del self._resolve_cache[key]

    def _resolve_cache_get(
        self, key: tuple[float, float, float]
    ) -> tuple[bool, ResolvedSources | None] | None:
        entry = self._resolve_cache.get(key)
        if entry is None:
            return None
        expires_at, resolved = entry
        if self._clock() >= expires_at:
            del self._resolve_cache[key]
            return None
        self._resolve_cache.move_to_end(key)
        return (resolved is not None, resolved)

    def _resolve_cache_put(
        self, key: tuple[float, float, float], resolved: ResolvedSources | None
    ) -> None:
        if self._resolve_ttl <= 0:
            return
        # `ResolvedSources`는 frozen이라 사본 없이 둔다(호출자가 고칠 수 없다).
        self._resolve_cache[key] = (self._clock() + self._resolve_ttl, resolved)
        self._resolve_cache.move_to_end(key)
        while len(self._resolve_cache) > self._cache_max:
            self._resolve_cache.popitem(last=False)

    # ── /locations/batch ──────────────────────────────────────────────────────────────────

    async def batch(
        self,
        location_ids: Sequence[str],
        *,
        sections: Sequence[DetailSection] | None = None,
        forecast_styles: Sequence[DetailForecastStyle] | None = None,
        forecast_from: datetime | None = None,
        forecast_to: datetime | None = None,
        daily_days: int | None = None,
    ) -> dict[str, Any]:
        """위치(≤ 50)의 값 묶음. data = ``{items, missing}``. 청크는 호출자 몫이다(`services/weather_detail.py`)."""
        ids = list(location_ids)
        if not 1 <= len(ids) <= MAX_BATCH_IDS:
            raise ValueError(f"location_ids는 1..{MAX_BATCH_IDS}개여야 합니다: {len(ids)}")
        if len(set(ids)) != len(ids):
            raise ValueError("같은 location_id가 두 번 있습니다(weather는 422로 거절한다).")
        body: dict[str, Any] = {"location_ids": ids}
        if sections is not None:
            if not sections:
                raise ValueError("sections는 비울 수 없습니다(weather는 빈 목록을 422로 거절한다).")
            body["sections"] = list(sections)
        if forecast_styles is not None:
            if not forecast_styles:
                raise ValueError("forecast_styles는 비울 수 없습니다.")
            body["forecast_styles"] = list(forecast_styles)
        if forecast_from is not None:
            body["forecast_from"] = _aware(forecast_from, field_name="forecast_from")
        if forecast_to is not None:
            body["forecast_to"] = _aware(forecast_to, field_name="forecast_to")
        if daily_days is not None:
            if not 1 <= daily_days <= MAX_DAILY_DAYS:
                raise ValueError(f"daily_days는 1..{MAX_DAILY_DAYS}여야 합니다: {daily_days}")
            body["daily_days"] = daily_days
        resp = await self._send("POST", _BATCH_PATH, json=body)
        return self._data_or_latch(resp, kind="batch")


# ── 설정·lifespan ─────────────────────────────────────────────────────────────────────────


def weather_detail_configured(app_settings: Settings) -> bool:
    """base URL과 service token이 둘 다 있어야 켜진다(공백뿐인 token은 빈 값 = 꺼짐)."""
    token = app_settings.pinvi_kor_travel_weather_service_token
    return bool(
        app_settings.pinvi_kor_travel_weather_base_url.strip()
        and token is not None
        and token.get_secret_value().strip()
    )


def create_kor_travel_weather_detail_client(
    app_settings: Settings,
) -> KorTravelWeatherDetailClient | None:
    """서비스 인증이 없으면 None이다. 다른 소스로 대체하지 않는다."""
    token = app_settings.pinvi_kor_travel_weather_service_token
    if token is None or not weather_detail_configured(app_settings):
        return None
    http = ApiCallLoggingClient(
        base_url=app_settings.pinvi_kor_travel_weather_base_url.strip(),
        timeout=httpx.Timeout(READ_TIMEOUT_SECONDS, connect=CONNECT_TIMEOUT_SECONDS),
        event_hooks=api_call_event_hooks(provider="kor_travel_weather_detail"),
    )
    return KorTravelWeatherDetailClient(http, service_token=token.get_secret_value())


@asynccontextmanager
async def kor_travel_weather_detail_client_lifespan(app: FastAPI) -> AsyncIterator[None]:
    client = create_kor_travel_weather_detail_client(settings)
    app.state.kor_travel_weather_detail_client = client
    if client is None:
        logger.info("kor_travel_weather_detail.disabled")
    else:
        base_url = settings.pinvi_kor_travel_weather_base_url.strip()
        logger.info(
            "kor_travel_weather_detail.client_ready",
            extra={"base_url": base_url, "scheme": base_url.split("://", 1)[0]},
        )
    try:
        yield
    finally:
        if client is not None:
            await client.aclose()
        app.state.kor_travel_weather_detail_client = None


def get_optional_kor_travel_weather_detail_client(
    request: Request,
) -> KorTravelWeatherDetailClient | None:
    client = getattr(request.app.state, "kor_travel_weather_detail_client", None)
    return client if isinstance(client, KorTravelWeatherDetailClient) else None


OptionalKorTravelWeatherDetailClientDep = Annotated[
    KorTravelWeatherDetailClient | None, Depends(get_optional_kor_travel_weather_detail_client)
]
