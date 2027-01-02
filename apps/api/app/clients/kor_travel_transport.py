"""kor-travel-transport service export client (ADR-086) — `docs/integrations/kor-travel-transport.md`.

PinVi 서버가 transport의 token 보호 service export(`/v1/service/exports/*`)를 Map을 거치지 않고 직접 읽는다.
주유소 상세(가격 등급·지역 비교·30일 가격 이력), 공항 상세(오늘 출도착·주차 현황과 평소 대비), 지하철역 시간표가
같은 client의 메서드다. 지도 상태도 같은 인증을 사용하되 전용 회로와 동시 상한을 둔다.

- 인증: `X-Kor-Travel-Transport-Service-Token` 헤더. 토큰은 로그·오류 메시지에 싣지 않는다(API 호출 로그는
  URL만 남긴다). 토큰이 틀리거나 접속 주소가 allowlist 밖이면 transport는 code 없는 404(경로 은닉)나 gateway
  403을 낸다.
- 재시도 0회. 사용자가 연 시트의 요청이고 transport 쪽 handler 상한이 25초다. 연결은 짧게(2초) 끊고 읽기 상한은
  export마다 다르다(가격 분포 30초 — 식은 전국 가격 색인 첫 적재를 덮는다, 가격 이력 10초, 출도착·주차 30초 —
  transport handler 상한 25초보다 길게, 역 시간표·역 상세 10초).
- 동시 호출 상한과 회로는 **상세 종류(lane)마다 따로**다 — 주유소 4, 출도착 2, 주차 2, 역 시간표 2, 역 상세 2(worker당).
  제공기관을 기다리는 느린 출도착(최대 20초)이 주유소·주차·시간표의 자리를 잡거나 회로를 열지 않게 한다. 꽉 차면
  1.5초까지 자리를 기다리고 그래도 없으면 `BULKHEAD_FULL`이다. 전송 실패가 이어지면 그 lane의 회로를 연다
  (`kortravelcommon.circuit.TransportCircuit`). 운영 gateway는 상세 경로 전체에 동시 8(`transport_export_detail`)을 두고 넘으면
  503 `EXPORT_BUSY`다.
- export 성공 응답만 process-local TTL 캐시에 둔다. 404·503은 캐시하지 않는다(다음 세대·재시도에서 풀릴 수 있다).
  - 주유소 5분(uni_id + 유종) — 가격 통계 세대는 약 8시간 주기다.
  - 출도착 60초(IATA + 한국 날짜) — transport가 제공기관 응답을 이미 5분 캐시·single-flight로 나눠 쓴다. PinVi
    캐시는 같은 worker의 연달은 열기만 흡수하고 transport 캐시 위에 지연을 거의 더하지 않게 짧게 둔다.
  - 주차 120초(IATA) — 공항 주차 수집 주기가 5분이다. 그보다 짧게 둬 관측이 화면에 늦게 닿는 시간을 줄인다.
  - 역 시간표 60초(키 + 한국 날짜) — 응답의 "다음 열차 3개"는 열차가 지나가면 바뀐다(transport ETag도 그때 바뀐다).
    도시철도 배차가 수 분이라 길게 두면 이미 떠난 열차를 "다음 열차"로 보인다.
  - 역 상세(앞뒤 역) 1시간(키) — 노선의 역 순서는 일주일에 한 번 받는다. 아직 저장되지 않은 노선(`stored`가 아님)은
    5분만 둔다(수집된 뒤 곧 보이게). 앞뒤 역만 뽑아 확인한 결과를 둔다 — 계약이 어긋난 본문은 두지 않는다.
- 출도착·역 시간표는 **날짜를 보내지 않는다** — transport가 자기 한국 날짜(오늘)로 답한다. PinVi 시계로 날짜를 정해
  보내면 자정 무렵 두 시계가 어긋날 때 422가 될 수 있다. 오늘이 아닌 날짜·다른 공항을 미리 데우지 않는다.

**경로는 이 모듈의 문자열 리터럴로만 둔다** — 검색·계약 대조가 소스에서 바로 보이게 한다.
"""

from __future__ import annotations

import asyncio
import copy
import logging
import re
import time
from collections import OrderedDict
from collections.abc import AsyncIterator, Callable, Mapping
from contextlib import asynccontextmanager
from datetime import date
from typing import Annotated, Any, Final, Literal
from urllib.parse import quote

import httpx
from fastapi import Depends, FastAPI, Request, status
from kortravelcommon.backoff import retry_after_integer
from kortravelcommon.circuit import TransportCircuit
from pydantic import ValidationError

from app.clients._resilience import BULKHEAD_REJECTIONS
from app.core.config import Settings, settings
from app.core.problem_codes import specific_problem_code
from app.middleware.api_call_logging import ApiCallLoggingClient, api_call_event_hooks
from app.schemas.transport import (
    RailStationAmenity,
    RailStationDetailResponse,
    RailStationNeighbor,
    RailStationRoute,
    RailStationStop,
)

logger = logging.getLogger(__name__)

SERVICE_TOKEN_HEADER: Final = "X-Kor-Travel-Transport-Service-Token"  # noqa: S105 - 헤더 이름
#: transport price-distribution이 받는 유종 코드 다섯 개(그 밖의 값은 transport가 422).
FUEL_PRODUCT_CODES: Final = ("B027", "D047", "B034", "K015", "C004")

_FUEL_DISTRIBUTION_PATH: Final = (
    "/v1/service/exports/fuel-stations/{station_key}/price-distribution"
)
_FUEL_HISTORY_PATH: Final = "/v1/service/exports/fuel-stations/{station_key}/price-history"
_AIRPORT_FLIGHTS_PATH: Final = "/v1/service/exports/airports/{iata}/flights"
_AIRPORT_PARKING_PATH: Final = "/v1/service/exports/airports/{iata}/parking"
_AIRPORT_DEPARTURE_PATH: Final = "/v1/service/exports/airports/{iata}/departure"
_AIRPORT_BUSES_PATH: Final = "/v1/service/exports/airports/{iata}/buses"
_RAIL_TIMETABLE_PATH: Final = "/v1/service/exports/rail-stations/{identity_key}/timetable"
_RAIL_DETAIL_PATH: Final = "/v1/service/exports/rail-stations/{identity_key}/detail"

#: 일반철도·KTX 역 키 접두어 — transport에 역 하나의 시간표 원천이 없다(404 `RAIL_STATION_TIMETABLE_UNSUPPORTED`).
#: 이 접두어의 키는 부르지 않는다(transport `docs/service-rail-station-detail.md` "일반철도").
GENERAL_RAIL_KEY_PREFIX: Final = "kric_general_portal:"
GENERAL_RAIL_SOURCE: Final = "kric_general_portal"

CONNECT_TIMEOUT_SECONDS: Final = 2.0
#: 가격 분포 read timeout — transport 권장 30초(최소 15초). 식은 cache 첫 요청이 transport의 code 있는 503
#: (handler 상한 25초) 대신 PinVi 쪽 timeout으로 끝나지 않게 한다.
DISTRIBUTION_READ_TIMEOUT_SECONDS: Final = 30.0
#: 가격 이력 read timeout — transport 권장 10초(문장 상한 3초 + 연결 대기 여유).
HISTORY_READ_TIMEOUT_SECONDS: Final = 10.0
#: 출도착·주차 read timeout — transport 권장 30초(handler 상한 25초보다 길게 — code 있는 503이 닿게).
AIRPORT_READ_TIMEOUT_SECONDS: Final = 30.0
#: 역 시간표·역 상세 read timeout — transport 권장 10초(역 1곳 인덱스 조회, 평소 수십 ms).
TIMETABLE_READ_TIMEOUT_SECONDS: Final = 10.0
#: 저장된 값만 읽는 보조 자료(출발 수속, 공항버스, 주차장의 남은 자리, 항구의 항로와 시설). 늦으면 그 칸 없이 나머지를 보인다.
EXTRA_READ_TIMEOUT_SECONDS: Final = 3.0
#: 30일 x 유종 몇 개는 보통 한 페이지다. 넘치면 `has_more`로 잘렸음을 알린다(다음 페이지는 읽지 않는다).
HISTORY_PAGE_LIMIT: Final = 1000
_MAX_CONCURRENCY: Final = 4
#: 공항·역 상세 lane의 worker당 동시 상한(주유소 lane은 `_MAX_CONCURRENCY`).
_DETAIL_LANE_CONCURRENCY: Final = 2
#: 동시 상한이 찼을 때 자리를 기다리는 시간. 넘으면 `BULKHEAD_FULL`(대기열을 길게 두지 않는다).
_SLOT_WAIT_SECONDS: Final = 1.5
_CACHE_TTL_SECONDS: Final = 300.0
FLIGHTS_CACHE_TTL_SECONDS: Final = 60.0
PARKING_CACHE_TTL_SECONDS: Final = 120.0
#: 수집 간격이 5분이고 15분이 지나면 오래된 값이다.
DEPARTURE_CACHE_TTL_SECONDS: Final = 60.0
TIMETABLE_CACHE_TTL_SECONDS: Final = 60.0
STATION_DETAIL_CACHE_TTL_SECONDS: Final = 3600.0
_CACHE_MAX_ENTRIES: Final = 512
#: 검색 글자마다 생기고 한 건이 최대 1,000행이다. 다른 상세의 값을 밀어내지 않게 따로, 적게 둔다.
_EXTRA_CACHE_MAX_ENTRIES: Final = 32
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
    except ValueError, RecursionError:
        return None
    return specific_problem_code(payload.get("code")) if isinstance(payload, Mapping) else None


def _retry_after(resp: httpx.Response) -> int | None:
    raw = resp.headers.get("Retry-After")
    seconds = retry_after_integer(raw, ascii_digits_only=False)
    if seconds is None:
        return None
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

    def put(
        self, key: tuple[str, ...], body: dict[str, Any], *, ttl_seconds: float | None = None
    ) -> None:
        """``ttl_seconds``가 없으면 기본 TTL이고, 있으면 그 값을 그대로 쓴다. 기본 TTL이 0 이하면(캐시 꺼짐) 아무것도
        두지 않는다."""
        if self._ttl <= 0:
            return
        ttl = self._ttl if ttl_seconds is None else ttl_seconds
        self._store[key] = (self._clock() + ttl, copy.deepcopy(body))
        self._store.move_to_end(key)
        while len(self._store) > self._max:
            self._store.popitem(last=False)


#: 동시 상한·회로를 따로 두는 상세 종류. 값은 bulkhead 거절 지표의 ``scope`` label이다.
Lane = Literal[
    "fuel",
    "flights",
    "parking",
    "airport_departure",
    "airport_buses",
    "rail",
    "rail_detail",
    "mobility",
    "mobility_extra",
    "state",
    "fuel_unobserved",
    "ferry_ports",
    "ferry_timetable",
    "ferry_supplement",
]


class _LaneGuard:
    """lane 하나의 동시 상한 + 회로."""

    def __init__(self, concurrency: int, clock: Callable[[], float]) -> None:
        if concurrency < 1:
            raise ValueError("lane 동시 상한은 양수여야 합니다.")
        self.slots = asyncio.Semaphore(concurrency)
        self.circuit = TransportCircuit(clock=clock)


class KorTravelTransportClient:
    """transport service export 읽기 전용 client (httpx.AsyncClient 1개)."""

    def __init__(
        self,
        http: httpx.AsyncClient,
        *,
        service_token: str,
        max_concurrent_requests: int = _MAX_CONCURRENCY,
        state_concurrency: int = 16,
        detail_lane_concurrency: int = _DETAIL_LANE_CONCURRENCY,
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
        if state_concurrency < 1:
            raise ValueError("state_concurrency는 양수여야 합니다.")
        self._http = http
        # HTTP 헤더에 실을 수 없는 값을 보관하거나 httpx에 넘기지 않는다.
        self._headers = {SERVICE_TOKEN_HEADER: token} if re.fullmatch(r"[!-~]+", token) else None
        self._lanes: dict[Lane, _LaneGuard] = {
            "fuel": _LaneGuard(max_concurrent_requests, clock),
            "flights": _LaneGuard(detail_lane_concurrency, clock),
            "parking": _LaneGuard(detail_lane_concurrency, clock),
            "airport_departure": _LaneGuard(detail_lane_concurrency, clock),
            "airport_buses": _LaneGuard(detail_lane_concurrency, clock),
            "mobility": _LaneGuard(detail_lane_concurrency, clock),
            # 늦거나 끊겨도 주차장·충전소 검색의 자리와 회로를 건드리지 않는다.
            "mobility_extra": _LaneGuard(detail_lane_concurrency, clock),
            "state": _LaneGuard(state_concurrency, clock),
            # 몇 시간마다 읽는 큰 목록 하나 — 이것이 실패해도 지도 상태 조회의 회로는 열리지 않는다.
            "fuel_unobserved": _LaneGuard(1, clock),
            "ferry_ports": _LaneGuard(1, clock),
            "ferry_timetable": _LaneGuard(detail_lane_concurrency, clock),
            "ferry_supplement": _LaneGuard(detail_lane_concurrency, clock),
            "rail": _LaneGuard(detail_lane_concurrency, clock),
            "rail_detail": _LaneGuard(detail_lane_concurrency, clock),
        }
        self._slot_wait_seconds = slot_wait_seconds
        # 같은 공항·날짜의 출도착 요청은 진행 중인 한 건을 함께 기다린다(worker 안 single-flight) — 시트를 여러 명이
        # 동시에 열어도 출도착 lane 자리(2)를 같은 요청으로 다 쓰지 않는다. transport도 공개 경로와 single-flight를 둔다.
        self._flights_inflight: dict[tuple[str, str], asyncio.Task[dict[str, Any]]] = {}
        self._cache = _TtlCache(
            ttl_seconds=cache_ttl_seconds, max_entries=cache_max_entries, clock=clock
        )
        self._extra_cache = _TtlCache(
            ttl_seconds=cache_ttl_seconds, max_entries=_EXTRA_CACHE_MAX_ENTRIES, clock=clock
        )

    async def aclose(self) -> None:
        await self._http.aclose()

    async def _get_export(
        self,
        path: str,
        *,
        params: Mapping[str, str | int] | None = None,
        read_timeout: float,
        lane: Lane = "fuel",
    ) -> dict[str, Any]:
        """export GET 하나. 200 본문 dict를 돌려주고 나머지는 위 예외로 바꾼다."""
        response = await self._send(
            "GET", path, params=params, read_timeout=read_timeout, lane=lane
        )
        return self._unwrap(response, kind=lane)

    async def _send(
        self,
        method: Literal["GET", "POST"],
        path: str,
        *,
        params: Mapping[str, Any] | None,
        read_timeout: float,
        lane: Lane,
        body: dict[str, Any] | None = None,
    ) -> httpx.Response:
        """원천과 지도 상태의 인증·전송을 공유하고 동시성과 회로는 종류별로 격리한다."""
        if self._headers is None:
            raise KorTravelTransportUnavailable(
                "교통 서비스 인증 헤더 형식 오류", code="UPSTREAM_AUTH"
            )
        guard = self._lanes[lane]
        try:
            # 식은 cache의 가격 분포 한 건이 수 초를 잡을 수 있다 — 바로 거절하지 않고 잠깐 기다린다.
            await asyncio.wait_for(guard.slots.acquire(), timeout=self._slot_wait_seconds)
        except TimeoutError as exc:
            BULKHEAD_REJECTIONS.labels(provider="kor_travel_transport", scope=lane).inc()
            raise KorTravelTransportUnavailable(
                "kor-travel-transport 동시 호출 상한 — 호출하지 않음", code="BULKHEAD_FULL"
            ) from exc
        try:
            token = guard.circuit.acquire()
            if token is None:
                raise KorTravelTransportUnavailable(
                    "kor-travel-transport 회로 열림 — 호출하지 않음", code="CIRCUIT_OPEN"
                )
            try:
                resp = await self._http.request(
                    method,
                    path,
                    json=body,
                    follow_redirects=False,
                    params=dict(params) if params else None,
                    headers=self._headers,
                    timeout=httpx.Timeout(read_timeout, connect=CONNECT_TIMEOUT_SECONDS),
                )
            except httpx.TimeoutException as exc:
                if guard.circuit.failure(token):
                    logger.warning("kor_travel_transport.circuit_open", extra={"lane": lane})
                raise KorTravelTransportUnavailable(
                    f"kor-travel-transport 시간 초과({type(exc).__name__})", code="UPSTREAM_TIMEOUT"
                ) from exc
            except httpx.HTTPError as exc:
                if guard.circuit.failure(token):
                    logger.warning("kor_travel_transport.circuit_open", extra={"lane": lane})
                raise KorTravelTransportUnavailable(
                    f"kor-travel-transport 요청 실패({type(exc).__name__})",
                    code="UPSTREAM_UNAVAILABLE",
                ) from exc
            except BaseException:
                guard.circuit.release(token)
                raise
            # 응답이 왔다 — code 있는 503(세대 없음·문장 상한)은 연결 장애가 아니라 회로를 열지 않는다.
            if (
                resp.status_code >= status.HTTP_500_INTERNAL_SERVER_ERROR
                and _problem_code(resp) is None
            ):
                if guard.circuit.failure(token):
                    logger.warning("kor_travel_transport.circuit_open", extra={"lane": lane})
            else:
                guard.circuit.success(token)
            return resp
        finally:
            guard.slots.release()

    @staticmethod
    def _unwrap(resp: httpx.Response, *, kind: str) -> dict[str, Any]:
        sc = resp.status_code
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

    # ── 공항 상세 (transport `docs/service-airport-detail.md`) ────────────────────────────

    async def airport_flights(self, iata: str, *, today: date) -> dict[str, Any]:
        """오늘(transport 한국 날짜) 출발·도착 전체(방향 미확인 포함). 본문 = ``{meta, airport_code, local_date,
        direction, source, status, items}``.

        ``today``는 캐시 키에만 쓴다(PinVi 한국 날짜) — 요청에는 날짜를 싣지 않는다(모듈 머리말).
        """
        code = _checked_iata(iata)
        day = today.isoformat()
        key = ("airport-flights", code, day)
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        flight_key = (code, day)
        task = self._flights_inflight.get(flight_key)
        if task is None:
            task = asyncio.create_task(self._fetch_flights(code, day))
            self._flights_inflight[flight_key] = task
            task.add_done_callback(lambda done: self._flights_done(flight_key, done))
        # 기다리던 요청 하나가 끊겨도 공유 조회는 끝까지 돈다(다른 대기자·캐시를 위해).
        body = await asyncio.shield(task)
        return copy.deepcopy(body)

    def _flights_done(self, key: tuple[str, str], task: asyncio.Task[dict[str, Any]]) -> None:
        self._flights_inflight.pop(key, None)
        # 모든 대기자가 끊긴 뒤 실패해도 "retrieve되지 않은 예외" 경고를 남기지 않는다(실패는 대기자에게 이미 갔거나 버린다).
        if not task.cancelled():
            task.exception()

    async def _fetch_flights(self, code: str, day: str) -> dict[str, Any]:
        body = await self._get_export(
            _AIRPORT_FLIGHTS_PATH.format(iata=code),
            read_timeout=AIRPORT_READ_TIMEOUT_SECONDS,
            lane="flights",
        )
        # 캐시 키는 transport가 답한 날짜로 확인한다 — 자정 무렵 PinVi와 transport의 "오늘"이 다르면 어제(또는 내일)
        # 목록이 오늘 키에 60초 동안 남지 않게 캐시하지 않는다.
        if body.get("local_date") == day:
            self._cache.put(
                ("airport-flights", code, day), body, ttl_seconds=FLIGHTS_CACHE_TTL_SECONDS
            )
        return body

    async def mobility(self, dataset: str, *, q: str, limit: int, offset: int) -> dict[str, Any]:
        return await self._get_export(
            f"/v1/service/exports/mobility/{_path_segment(dataset)}",
            params={"limit": limit, "offset": offset, "q": q},
            read_timeout=AIRPORT_READ_TIMEOUT_SECONDS,
            lane="mobility",
        )

    async def mobility_extra(self, dataset: str, *, q: str) -> dict[str, Any]:
        """다른 화면에 덧붙이는 자료. 검색 글자에 걸리는 행을 한 쪽(1,000개)까지 짧게 기다려 받는다."""
        key = (dataset, q)
        cached = self._extra_cache.get(key)
        if cached is not None:
            return cached
        body = await self._get_export(
            f"/v1/service/exports/mobility/{_path_segment(dataset)}",
            params={"limit": 1000, "offset": 0, "q": q},
            read_timeout=EXTRA_READ_TIMEOUT_SECONDS,
            lane="mobility_extra",
        )
        self._extra_cache.put(key, body)
        return body

    async def airport_departure(self, iata: str) -> dict[str, Any]:
        """국내선 혼잡도와 구간별 시간, 인천공항 출국장 대기. 값마다 기준 시각이 있다."""
        return await self._airport_extra(
            _AIRPORT_DEPARTURE_PATH, iata, "airport_departure", DEPARTURE_CACHE_TTL_SECONDS
        )

    async def airport_buses(self, iata: str) -> dict[str, Any]:
        """공항버스 노선. 시각과 간격은 제공기관의 글 그대로다."""
        return await self._airport_extra(_AIRPORT_BUSES_PATH, iata, "airport_buses", None)

    async def _airport_extra(
        self, path: str, iata: str, lane: Lane, ttl_seconds: float | None
    ) -> dict[str, Any]:
        code = _checked_iata(iata)
        key = (lane, code)
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        body = await self._get_export(
            path.format(iata=code), read_timeout=EXTRA_READ_TIMEOUT_SECONDS, lane=lane
        )
        self._cache.put(key, body, ttl_seconds=ttl_seconds)
        return body

    async def airport_parking(self, iata: str) -> dict[str, Any]:
        """주차장별 현황·합계·평소 대비·요일·시간대 패턴. 본문 = ``{meta, airport_code, airport_name, totals, lots,
        typical_now, weekday_hour_available, weekday_hour}``."""
        code = _checked_iata(iata)
        key = ("airport-parking", code)
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        body = await self._get_export(
            _AIRPORT_PARKING_PATH.format(iata=code),
            read_timeout=AIRPORT_READ_TIMEOUT_SECONDS,
            lane="parking",
        )
        self._cache.put(key, body, ttl_seconds=PARKING_CACHE_TTL_SECONDS)
        return body

    # ── 지하철역 시간표 (transport `docs/service-rail-station-detail.md`) ─────────────────

    async def rail_station_timetable(self, identity_key: str, *, today: date) -> dict[str, Any]:
        """도시철도 역(노선 하나) 오늘 시간표 — 행선지별 다음 열차·첫차·막차·전체 예정.

        키 규칙은 ``_checked_identity_key``다.
        """
        segment = _checked_identity_key(identity_key)
        key = ("rail-timetable", identity_key, today.isoformat())
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        body = await self._get_export(
            _RAIL_TIMETABLE_PATH.format(identity_key=segment),
            read_timeout=TIMETABLE_READ_TIMEOUT_SECONDS,
            lane="rail",
        )
        self._cache.put(key, body, ttl_seconds=TIMETABLE_CACHE_TTL_SECONDS)
        return body

    async def rail_station_detail(self, identity_key: str) -> RailStationDetailResponse:
        """도시철도 역(노선 하나)의 앞뒤 역. transport 본문에서 화면이 쓰는 것만 뽑아 확인한 뒤 보관한다.

        계약이 어긋난 본문은 ``UPSTREAM_CONTRACT``이고 보관하지 않는다 — transport를 고치면 다음 호출에서 바로 회복한다.
        """
        segment = _checked_identity_key(identity_key)
        key = ("rail-detail", identity_key)
        cached = self._cache.get(key)
        if cached is not None:
            return RailStationDetailResponse.model_validate(cached)
        body = await self._get_export(
            _RAIL_DETAIL_PATH.format(identity_key=segment),
            read_timeout=TIMETABLE_READ_TIMEOUT_SECONDS,
            lane="rail_detail",
        )
        try:
            detail = _station_detail(identity_key, body)
        except (ValidationError, ValueError) as exc:
            logger.warning("transport.rail_detail_contract", extra={"error": type(exc).__name__})
            raise KorTravelTransportUnavailable(
                "kor-travel-transport 역 상세 계약이 다릅니다.", code="UPSTREAM_CONTRACT"
            ) from exc
        self._cache.put(
            key,
            detail.model_dump(),
            ttl_seconds=STATION_DETAIL_CACHE_TTL_SECONDS if detail.status == "stored" else None,
        )
        return detail


def _stop(raw: object) -> RailStationStop:
    if not isinstance(raw, dict) or not raw.get("station_name"):
        raise ValueError("neighbor.stop")
    key = raw.get("identity_key")
    return RailStationStop(
        station_name=raw["station_name"], identity_key=key if isinstance(key, str) else None
    )


def _neighbor(raw: object) -> RailStationNeighbor:
    """transport 이웃 → 화면용. 확인된 이웃인데 역 이름이 없으면 계약 어긋남이다.

    ``branched``는 두 곳 이상일 때만 옮긴다. 한 곳이면 확인하지 못한 역이 더 있을 수 있다. ``stops``가 없는 옛
    transport에서는 비어 있다.
    """
    if not isinstance(raw, dict):
        raise ValueError("neighbor")
    status = raw.get("status")
    stops: list[object] = []
    if status == "known":
        stops = [raw.get("stop")]
    elif status == "branched" and isinstance(raw.get("stops"), list) and len(raw["stops"]) > 1:
        stops = raw["stops"]
    return RailStationNeighbor.model_validate(
        {"status": status, "stops": [_stop(stop) for stop in stops]}
    )


def _station_route(raw: object) -> RailStationRoute:
    if not isinstance(raw, dict):
        raise ValueError("route")
    return RailStationRoute.model_validate(
        {
            "route_code": raw.get("route_code"),
            "route_name": raw.get("route_name"),
            "previous": _neighbor(raw.get("previous")),
            "next": _neighbor(raw.get("next")),
        }
    )


def _amenities(raw: object) -> list[RailStationAmenity]:
    """편의시설. 앞뒤 역까지 막지 않게, 모양이 다른 시설 종류만 뺀다."""
    amenities: list[RailStationAmenity] = []
    for item in raw if isinstance(raw, list) else []:
        try:
            amenities.append(RailStationAmenity.model_validate(item))
        except ValidationError as exc:
            logger.warning("transport.rail_amenity_contract", extra={"error": type(exc).__name__})
    return amenities


def _station_detail(identity_key: str, body: Mapping[str, Any]) -> RailStationDetailResponse:
    """transport 역 상세 본문 → 앞뒤 역. 요청한 역의 것이 아니거나 모양이 다르면 ``ValueError``다."""
    routes, meta = body.get("routes"), body.get("meta")
    if body.get("identity_key") != identity_key:
        raise ValueError("identity_key")
    if not isinstance(routes, dict) or not isinstance(routes.get("routes"), list):
        raise ValueError("routes")
    meta = meta if isinstance(meta, dict) else {}
    return RailStationDetailResponse.model_validate(
        {
            "identity_key": identity_key,
            "station_name": body.get("station_name"),
            "status": routes.get("status"),
            "stale": routes.get("stale") is True or meta.get("source_status") == "stale",
            "collected_at": meta.get("source_collected_at"),
            "source_name": routes.get("source_name"),
            # 저장된 순서가 아니면 노선이 실려 와도 역 이름을 내지 않는다.
            "routes": [_station_route(route) for route in routes["routes"]]
            if routes.get("status") == "stored"
            else [],
            "amenities": _amenities(body.get("amenities")),
        }
    )


#: transport 철도역 키 길이 상한(`rail_station_references.identity_key`, OpenAPI maxLength 400).
IDENTITY_KEY_MAX_LENGTH: Final = 400
_IATA_RE: Final = re.compile(r"^[A-Za-z]{3}$")


#: `.`·`..`처럼 점으로만 된 키 — URL 경로의 dot segment라 httpx가 접어 다른 경로를 부르게 된다.
_ALL_DOTS_RE: Final = re.compile(r"^\.+$")


def _path_segment(value: str) -> str:
    """경로 한 마디로 전부 인코딩한다. `.`도 `%2E`로 바꿔 dot segment 정규화(`/./`·`/../` 접기)를 피한다."""
    return quote(value, safe="").replace(".", "%2E")


def _checked_identity_key(identity_key: str) -> str:
    """철도역 키를 확인하고 경로 한 마디로 바꾼다.

    키는 transport 원래 형식(``운영기관|노선|역번호|역명``)이고 전부 인코딩한다(``/``·한글·공백 포함). 일반철도 키
    (``kric_general_portal:``)는 부르지 않는다 — ``ValueError``.
    """
    if not identity_key or len(identity_key) > IDENTITY_KEY_MAX_LENGTH:
        raise ValueError("철도역 키 길이가 맞지 않습니다.")
    if is_general_rail_key(identity_key):
        raise ValueError("일반철도·KTX 역 키는 역별 상세가 없습니다.")
    if _ALL_DOTS_RE.fullmatch(identity_key):
        raise ValueError("점(.)으로만 된 철도역 키는 받지 않습니다.")
    return _path_segment(identity_key)


def _checked_iata(iata: str) -> str:
    """transport 경로 패턴과 같은 IATA(영문 3자)만 받아 대문자로 — 경로 주입을 여기서도 막는다."""
    if not _IATA_RE.fullmatch(iata):
        raise ValueError(f"IATA 코드 형식이 아닙니다: {iata!r}")
    return iata.upper()


def is_general_rail_key(identity_key: str, source: str | None = None) -> bool:
    """일반철도·KTX 행인가 — 키 접두어나 transport ``source``로 정한다(둘 중 하나면 참)."""
    return identity_key.startswith(GENERAL_RAIL_KEY_PREFIX) or source == GENERAL_RAIL_SOURCE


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
        trust_env=False,
        timeout=httpx.Timeout(HISTORY_READ_TIMEOUT_SECONDS, connect=CONNECT_TIMEOUT_SECONDS),
        event_hooks=api_call_event_hooks(provider="kor_travel_transport"),
    )
    return KorTravelTransportClient(
        http,
        service_token=token.get_secret_value(),
        state_concurrency=app_settings.pinvi_kor_travel_map_transport_max_concurrency,
    )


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
    elif client._headers is None:
        logger.warning("kor_travel_transport.invalid_service_header")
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
