"""kor-travel-map OpenAPI HTTP client (transport-only).

`kor-travel-map`의 운영 HTTP API(`kor-travel-map-api`, 포트 12701,
`openapi.user.json`)를 호출하는 httpx 기반 client다. ADR-026/027(DEC-01=B) 기준이며
in-process import(`from kor_travel_map.map import ...`)를 쓰지 않는다.

- transport 역할만 한다(ADR-005). provider 변환/feature 정규화 같은 도메인 wrapper를
  만들지 않는다. 응답은 kor_travel_map envelope(`{data, meta}`)에서 `data`만 풀어 dict로 돌려준다.
- 응답 셰입을 Pinvi schema로 매핑하는 책임은 라우터/뷰 계층(T-173/T-124)이다.
- 에러는 도메인 예외로 올리고, HTTP status 변환(503 FEATURE_SERVICE_UNAVAILABLE 등)은
  라우터(T-178)가 한다.

계약: `docs/integrations/kor-travel-map-rest-api.md`.
"""

from __future__ import annotations

import asyncio
import copy
import json
import logging
import math
import time
from collections.abc import AsyncIterator, Callable, Mapping, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Annotated, Any, Final, Literal
from urllib.parse import quote

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, status
from kortravelcommon.backoff import exponential_delay, retry_after_integer
from kortravelcommon.circuit import CircuitToken, TransportCircuit

from app.clients._resilience import BULKHEAD_REJECTIONS
from app.core.config import Settings, settings
from app.middleware.api_call_logging import ApiCallLoggingClient, api_call_event_hooks
from app.middleware.resilience_runtime import outbound_resilience_lifespan
from app.schemas.feature import RouteSummary

logger = logging.getLogger(__name__)

_SERVICE_TOKEN_HEADER = "X-Kor-Travel-Map-Service-Token"  # noqa: S105 - 헤더 이름(비밀 아님)
_PUBLIC_API_KEY_HEADER = "X-Kor-Travel-Map-Api-Key"
_POSTGRES_BIGINT_MAX = 9_223_372_036_854_775_807

#: pooled 연결을 Map(uvicorn 기본 ``--timeout-keep-alive`` 5초)이 닫기 **전에** 버린다. httpx 기본값도
#: 5초라 서버가 닫는 순간과 재사용이 겹치면 응답 없는 끊김(``RemoteProtocolError``)이 난다(#702).
KEEPALIVE_EXPIRY_SECONDS: float = 3.0

#: 회로 범위. 한 표면의 실패가 다른 표면을 끊지 않는다(#702 — 전국 viewport timeout이 검색·상세·trip
#: batch까지 120초 503으로 만들었다).
#: ``features``: 장소·해수욕장·축제 상세 하나. ``search``: 이름 검색. ``trips``: 여행에 담은 장소 묶음(batch) —
#: 무거운 묶음이나 검색이 느려도 상세가 끊기지 않고, 그 반대도 마찬가지다.
#: ``festivals``: 공개 월별 축제 목록 — 첫 조회 월의 느린 응답이 검색·상세를 끊지 않게(#714).
#: `areas`는 상세 카드의 선택 정보(containing-areas) — 실패가 핵심 상세(`features`) 회로를 열지 않게 따로 둔다.
#: ``lists``: 공개 해수욕장 목록, 해수욕장·축제 지도 표시, 분류의 개수 집계 — 검색·상세·trip batch·지도
#: 화면과 따로 둔다.
#: ``fuel_refs``: 주유소가 숨김 대상인지 확인하는 상세 조회 — 보조 확인이라 검색·상세와 따로 둔다.
#: ``rail_stations``: 역 상세의 앞뒤 역을 장소로 잇는 조회 — 실패해도 이름은 보이므로 따로 둔다.
CircuitScope = Literal[
    "features",
    "search",
    "trips",
    "viewport",
    "festivals",
    "areas",
    "boundaries",
    "lists",
    "fuel_refs",
    "rail_stations",
    "same_places",
]
#: 동시 호출 상한(bulkhead) 범위(#621). 회로 범위와 같다.
#: 한 표면이 느려져 자리를 다 써도 다른 표면은 자기 자리로 Map에 닿는다.
BulkheadScope = CircuitScope

#: 공개 월별 축제 목록의 read 예산(초). Map이 처음 조회하는 월은 기본 5초를 넘었다(#714 운영 2026-11-08:
#: 1·2월 5.9~6.2초 뒤 ReadTimeout, 직후 같은 월은 0.02~0.33초). 연결 예산은 기본값 그대로다.
FESTIVALS_MONTHLY_READ_TIMEOUT_SECONDS: float = 15.0
#: 성공한 월별 목록을 이 시간(초) 동안 재사용한다 — 공개 화면의 같은 질의가 Map을 다시 깨우지 않게.
FESTIVALS_MONTHLY_CACHE_TTL_SECONDS: float = 300.0
#: Map `GET /v1/features/rail-stations`의 한 번 상한과 보관 시간. 역 장소는 일주일에 한 번 적재된다.
RAIL_STATIONS_MAX_KEYS: Final = 20
RAIL_STATIONS_CACHE_TTL_SECONDS: float = 3600.0
#: 이 조회가 없는 옛 Map의 404를 보관하는 시간. Map이 나중에 배포되면 곧 다시 묻도록 짧게 둔다.
RAIL_STATIONS_MISSING_TTL_SECONDS: float = 300.0
#: 앞뒤 역의 장소를 기다리는 시간 — 보내고 받는 단계마다, 그리고 전체. 화면은 시간표가 온 뒤 0.5초만 앞뒤 역을 기다린다.
RAIL_STATIONS_TIMEOUT_SECONDS: float = 0.3
RAIL_STATIONS_TOTAL_TIMEOUT_SECONDS: float = 0.4
#: 역 장소 회로가 열린 뒤 다시 시험하기까지의 시간(초). 이 조회만 막으므로 기본보다 짧게 둔다.
RAIL_STATIONS_CIRCUIT_OPEN_SECONDS = 30.0
_FESTIVALS_MONTHLY_CACHE_MAX = 128
#: 축제 월별 목록이 동시에 쓰는 Map 호출 자리 상한 — 자기 bulkhead만 쓰고, 넘치면 바로 503(대기열 없음).
#: 연·월 없이 부르면 Map이 이번 달을 고르므로 월이 바뀐 직후 최대 TTL만큼 지난달 목록이 나올 수 있다(허용).
FESTIVALS_MAX_CONCURRENT_REQUESTS = 4
#: Map `/v1/features/search`의 `page_size` 상한.
MAP_SEARCH_MAX_PAGE_SIZE = 200
#: 주유소 확인(``fuel_refs``)이 동시에 쓰는 Map 호출 자리. 부르는 쪽(`services/fuel_unobserved.py`)이 같은 수로
#: 줄을 세우므로 자리가 없어 거부되지 않는다. Map의 DB 연결 풀은 다른 표면과 함께 쓰므로 적게 둔다.
FUEL_REFS_MAX_CONCURRENT_REQUESTS = 3
#: 숲·산 상세에 이어 붙일 같은 곳의 다른 자료(``same_places``)가 동시에 쓰는 Map 호출 자리. 없어도 상세는 보인다.
SAME_PLACES_MAX_CONCURRENT_REQUESTS = 4
#: 공개 목록(``lists``)이 동시에 쓰는 Map 호출 자리. Map의 DB 연결 풀은 다른 표면과 함께 쓰므로 적게 둔다.
LISTS_MAX_CONCURRENT_REQUESTS = 2
#: 공개 목록 회로가 열린 뒤 다시 시험하기까지의 시간(초). 목록만 막으므로 기본보다 짧게 둔다.
LISTS_CIRCUIT_OPEN_SECONDS = 30.0

#: 백오프로 다시 보내는 오류 — 연결 자체가 맺어지지 않아 요청이 Map 처리에 닿지 않았다. ``ReadTimeout``·
#: ``ReadError``는 Map이 요청을 받아 처리 중이었거나 처리 도중 끊겼다는 뜻이라 다시 보내면 같은 무거운 질의를
#: 겹쳐 쌓을 뿐이다(#702 운영 기록: 같은 전국 bbox가 5초 timeout x3).
_RETRYABLE_TRANSPORT_ERRORS: tuple[type[httpx.TransportError], ...] = (
    httpx.ConnectError,
    httpx.ConnectTimeout,
)
_IDEMPOTENT_METHODS = frozenset({"GET", "HEAD"})
#: Map이 "이 요청의 예산을 이미 다 썼다"고 답한 5xx problem ``code`` — 다시 보내지 않는다(T-READ-PIN-04).
#: ``READ_TIMEOUT``은 공개 읽기 마감·문장 상한 초과, ``POOL_BUSY``는 DB pool 대기 초과다(Map T-READ-03).
#: 같은 요청을 다시 보내면 멈춘 질의 하나가 무거운 질의 세 번이 된다. ``ReadTimeout``과 같은 취급이다 —
#: 한 번만 보내고 회로에는 실패 한 번으로 센다. 그 밖의 5xx(``LOCK_TIMEOUT``·code 없음)는 종전대로 재시도한다.
_NON_RETRYABLE_5XX_CODES = frozenset({"READ_TIMEOUT", "POOL_BUSY"})


def _path_segment(value: str) -> str | None:
    """외부 id를 Map URL 경로 한 세그먼트로만 넣는다. 라우터가 %3F·%2F를 디코드해 넘기므로
    그대로 붙이면 query·경로를 덧붙일 수 있다. 점 세그먼트는 존재할 수 없는 id라 None."""
    if value in ("", ".", ".."):
        return None
    return quote(value, safe="")


class KorTravelMapError(Exception):
    """kor-travel-map 호출 일반 오류."""


class KorTravelMapContractError(KorTravelMapError):
    """성공 HTTP 응답이 합의한 JSON/데이터 계약을 위반함."""


class KorTravelMapUnavailable(KorTravelMapError):
    """timeout / 연결 실패 / 5xx — 재시도 후에도 실패(503 매핑 대상)."""

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        details: dict[str, Any] | None = None,
        retry_after_seconds: int | None = None,
        status_code: int = status.HTTP_503_SERVICE_UNAVAILABLE,
        error_class: str | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.details = details
        self.retry_after_seconds = retry_after_seconds
        self.status_code = status_code
        #: 마지막 실패의 종류(``ReadTimeout``·``ConnectError``·``HTTP503`` …) — 로그·진단용, 비밀 없음.
        self.error_class = error_class


class KorTravelMapFeatureNotFound(KorTravelMapError):
    """404 FEATURE_NOT_FOUND."""

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.details = details


class KorTravelMapBadRequest(KorTravelMapError):
    """4xx 잘못된 요청 (422 INVALID_BBOX / TOO_MANY_IDS 등).

    ``details``는 problem+json 최상위 ``details``(dict)다. in-bounds 선택자 422(Map ADR-134 — ``invalid_selectors``·
    ``unknown_kinds``·``unknown_categories``·``parameter``/``max_items``…)를 PinVi 422 본문에 그대로 싣는 데 쓴다.
    """

    def __init__(
        self, message: str, *, code: str | None = None, details: dict[str, Any] | None = None
    ) -> None:
        super().__init__(message)
        self.code = code
        self.details = details


class KorTravelMapFilterEchoMismatch(KorTravelMapContractError):
    """Map 응답 ``meta.feature_match``가 보낸 선택자와 집합으로 다르거나 없다(fail closed, Map ADR-134).

    옛 Map은 모르는 query(``match``/``exclude``)를 조용히 버리고 거르지 않은 결과를 준다 — echo가 그 신호다.
    ``_send``가 돌아온 뒤(회로가 이미 성공으로 센 뒤)에 검사하므로 회로 실패로 세지 않는다. 라우터는 이것을
    장애(``FEATURE_SERVICE_UNAVAILABLE``)와 구분되는 503 ``FEATURE_FILTER_UNVERIFIED``로 바꾼다.
    """

    def __init__(
        self,
        message: str,
        *,
        sent_match: Sequence[str],
        sent_exclude: Sequence[str],
        received: object,
    ) -> None:
        super().__init__(message)
        self.sent_match = tuple(sent_match)
        self.sent_exclude = tuple(sent_exclude)
        self.received = received


class KorTravelMapConflict(KorTravelMapError):
    """409 invalid state/conflict — lock busy가 아닌 운영 상태 충돌."""

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        details: dict[str, Any] | None = None,
        retry_after_seconds: int | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.details = details
        self.retry_after_seconds = retry_after_seconds


class KorTravelMapPreconditionFailed(KorTravelMapError):
    """412 stale resource revision — 최신 snapshot 재조회 후 재시도 대상."""

    def __init__(self, message: str, *, code: str | None = None) -> None:
        super().__init__(message)
        self.code = code


class KorTravelMapRateLimited(KorTravelMapError):
    """429 RATE_LIMITED / 409 LOCK_BUSY — Retry-After 존중."""

    def __init__(self, message: str, *, retry_after_seconds: int | None = None) -> None:
        super().__init__(message)
        self.retry_after_seconds = retry_after_seconds


@dataclass(frozen=True)
class FeatureTripCard:
    """kor-travel-map service batch의 고정 ``trip_card`` projection."""

    feature_id: str
    kind: str
    name: str
    category: str
    lon: float | None
    lat: float | None
    address: dict[str, Any]
    marker_icon: str | None
    marker_color: str | None
    # kind=route 요약(Map ADR-128, additive). 일정 항목의 거리·소요시간 줄이 쓴다.
    route: dict[str, Any] | None = None

    def as_snapshot(self) -> dict[str, Any]:
        snapshot = {
            "feature_id": self.feature_id,
            "kind": self.kind,
            "name": self.name,
            "category": self.category,
            "coord": (
                {"lon": self.lon, "lat": self.lat}
                if self.lon is not None and self.lat is not None
                else None
            ),
            "address": dict(self.address),
            "marker_icon": self.marker_icon,
            "marker_color": self.marker_color,
        }
        if self.route is not None:
            snapshot["route"] = dict(self.route)
        return snapshot


@dataclass(frozen=True)
class FoundFeatureBatchItem:
    feature_id: str
    row_revision: int
    trip_card: FeatureTripCard
    state: Literal["found"] = "found"


@dataclass(frozen=True)
class RetiredFeatureBatchItem:
    feature_id: str
    row_revision: int
    state: Literal["retired"] = "retired"


@dataclass(frozen=True)
class SuppressedFeatureBatchItem:
    feature_id: str
    row_revision: int
    state: Literal["suppressed"] = "suppressed"


@dataclass(frozen=True)
class MissingFeatureBatchItem:
    feature_id: str
    state: Literal["missing"] = "missing"


@dataclass(frozen=True)
class UnchangedFeatureBatchItem:
    feature_id: str
    row_revision: int
    state: Literal["unchanged"] = "unchanged"


FeatureBatchItem = (
    FoundFeatureBatchItem
    | RetiredFeatureBatchItem
    | SuppressedFeatureBatchItem
    | MissingFeatureBatchItem
    | UnchangedFeatureBatchItem
)


_TRIP_CARD_FIELDS = frozenset(
    {
        "feature_id",
        "kind",
        "name",
        "category",
        "lon",
        "lat",
        "address",
        "marker_icon",
        "marker_color",
    }
)
# batch item의 **알려진** 키 어휘. 상태별로 있으면 안 되는 키(missing의 row_revision, found가 아닌
# 항목의 trip_card)는 여전히 거부한다 — 그건 더해진 필드가 아니라 의미가 어긋난 응답이다.
_BATCH_ITEM_FIELDS = frozenset({"state", "feature_id", "row_revision", "trip_card"})
_BATCH_DATA_FIELDS = frozenset({"items"})


# 같은 (위치, 키 집합)은 프로세스당 한 번만 warning으로 남긴다 — 더해진 키가 실은 **개명**이라
# 선택 필드가 조용히 비는 경우를 운영 로그에서 알아차릴 수 있게(debug는 prod에서 보이지 않는다).
_WARNED_ADDITIVE: set[tuple[str, frozenset[str]]] = set()


#: 있으면 읽는 trip_card 키(Map ADR-128 `route`). 없어도 계약 위반이 아니다.
_TRIP_CARD_OPTIONAL_FIELDS = frozenset({"route"})


def _note_additive_fields(raw: Mapping[str, Any], known: frozenset[str], *, what: str) -> None:
    """내부 소비자는 정확한 셰입을 핀하지 않는다 — 모르는(더해진) 키는 무시하고 로그로만 남긴다.

    2026-11-02 prod e2e: Map이 batch item에 `feature_uuid`를 더하자 정확-집합 검사가 batch 전체를
    거부해 모든 trip POI가 `unverified`가 됐다. 필수 키와 타입·상태별 의미 검사는 그대로 둔다. 더해진
    키는 decode 결과에 실리지 않으므로(알려진 필드만 복사) snapshot으로 흘러들지 않는다.
    """
    extra = frozenset(set(raw) - known)
    if not extra:
        return
    key = (what, extra)
    if key in _WARNED_ADDITIVE:
        logger.debug("kor_travel_map.%s additive fields ignored: %s", what, sorted(extra))
        return
    _WARNED_ADDITIVE.add(key)
    logger.warning("kor_travel_map.%s additive fields ignored: %s", what, sorted(extra))


def _decode_feature_trip_card(raw: object, feature_id: str) -> FeatureTripCard:
    if not isinstance(raw, Mapping):
        raise KorTravelMapContractError("feature batch found item의 trip_card가 객체가 아닙니다.")
    if not _TRIP_CARD_FIELDS <= set(raw):
        raise KorTravelMapContractError("feature batch trip_card 필드 집합이 올바르지 않습니다.")
    _note_additive_fields(raw, _TRIP_CARD_FIELDS | _TRIP_CARD_OPTIONAL_FIELDS, what="trip_card")
    if raw["feature_id"] != feature_id:
        raise KorTravelMapContractError("feature batch item과 trip_card feature_id가 다릅니다.")
    if not all(isinstance(raw[field], str) for field in ("kind", "name", "category")):
        raise KorTravelMapContractError("feature batch trip_card 문자열 필드가 올바르지 않습니다.")
    if not isinstance(raw["address"], dict):
        raise KorTravelMapContractError("feature batch trip_card address가 객체가 아닙니다.")
    if not all(
        raw[field] is None or isinstance(raw[field], str)
        for field in ("marker_icon", "marker_color")
    ):
        raise KorTravelMapContractError("feature batch trip_card marker 필드가 올바르지 않습니다.")
    for field in ("lon", "lat"):
        value = raw[field]
        if value is not None and (
            isinstance(value, bool)
            or not isinstance(value, (int, float))
            or not math.isfinite(value)
        ):
            raise KorTravelMapContractError(
                f"feature batch trip_card {field}이 유한한 숫자가 아닙니다."
            )
    return FeatureTripCard(
        feature_id=feature_id,
        kind=raw["kind"],
        name=raw["name"],
        category=raw["category"],
        lon=float(raw["lon"]) if raw["lon"] is not None else None,
        lat=float(raw["lat"]) if raw["lat"] is not None else None,
        address=dict(raw["address"]),
        marker_icon=raw["marker_icon"],
        marker_color=raw["marker_color"],
        route=_decode_trip_card_route(raw.get("route")),
    )


def _decode_trip_card_route(raw: object) -> dict[str, Any] | None:
    """trip_card의 additive ``route``(Map ADR-128). 계약에 안 맞으면 버린다 — 카드는 살린다."""
    summary = RouteSummary.from_kor_travel_map(raw)
    return summary.model_dump(mode="json") if summary is not None else None


def _decode_feature_batch_item(raw: object) -> FeatureBatchItem:
    if not isinstance(raw, Mapping):
        raise KorTravelMapContractError("feature batch item이 객체가 아닙니다.")
    state = raw.get("state")
    feature_id = raw.get("feature_id")
    if not isinstance(feature_id, str):
        raise KorTravelMapContractError("feature batch item feature_id가 문자열이 아닙니다.")
    _note_additive_fields(raw, _BATCH_ITEM_FIELDS, what="batch_item")
    # 상태별로 허용되는 **알려진** 키만 본다(더해진 키는 위에서 무시).
    known_keys = set(raw) & _BATCH_ITEM_FIELDS
    if state == "missing":
        if known_keys != {"state", "feature_id"}:
            raise KorTravelMapContractError("feature batch missing item 셰입이 올바르지 않습니다.")
        return MissingFeatureBatchItem(feature_id=feature_id)
    if state not in {"found", "retired", "suppressed", "unchanged"}:
        raise KorTravelMapContractError(f"알 수 없는 feature batch state입니다: {state!r}")
    row_revision = raw.get("row_revision")
    if (
        isinstance(row_revision, bool)
        or not isinstance(row_revision, int)
        or not 1 <= row_revision <= _POSTGRES_BIGINT_MAX
    ):
        raise KorTravelMapContractError(
            "feature batch row_revision이 PostgreSQL bigint 범위의 양의 정수가 아닙니다."
        )
    if state == "found":
        if known_keys != _BATCH_ITEM_FIELDS:
            raise KorTravelMapContractError("feature batch found item 셰입이 올바르지 않습니다.")
        return FoundFeatureBatchItem(
            feature_id=feature_id,
            row_revision=row_revision,
            trip_card=_decode_feature_trip_card(raw["trip_card"], feature_id),
        )
    if known_keys != {"state", "feature_id", "row_revision"}:
        raise KorTravelMapContractError(f"feature batch {state} item 셰입이 올바르지 않습니다.")
    if state == "retired":
        return RetiredFeatureBatchItem(feature_id=feature_id, row_revision=row_revision)
    if state == "suppressed":
        return SuppressedFeatureBatchItem(feature_id=feature_id, row_revision=row_revision)
    return UnchangedFeatureBatchItem(feature_id=feature_id, row_revision=row_revision)


def _current_task_cancelling() -> bool:
    """지금 task 자체가 취소 요청을 받았는가(shield 안쪽 취소와 구분)."""
    current = asyncio.current_task()
    return current is not None and current.cancelling() > 0


class KorTravelMapClient:
    """kor-travel-map user-facing OpenAPI(`openapi.user.json`) HTTP client."""

    def __init__(
        self,
        http: httpx.AsyncClient,
        *,
        service_token: str = "",
        public_api_key: str = "",
        max_attempts: int = 3,
        batch_chunk_size: int = 200,
        backoff_base_seconds: float = 0.2,
        max_concurrent_requests: int = 16,
        surface_concurrency: Mapping[BulkheadScope, int] | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        """``max_concurrent_requests``는 표면별 기본 상한, ``surface_concurrency``는 표면별 덮어쓰기다."""
        self._http = http
        self._service_token = service_token.strip()
        self._public_api_key = public_api_key.strip()
        self._max_attempts = max(1, max_attempts)
        if not 1 <= batch_chunk_size <= 200:
            raise ValueError("batch_chunk_size는 producer cap 범위(1..200)여야 합니다.")
        self._batch_chunk_size = batch_chunk_size
        self._backoff_base_seconds = backoff_base_seconds
        if max_concurrent_requests < 1:
            raise ValueError("max_concurrent_requests는 양수여야 합니다.")
        # 논리 호출(재시도·backoff 포함)마다 자기 표면의 worker 내 한 자리를 쓴다. 대기열은 만들지 않는다.
        # 표면을 하나로 묶으면 느린 viewport나 여행 묶음이 상세의 자리까지 가져간다(#621).
        # 축제는 공유 조회 task 수를 `_festivals_slots`(4)가 바깥에서 묶고 task마다 `_send`가 한 번이라,
        # 안쪽 자리를 같은 값으로 두면 안쪽은 결코 거부하지 않는다(덮어쓰기 대상도 아니다).
        limits: dict[BulkheadScope, int] = {
            "features": max_concurrent_requests,
            "search": max_concurrent_requests,
            "trips": max_concurrent_requests,
            "viewport": max_concurrent_requests,
            "festivals": FESTIVALS_MAX_CONCURRENT_REQUESTS,
            "lists": LISTS_MAX_CONCURRENT_REQUESTS,
            "fuel_refs": FUEL_REFS_MAX_CONCURRENT_REQUESTS,
            "same_places": SAME_PLACES_MAX_CONCURRENT_REQUESTS,
        }
        for scope, limit in (surface_concurrency or {}).items():
            if scope not in limits or scope in (
                "festivals",
                "lists",
                "fuel_refs",
                "same_places",
            ):
                raise ValueError(f"덮어쓸 수 없는 bulkhead 범위: {scope}")
            if limit < 1:
                raise ValueError("surface_concurrency는 양수여야 합니다.")
            limits[scope] = limit
        # 상세 카드의 선택 정보(containing-areas)는 상세(`features`)와 같은 크기의 **별도** 자리를 쓴다.
        limits.setdefault("areas", limits["features"])
        limits.setdefault("boundaries", limits["features"])
        limits.setdefault("rail_stations", limits["features"])
        self._bulkhead_limits = limits
        self._bulkheads: dict[BulkheadScope, asyncio.Semaphore] = {
            scope: asyncio.Semaphore(limit) for scope, limit in limits.items()
        }
        self._circuits: dict[CircuitScope, TransportCircuit] = {
            "features": TransportCircuit(clock=clock),
            "search": TransportCircuit(clock=clock),
            "trips": TransportCircuit(clock=clock),
            "viewport": TransportCircuit(clock=clock),
            "festivals": TransportCircuit(clock=clock),
            "areas": TransportCircuit(clock=clock),
            "boundaries": TransportCircuit(clock=clock),
            "lists": TransportCircuit(clock=clock, open_seconds=LISTS_CIRCUIT_OPEN_SECONDS),
            "fuel_refs": TransportCircuit(clock=clock),
            "same_places": TransportCircuit(clock=clock),
            "rail_stations": TransportCircuit(
                clock=clock, open_seconds=RAIL_STATIONS_CIRCUIT_OPEN_SECONDS
            ),
        }
        self._clock = clock
        self._festivals_monthly_cache: dict[
            tuple[tuple[str, Any], ...], tuple[float, dict[str, Any]]
        ] = {}
        self._festivals_monthly_inflight: dict[
            tuple[tuple[str, Any], ...], asyncio.Task[dict[str, Any]]
        ] = {}
        self._rail_station_cache: dict[str, tuple[float, dict[str, Any] | None]] = {}
        self._festivals_slots = asyncio.Semaphore(FESTIVALS_MAX_CONCURRENT_REQUESTS)

    async def aclose(self) -> None:
        # 분리된 축제 조회 task가 닫힌 http client를 쓰지 않게 먼저 끝낸다.
        tasks = list(self._festivals_monthly_inflight.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await self._http.aclose()

    @property
    def has_service_token(self) -> bool:
        """service 표면을 부를 자격이 있는지 — 값은 노출하지 않는다."""
        return bool(self._service_token)

    # ── 내부 ────────────────────────────────────────────────────────────────

    def _headers(self, *, allow_public_api_key: bool) -> dict[str, str]:
        if self._service_token:
            return {_SERVICE_TOKEN_HEADER: self._service_token}
        if allow_public_api_key and self._public_api_key:
            return {_PUBLIC_API_KEY_HEADER: self._public_api_key}
        return {}

    async def _send(
        self,
        method: str,
        path: str,
        *,
        params: Mapping[str, Any] | None = None,
        json: Any | None = None,
        allow_public_api_key: bool = False,
        retry: bool = True,
        request_timeout: httpx.Timeout | None = None,
        log_failure: bool = True,
        circuit: CircuitScope | None = "features",
        bulkhead: BulkheadScope | None = None,
        total_timeout: float | None = None,
    ) -> httpx.Response:
        """``circuit``은 이 호출이 세고 보는 회로 범위다. ``None``이면 호출자가 자기 회로를 소유한다.

        ``bulkhead``는 이 호출이 쓰는 동시 호출 자리 범위다. 생략하면 회로 범위와 같다(회로가 없으면
        ``features``). 자체 회로를 가진 호출자(weather)는 자기 범위를 명시한다.

        ``total_timeout``은 응답을 다 받을 때까지의 시간이다. 넘으면 ``KorTravelMapUnavailable``이고 회로도 실패로 센다.
        ``retry=False``가 그대로 돌려주는 5xx도 회로에서는 실패다.
        """
        scope: BulkheadScope = (
            bulkhead if bulkhead is not None else (circuit if circuit is not None else "features")
        )
        slots = self._bulkheads[scope]
        if slots.locked():
            BULKHEAD_REJECTIONS.labels(provider="kor_travel_map", scope=scope).inc()
            raise KorTravelMapUnavailable(
                "kor-travel-map 동시 호출 상한 — 호출하지 않음", code="BULKHEAD_FULL"
            )
        # locked 검사와 acquire 사이에는 suspension이 없어 다른 task가 자리를 가로채지 않는다.
        async with slots:
            breaker = self._circuits[circuit] if circuit is not None else None
            token = breaker.acquire() if breaker is not None else CircuitToken(False, 0)
            if token is None:
                wait = breaker.remaining_open_seconds() if breaker is not None else 0.0
                raise KorTravelMapUnavailable(
                    "kor-travel-map 회로 열림 — 호출하지 않음",
                    code="CIRCUIT_OPEN",
                    retry_after_seconds=max(1, math.ceil(wait)),
                )

            def failed(error_class: str | None) -> None:
                if breaker is not None and breaker.failure(token):
                    logger.warning(
                        "kor_travel_map.circuit_open scope=%s path=%s error=%s trial=%s",
                        circuit,
                        path,
                        error_class,
                        token[0],
                    )

            try:
                async with asyncio.timeout(total_timeout):
                    response = await self._send_with_retries(
                        method,
                        path,
                        params=params,
                        json=json,
                        allow_public_api_key=allow_public_api_key,
                        retry=retry,
                        request_timeout=request_timeout,
                        log_failure=log_failure,
                    )
            except KorTravelMapUnavailable as exc:
                if exc.code != "POOL_TIMEOUT":
                    failed(exc.error_class)
                elif breaker is not None:
                    breaker.release(token)
                raise
            except TimeoutError as exc:
                failed("TotalTimeout")
                raise KorTravelMapUnavailable(
                    f"kor-travel-map 전체 시간 초과({path})", error_class="TotalTimeout"
                ) from exc
            except BaseException:
                if breaker is not None:
                    breaker.release(token)
                raise
            if response.status_code >= status.HTTP_500_INTERNAL_SERVER_ERROR:
                failed(f"HTTP{response.status_code}")
            elif breaker is not None:
                breaker.success(token)
            return response

    async def _send_with_retries(
        self,
        method: str,
        path: str,
        *,
        params: Mapping[str, Any] | None = None,
        json: Any | None = None,
        allow_public_api_key: bool = False,
        retry: bool = True,
        request_timeout: httpx.Timeout | None = None,
        log_failure: bool = True,
    ) -> httpx.Response:
        """연결 실패·5xx는 지수 백오프로 재시도하고, ``ReadTimeout``·``ReadError``는 다시 보내지 않는다(#702).
        5xx라도 problem ``code``가 ``READ_TIMEOUT``·``POOL_BUSY``면 다시 보내지 않는다(T-READ-PIN-04).

        ``retry=False``면 한 번만 보내고 5xx 응답도 그대로 돌려준다 — 호출자가 problem ``code``를 읽어
        판단한다. 단 멱등 GET이 재사용 연결의 끊김(``RemoteProtocolError`` 등)으로 실패하면
        어느 쪽이든 새 연결로 **한 번** 더 보낸다(시도 횟수에 넣지 않는다) — Map 장애가 아니라 pooled 연결의
        수명 문제다.

        ``request_timeout``을 주면 그 호출만 client 기본 timeout 대신 쓴다(weather 상태 표면의 짧은 connect —
        ADR-077). ``log_failure=False``면 실패 경고를 호출자가 남긴다(같은 실패의 이중 로그 방지).
        """
        attempts = self._max_attempts if retry else 1
        stale_retry = method.upper() in _IDEMPOTENT_METHODS
        sent = 0
        attempt = 0
        last: KorTravelMapUnavailable | None = None
        while attempt < attempts:
            sent += 1
            try:
                resp = await self._http.request(
                    method,
                    path,
                    params=params,
                    json=json,
                    headers=self._headers(allow_public_api_key=allow_public_api_key),
                    timeout=(
                        request_timeout if request_timeout is not None else httpx.USE_CLIENT_DEFAULT
                    ),
                )
            except httpx.PoolTimeout as exc:
                # 로컬 연결 풀 대기는 원격 장애의 증거가 아니며 재시도하지 않는다.
                raise KorTravelMapUnavailable(
                    f"kor-travel-map 연결 풀 대기 초과({path})",
                    code="POOL_TIMEOUT",
                    error_class="PoolTimeout",
                ) from exc
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last = KorTravelMapUnavailable(
                    f"kor-travel-map 요청 실패({path}): {type(exc).__name__}",
                    error_class=type(exc).__name__,
                )
                if stale_retry and isinstance(exc, httpx.RemoteProtocolError):
                    # 재사용 연결이 응답 없이 끊겼다(keep-alive 경합). 한 번만, backoff 없이, 시도 횟수를
                    # 쓰지 않고 새 연결로 다시 보낸다.
                    stale_retry = False
                    continue
                if not isinstance(exc, _RETRYABLE_TRANSPORT_ERRORS):
                    break
            else:
                if resp.status_code >= 500 and retry:
                    code = _error_code(resp)
                    if code in _NON_RETRYABLE_5XX_CODES:
                        last = KorTravelMapUnavailable(
                            f"kor-travel-map {resp.status_code} {code} ({path})",
                            code=code,
                            error_class=f"HTTP{resp.status_code}",
                        )
                        break
                    last = KorTravelMapUnavailable(
                        f"kor-travel-map {resp.status_code} ({path})",
                        error_class=f"HTTP{resp.status_code}",
                    )
                else:
                    return resp
            attempt += 1
            if attempt < attempts:
                await asyncio.sleep(exponential_delay(self._backoff_base_seconds, attempt - 1))
        failure = last or KorTravelMapUnavailable(f"kor-travel-map 요청 실패({path})")
        if log_failure:
            # 예외 클래스·전송 횟수만 남긴다 — query·header·본문은 키·좌표를 담을 수 있다.
            logger.warning(
                "kor_travel_map.unavailable method=%s path=%s error=%s sent=%d",
                method,
                path,
                failure.error_class,
                sent,
            )
        raise failure

    @staticmethod
    def _retry_after(resp: httpx.Response) -> int | None:
        return retry_after_integer(resp.headers.get("Retry-After"), ascii_digits_only=False)

    def _payload(self, resp: httpx.Response) -> tuple[dict[str, Any], dict[str, Any]]:
        """성공 응답에서 `(data, meta)` 추출. 오류 status는 도메인 예외로 변환.

        kor_travel_map 0e45bd7 envelope = `{data: <payload>, meta: <Meta>}` (ADR-048).
        에러는 RFC7807 problem+json — 머신 코드는 top-level 확장 `code`.
        """
        sc = resp.status_code
        if sc == status.HTTP_404_NOT_FOUND:
            raise KorTravelMapFeatureNotFound("feature 를 찾을 수 없습니다.")
        if sc in (status.HTTP_429_TOO_MANY_REQUESTS, status.HTTP_409_CONFLICT):
            raise KorTravelMapRateLimited(
                f"kor-travel-map {sc}", retry_after_seconds=self._retry_after(resp)
            )
        if sc >= status.HTTP_400_BAD_REQUEST:
            raise KorTravelMapBadRequest(
                f"kor-travel-map {sc}", code=_error_code(resp), details=_error_details(resp)
            )
        return self._decode_envelope(resp)

    @staticmethod
    def _decode_envelope(resp: httpx.Response) -> tuple[dict[str, Any], dict[str, Any]]:
        """성공(2xx) 응답 본문을 엄격하게 해석해 ``(data, meta)``를 돌려준다."""
        try:
            payload = json.loads(
                resp.content,
                object_pairs_hook=_object_without_duplicates,
                parse_constant=_reject_non_finite_constant,
                parse_float=_finite_json_float,
            )
        except KorTravelMapContractError:
            raise
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            raise KorTravelMapContractError(
                f"kor-travel-map JSON 응답을 해석할 수 없습니다({resp.request.url.path})"
            ) from exc
        data = payload.get("data") if isinstance(payload, Mapping) else None
        if not isinstance(data, dict):
            raise KorTravelMapContractError(f"예상치 못한 응답 셰입({resp.request.url.path})")
        meta = payload.get("meta") if isinstance(payload, Mapping) else None
        return data, meta if isinstance(meta, dict) else {}

    def _data(self, resp: httpx.Response) -> dict[str, Any]:
        """성공 응답에서 `data`(dict)만 추출 — 단건/배치 등 page 없는 표면용."""
        return self._payload(resp)[0]

    @staticmethod
    def _thread_page(data: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
        """`meta.page`(next_cursor/total)를 data로 re-projection (구 `data.next_cursor` 폐기)."""
        page = meta.get("page")
        if isinstance(page, Mapping):
            data["next_cursor"] = page.get("next_cursor")
            if "total" in page:
                data["total"] = page.get("total")
        return data

    # ── 사용자 표면 (openapi.user.json) ─────────────────────────────────────

    async def features_in_bounds(
        self,
        *,
        min_lon: float,
        min_lat: float,
        max_lon: float,
        max_lat: float,
        match: Sequence[str] | None,
        exclude: Sequence[str] | None = None,
        providers: Sequence[str] | None = None,
        zoom: int | None = None,
        cluster_unit: str | None = None,
        max_items: int | None = None,
        include_geometry: bool = False,
    ) -> dict[str, Any]:
        """viewport feature + 서버 클러스터. data = {clusters, items}.

        `max_items`(≤2000, 기본 1000 — 구 `limit` 폐기, ADR-048). granularity는
        `meta.cluster.cluster_unit`로 오므로 data에 re-projection(구 `data.cluster_unit` 폐기).

        필터는 선택자 `match`(OR)/`exclude`(제외 우선)만 보낸다(Map ADR-134). `match`는 **필수이고 비어 있으면
        안 된다**(`ValueError`) — 늘 선택자를 보내야 echo 검사를 건너뛸 길이 없다("전체"도 기본 kind 4개를 보낸다).
        옛 `kind`·`category`는 보내지 않는다 — Map은 두 계열을 한 요청에 섞으면 422다. 응답 `meta.feature_match`
        echo(vendored 스냅샷 `FeatureMatchMeta`, `test_kor_travel_map_contract.py`가 고정)를 집합으로 대조해 다르면
        `KorTravelMapFilterEchoMismatch`(fail closed).
        """
        params: dict[str, Any] = {
            "min_lon": min_lon,
            "min_lat": min_lat,
            "max_lon": max_lon,
            "max_lat": max_lat,
        }
        if include_geometry:
            params["include_geometry"] = True
        sent_match = list(match or ())
        if not sent_match:
            raise ValueError("features_in_bounds: match는 비어 있지 않은 선택자 목록이어야 합니다")
        sent_exclude = list(exclude or ())
        params["match"] = sent_match
        if providers:
            params["provider"] = list(providers)
        if sent_exclude:
            params["exclude"] = sent_exclude
        if zoom is not None:
            params["zoom"] = zoom
        if cluster_unit is not None:
            params["cluster_unit"] = cluster_unit
        if max_items is not None:
            params["max_items"] = max_items
        data, meta = self._payload(
            await self._send(
                "GET",
                "/v1/features/in-bounds",
                params=params,
                allow_public_api_key=True,
                circuit="viewport",
            )
        )
        _verify_feature_match_echo(meta, sent_match=sent_match, sent_exclude=sent_exclude)
        cluster = meta.get("cluster")
        if isinstance(cluster, Mapping) and "cluster_unit" in cluster:
            data["cluster_unit"] = cluster.get("cluster_unit")
        return data

    async def get_feature(
        self,
        feature_id: str,
        *,
        circuit: Literal["features", "fuel_refs", "same_places"] = "features",
    ) -> dict[str, Any] | None:
        """단건 상세. 404 → None. 사용자가 연 상세가 아닌 조회(주유소 확인, 같은 곳의 다른 자료)는 자기 회로로 부른다."""
        segment = _path_segment(feature_id)
        if segment is None:
            return None
        # 계약 경로 표(test_kor_travel_map_contract)가 f-string 자리 이름으로 경로를 대조한다.
        feature_id = segment
        resp = await self._send(
            "GET", f"/v1/features/{feature_id}", allow_public_api_key=True, circuit=circuit
        )
        if resp.status_code == status.HTTP_404_NOT_FOUND:
            return None
        return self._data(resp)

    async def get_feature_containing_areas(
        self,
        feature_id: str,
        *,
        area_kinds: Sequence[str] = (),
        page_size: int = 10,
    ) -> list[dict[str, Any]]:
        """feature 대표점을 덮는 공개 area(국립공원·보호지역·위험지역…).

        Map `GET /v1/features/{feature_id}/containing-areas` — 작은 면 먼저(가장 구체적인 구역). 선택 정보라
        자기 회로·자리(`areas`)를 쓴다 — 실패가 상세 조회(`features`) 회로를 열면 안 된다. 404는 조용히 빈
        목록으로 접지 않고 `KorTravelMapFeatureNotFound`로 올린다 — 상세를 막 읽은 뒤의 404는 대개 Map에 이
        경로가 아직 없다는 뜻(배포 순서 실수)이라 호출자가 저하로 드러낸다.
        """
        segment = _path_segment(feature_id)
        if segment is None:
            return []
        feature_id = segment
        params: dict[str, Any] = {"page_size": page_size}
        if area_kinds:
            params["area_kind"] = list(area_kinds)
        resp = await self._send(
            "GET",
            f"/v1/features/{feature_id}/containing-areas",
            params=params,
            allow_public_api_key=True,
            circuit="areas",
        )
        # 대표 좌표가 없는 feature는 Map이 200 + 빈 items를 준다.
        items = self._data(resp).get("items")
        return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []

    async def get_feature_boundaries(self, feature_id: str) -> list[dict[str, Any]]:
        """장소에 붙은 국가유산 지정·보호구역의 경계. 없으면 빈 목록이다.

        Map `GET /v1/features/{feature_id}/boundaries`. 선택 정보라 자기 회로(`boundaries`)를 쓴다.
        """
        segment = _path_segment(feature_id)
        if segment is None:
            return []
        feature_id = segment
        resp = await self._send(
            "GET",
            f"/v1/features/{feature_id}/boundaries",
            allow_public_api_key=True,
            circuit="boundaries",
        )
        items = self._data(resp).get("items")
        return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []

    async def rail_station_places(self, identity_keys: Sequence[str]) -> dict[str, dict[str, Any]]:
        """transport 역 키 → 그 역의 Map 장소(``feature_id``·``lon``·``lat``). 장소가 없는 키는 빠진다.

        Map `GET /v1/features/rail-stations`(한 번에 20개). 찾은 것과 없는 것을 모두 보관해 같은 역을 다시 열 때 부르지
        않는다. 역 키는 transport가 준 것뿐이라 보관하는 수는 역 수(약 1,300)를 넘지 않는다. 선택 정보라 다시 보내지
        않고 `RAIL_STATIONS_TOTAL_TIMEOUT_SECONDS` 안에 끝낸다. 한 역의 앞뒤 역은 20개를 넘지 않아 한 번만 보낸다.
        """
        now, cache = self._clock(), self._rail_station_cache
        keys = list(dict.fromkeys(identity_keys))
        wanted = [key for key in keys if key not in cache or cache[key][0] <= now]
        for start in range(0, len(wanted), RAIL_STATIONS_MAX_KEYS):
            chunk = wanted[start : start + RAIL_STATIONS_MAX_KEYS]
            resp = await self._send(
                "GET",
                "/v1/features/rail-stations",
                params={"identity_key": chunk},
                allow_public_api_key=True,
                retry=False,
                request_timeout=httpx.Timeout(RAIL_STATIONS_TIMEOUT_SECONDS),
                circuit="rail_stations",
                total_timeout=RAIL_STATIONS_TOTAL_TIMEOUT_SECONDS,
            )
            # 이 조회가 없는 옛 Map은 `rail-stations`를 장소 id로 읽어 404를 준다. 매번 다시 묻지 않게 잠시 없는 것으로 보관한다.
            missing = resp.status_code == status.HTTP_404_NOT_FOUND
            items = [] if missing else self._data(resp).get("items")
            if not isinstance(items, list):
                raise KorTravelMapContractError("역 장소 응답에 items가 없습니다.")
            found = {
                item["identity_key"]: item
                for item in items
                if isinstance(item, dict) and isinstance(item.get("identity_key"), str)
            }
            ttl = RAIL_STATIONS_MISSING_TTL_SECONDS if missing else RAIL_STATIONS_CACHE_TTL_SECONDS
            for key in chunk:
                cache[key] = (now + ttl, found.get(key))
        return {key: value for key in keys if (value := cache[key][1]) is not None}

    async def get_features(
        self,
        feature_ids: Sequence[str],
        *,
        known_row_revisions: Mapping[str, int] | None = None,
    ) -> dict[str, FeatureBatchItem]:
        """5-state ``trip_card`` batch를 cap 단위로 조회하고 exhaustively 검증한다."""
        unique = list(dict.fromkeys(feature_ids))
        revisions = dict(known_row_revisions or {})
        if not set(revisions) <= set(unique) or any(
            isinstance(revision, bool)
            or not isinstance(revision, int)
            or not 1 <= revision <= _POSTGRES_BIGINT_MAX
            for revision in revisions.values()
        ):
            raise ValueError(
                "known_row_revisions는 요청 ID의 PostgreSQL bigint 범위 양의 정수여야 합니다."
            )
        decoded: dict[str, FeatureBatchItem] = {}
        for start in range(0, len(unique), self._batch_chunk_size):
            chunk = unique[start : start + self._batch_chunk_size]
            request_items = [
                {
                    "feature_id": feature_id,
                    **(
                        {"known_row_revision": revisions[feature_id]}
                        if feature_id in revisions
                        else {}
                    ),
                }
                for feature_id in chunk
            ]
            response = await self._send(
                "POST",
                "/v1/features/batch",
                json={"items": request_items, "projection": "trip_card"},
                circuit="trips",
            )
            if response.status_code == status.HTTP_404_NOT_FOUND:
                raise KorTravelMapContractError("feature batch endpoint가 404를 반환했습니다.")
            data = self._data(response)
            raw_items = data.get("items")
            if not isinstance(raw_items, list):
                raise KorTravelMapContractError("feature batch data 셰입이 올바르지 않습니다.")
            _note_additive_fields(data, _BATCH_DATA_FIELDS, what="batch_data")
            chunk_items = [_decode_feature_batch_item(item) for item in raw_items]
            if [item.feature_id for item in chunk_items] != chunk:
                raise KorTravelMapContractError(
                    "feature batch 응답이 요청 ID와 순서를 정확히 보존하지 않습니다."
                )
            for item in chunk_items:
                known_revision = revisions.get(item.feature_id)
                if isinstance(item, UnchangedFeatureBatchItem):
                    if known_revision != item.row_revision:
                        raise KorTravelMapContractError(
                            "feature batch unchanged revision이 요청 validator와 다릅니다."
                        )
                elif (
                    isinstance(item, FoundFeatureBatchItem) and known_revision == item.row_revision
                ):
                    raise KorTravelMapContractError(
                        "feature batch found item이 일치하는 validator를 무시했습니다."
                    )
                decoded[item.feature_id] = item
        return decoded

    async def features_nearby(
        self,
        *,
        lon: float,
        lat: float,
        radius_m: float,
        kinds: Sequence[str] | None = None,
        category: str | None = None,
        page_size: int | None = None,
        cursor: str | None = None,
        sort: str | None = None,
    ) -> dict[str, Any]:
        """반경 조회. data = {origin, items:[+distance_m]} + threaded next_cursor/total.

        pagination은 `meta.page`(구 `data.next_cursor` 폐기) — client가 data로 re-projection.
        """
        params: dict[str, Any] = {"lon": lon, "lat": lat, "radius_m": radius_m}
        if kinds:
            params["kind"] = list(kinds)
        if category is not None:
            params["category"] = category
        if page_size is not None:
            params["page_size"] = page_size
        if cursor is not None:
            params["cursor"] = cursor
        if sort is not None:
            params["sort"] = sort
        data, meta = self._payload(
            await self._send(
                "GET",
                "/v1/features/nearby",
                params=params,
                allow_public_api_key=True,
                circuit="viewport",
            )
        )
        return self._thread_page(data, meta)

    async def search_features(
        self,
        *,
        q: str | None = None,
        min_lon: float | None = None,
        min_lat: float | None = None,
        max_lon: float | None = None,
        max_lat: float | None = None,
        kinds: Sequence[str] | None = None,
        category: str | None = None,
        page_size: int | None = None,
        cursor: str | None = None,
        include_total: bool = False,
    ) -> dict[str, Any]:
        """텍스트 검색(feature만). data = {items} + threaded next_cursor/total.

        bbox는 ADR-048 clean cut으로 분리 float 4개(min_lon/min_lat/max_lon/max_lat).
        pagination은 `meta.page`(구 `data.next_cursor`/`total_count` 폐기). `total`은
        `include_total=true` opt-in일 때만 채워짐(기본 null).
        """
        params: dict[str, Any] = {}
        if q is not None:
            params["q"] = q
        if min_lon is not None:
            params["min_lon"] = min_lon
        if min_lat is not None:
            params["min_lat"] = min_lat
        if max_lon is not None:
            params["max_lon"] = max_lon
        if max_lat is not None:
            params["max_lat"] = max_lat
        if kinds:
            params["kind"] = list(kinds)
        if category is not None:
            params["category"] = category
        if page_size is not None:
            params["page_size"] = page_size
        if cursor is not None:
            params["cursor"] = cursor
        if include_total:
            params["include_total"] = True
        data, meta = self._payload(
            await self._send(
                "GET",
                "/v1/features/search",
                params=params,
                allow_public_api_key=True,
                circuit="search",
            )
        )
        return self._thread_page(data, meta)

    async def categories(self, *, include_counts: bool = False) -> dict[str, Any]:
        """카테고리 카탈로그(정적 145건). data = {items, include_counts}.

        **`active_only`는 보내지 않는다.** Map `/v1/categories`가 선언하는 query는
        `include_counts` 하나뿐이다(스냅샷 기준, `routers/categories.py`: "과거의
        ``active_only`` 스위치는 비공개 분포를 공개 표면에 노출했기에 제거됐다 — T-VN-04, F-1").
        FastAPI는 선언하지 않은 query를 422가 아니라 **조용히 버리므로** 계속 보내면 필터가
        걸린 척하는 200이 돌아온다. 제거 전 실제 upstream 동작도 확인했다: 옛 `active_only`는
        item 목록이 아니라 `db_feature_count`/`db_active` **집계 기준**만 바꿨고
        (`_STATIC_CATEGORIES`는 항상 전량), 그 집계는 이제 항상 ADR-067 공개 projection이다.

        catalog 항목별 `is_active`는 응답에 그대로 온다(required bool) — "활성만" 필터가
        필요하면 **소비 계층**이 그 필드로 거른다(`api/v1/features.py`·
        `api/v1/admin/category_mappings.py`). transport는 필터를 흉내내지 않는다(ADR-005).
        """
        return self._data(
            await self._send(
                "GET",
                "/v1/categories",
                params={"include_counts": include_counts},
                allow_public_api_key=True,
                # 개수 집계는 DB를 읽는다. 개수 없는 정적 카탈로그는 기본 범위에 둔다.
                circuit="lists" if include_counts else "features",
            )
        )

    async def public_beaches(
        self,
        *,
        sido_code: str | None = None,
        sigungu_code: str | None = None,
        q: str | None = None,
        page_size: int | None = None,
        cursor: str | None = None,
    ) -> dict[str, Any]:
        """공개 해수욕장 목록. data = {items} + threaded next_cursor/total."""
        params: dict[str, Any] = {}
        if sido_code is not None:
            params["sido_code"] = sido_code
        if sigungu_code is not None:
            params["sigungu_code"] = sigungu_code
        if q is not None:
            params["q"] = q
        if page_size is not None:
            params["page_size"] = page_size
        if cursor is not None:
            params["cursor"] = cursor
        data, meta = self._payload(
            await self._send(
                "GET",
                "/v1/public/beaches",
                params=params,
                allow_public_api_key=True,
                circuit="lists",
            )
        )
        return self._thread_page(data, meta)

    async def public_beach_markers(
        self,
        *,
        min_lon: float | None = None,
        min_lat: float | None = None,
        max_lon: float | None = None,
        max_lat: float | None = None,
        sido_code: str | None = None,
        sigungu_code: str | None = None,
        max_items: int | None = None,
    ) -> dict[str, Any]:
        """공개 해수욕장 지도 marker layer. data = {layer_key, display_name, items}."""
        params: dict[str, Any] = {}
        for key, value in (
            ("min_lon", min_lon),
            ("min_lat", min_lat),
            ("max_lon", max_lon),
            ("max_lat", max_lat),
            ("sido_code", sido_code),
            ("sigungu_code", sigungu_code),
            ("max_items", max_items),
        ):
            if value is not None:
                params[key] = value
        return self._data(
            await self._send(
                "GET",
                "/v1/public/beaches/map-markers",
                params=params,
                allow_public_api_key=True,
                circuit="lists",
            )
        )

    async def get_public_beach(self, feature_id: str) -> dict[str, Any] | None:
        """공개 해수욕장 상세. 404 → None."""
        segment = _path_segment(feature_id)
        if segment is None:
            return None
        # 계약 경로 표(test_kor_travel_map_contract)가 f-string 자리 이름으로 경로를 대조한다.
        feature_id = segment
        resp = await self._send(
            "GET", f"/v1/public/beaches/{feature_id}", allow_public_api_key=True
        )
        if resp.status_code == status.HTTP_404_NOT_FOUND:
            return None
        return self._data(resp)

    async def public_festivals_monthly(
        self,
        *,
        year: int | None = None,
        month: int | None = None,
        sido_code: str | None = None,
        sigungu_code: str | None = None,
        min_lon: float | None = None,
        min_lat: float | None = None,
        max_lon: float | None = None,
        max_lat: float | None = None,
        page_size: int | None = None,
        cursor: str | None = None,
        include_months: bool = True,
    ) -> dict[str, Any]:
        """공개 월별 축제 목록. data = {months, items} + threaded next_cursor/total.

        bbox 4값(함께)은 Map이 목록·months를 그 범위로 좁힌다. bbox를 모르는 옛 Map은 query를
        조용히 버리므로 호출부가 응답 좌표로 한 번 더 거른다(`services/notice_plan_highlights.py`).
        """
        params: dict[str, Any] = {"include_months": include_months}
        for key, value in (
            ("year", year),
            ("month", month),
            ("sido_code", sido_code),
            ("sigungu_code", sigungu_code),
            ("min_lon", min_lon),
            ("min_lat", min_lat),
            ("max_lon", max_lon),
            ("max_lat", max_lat),
            ("page_size", page_size),
            ("cursor", cursor),
        ):
            if value is not None:
                params[key] = value
        cache_key = tuple(sorted(params.items()))
        cached = self._festivals_monthly_cache.get(cache_key)
        if cached is not None and self._clock() - cached[0] < FESTIVALS_MONTHLY_CACHE_TTL_SECONDS:
            return copy.deepcopy(cached[1])
        # 같은 첫 조회 월에 동시에 몰린 요청은 Map에 한 번만 보낸다(single-flight). 조회는 분리된 task라
        # 한 호출자가 취소돼도(연결 끊김·종료) 다른 호출자와 캐시 채우기는 계속된다.
        task = self._festivals_monthly_inflight.get(cache_key)
        if task is None:
            # 서로 다른 첫 조회 월이 몰려도 공유 조회 task 수를 축제 자리 수로 묶는다(task는 요청과 분리돼
            # 살아남으므로 바깥에서 센다). locked 검사와 acquire 사이에는 suspension이 없다(semaphore fast path).
            if self._festivals_slots.locked():
                BULKHEAD_REJECTIONS.labels(provider="kor_travel_map", scope="festivals").inc()
                raise KorTravelMapUnavailable(
                    "kor-travel-map 축제 동시 호출 상한 — 호출하지 않음", code="BULKHEAD_FULL"
                )
            await self._festivals_slots.acquire()
            try:
                task = asyncio.create_task(
                    self._fetch_and_cache_festivals_monthly(cache_key, params)
                )
            except BaseException:
                self._festivals_slots.release()
                raise
            self._festivals_monthly_inflight[cache_key] = task
            # 정리는 done-callback에서 — 시작 전에 취소된 task는 coroutine의 finally가 돌지 않는다.
            task.add_done_callback(lambda done: self._finish_festivals_monthly(cache_key, done))
        try:
            page = await asyncio.shield(task)
        except asyncio.CancelledError:
            # 이 호출자가 취소된 것이 아니라 공유 조회가 취소됐다(client 종료) — 503으로 바꾼다.
            if task.cancelled() and not _current_task_cancelling():
                raise KorTravelMapUnavailable(
                    "kor-travel-map 축제 조회 취소됨(종료 중)", code="SHUTTING_DOWN"
                ) from None
            raise
        except KorTravelMapUnavailable as exc:
            # 기다린 호출자마다 새 예외 — 같은 예외 객체에 traceback이 쌓이지 않게.
            raise KorTravelMapUnavailable(
                str(exc),
                code=exc.code,
                details=exc.details,
                retry_after_seconds=exc.retry_after_seconds,
                status_code=exc.status_code,
                error_class=exc.error_class,
            ) from exc
        return copy.deepcopy(page)

    async def _fetch_and_cache_festivals_monthly(
        self, cache_key: tuple[tuple[str, Any], ...], params: dict[str, Any]
    ) -> dict[str, Any]:
        """single-flight 조회 본체 — 성공만 캐시한다. 반환값은 캐시 사본이다(호출자는 다시 복사한다)."""
        page = await self._fetch_public_festivals_monthly(params)
        cache = self._festivals_monthly_cache
        cache.pop(cache_key, None)
        cache[cache_key] = (self._clock(), copy.deepcopy(page))
        while len(cache) > _FESTIVALS_MONTHLY_CACHE_MAX:
            cache.pop(next(iter(cache)))
        return cache[cache_key][1]

    def _finish_festivals_monthly(
        self, cache_key: tuple[tuple[str, Any], ...], task: asyncio.Task[dict[str, Any]]
    ) -> None:
        """조회 task가 어떻게 끝나든(시작 전 취소 포함) 자리를 한 번 놓고 in-flight에서 뺀다."""
        self._festivals_slots.release()
        if self._festivals_monthly_inflight.get(cache_key) is task:
            del self._festivals_monthly_inflight[cache_key]
        if not task.cancelled():
            task.exception()

    async def _fetch_public_festivals_monthly(self, params: dict[str, Any]) -> dict[str, Any]:
        default = self._http.timeout
        data, meta = self._payload(
            await self._send(
                "GET",
                "/v1/public/festivals/monthly",
                params=params,
                allow_public_api_key=True,
                circuit="festivals",
                request_timeout=httpx.Timeout(
                    connect=default.connect,
                    read=FESTIVALS_MONTHLY_READ_TIMEOUT_SECONDS,
                    write=default.write,
                    pool=default.pool,
                ),
            )
        )
        return self._thread_page(data, meta)

    async def public_festival_markers(
        self,
        *,
        year: int | None = None,
        month: int | None = None,
        min_lon: float | None = None,
        min_lat: float | None = None,
        max_lon: float | None = None,
        max_lat: float | None = None,
        max_items: int | None = None,
    ) -> dict[str, Any]:
        """공개 축제 지도 marker layer. data = {layer_key, display_name, items}."""
        params: dict[str, Any] = {}
        for key, value in (
            ("year", year),
            ("month", month),
            ("min_lon", min_lon),
            ("min_lat", min_lat),
            ("max_lon", max_lon),
            ("max_lat", max_lat),
            ("max_items", max_items),
        ):
            if value is not None:
                params[key] = value
        return self._data(
            await self._send(
                "GET",
                "/v1/public/festivals/map-markers",
                params=params,
                allow_public_api_key=True,
                circuit="lists",
            )
        )

    async def get_public_festival(self, feature_id: str) -> dict[str, Any] | None:
        """공개 축제 상세. 404 → None."""
        segment = _path_segment(feature_id)
        if segment is None:
            return None
        # 계약 경로 표(test_kor_travel_map_contract)가 f-string 자리 이름으로 경로를 대조한다.
        feature_id = segment
        resp = await self._send(
            "GET", f"/v1/public/festivals/{feature_id}", allow_public_api_key=True
        )
        if resp.status_code == status.HTTP_404_NOT_FOUND:
            return None
        return self._data(resp)

    async def public_curation_groups(
        self,
        *,
        min_lon: float | None = None,
        min_lat: float | None = None,
        max_lon: float | None = None,
        max_lat: float | None = None,
        theme_slug: str | None = None,
        page_size: int | None = None,
        cursor: str | None = None,
    ) -> dict[str, Any]:
        """공개 큐레이션 Feature 그룹(Feature 1건 + 그 Feature가 속한 공개 membership 전부).

        data = {items:[{feature, curations, curation_count}]} + threaded next_cursor.
        bbox 4값은 함께 보내야 한다(Map이 일부만 오면 422). 추천 여행 주변 정보가 쓴다.
        """
        params: dict[str, Any] = {}
        for key, value in (
            ("min_lon", min_lon),
            ("min_lat", min_lat),
            ("max_lon", max_lon),
            ("max_lat", max_lat),
            ("theme_slug", theme_slug),
            ("page_size", page_size),
            ("cursor", cursor),
        ):
            if value is not None:
                params[key] = value
        data, meta = self._payload(
            await self._send(
                "GET",
                "/v1/curations",
                params=params,
                allow_public_api_key=True,
                circuit="viewport",
            )
        )
        return self._thread_page(data, meta)

    async def healthz(self) -> dict[str, Any]:
        """liveness. envelope 없이 raw 객체일 수 있어 그대로 반환."""
        resp = await self._send("GET", "/health")
        body = resp.json()
        return body if isinstance(body, dict) else {"status": "unknown"}


def _reject_non_finite_constant(value: str) -> Any:
    raise KorTravelMapContractError(f"kor-travel-map JSON 응답에 비유한 수가 있습니다: {value}")


def _finite_json_float(value: str) -> float:
    parsed = float(value)
    if not math.isfinite(parsed):
        raise KorTravelMapContractError(
            f"kor-travel-map JSON 응답에 범위를 벗어난 실수가 있습니다: {value}"
        )
    return parsed


def _object_without_duplicates(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    """JSON object의 중복 member를 마지막 값으로 조용히 덮어쓰지 않는다."""
    value: dict[str, Any] = {}
    for key, item in pairs:
        if key in value:
            raise KorTravelMapContractError(
                f"kor-travel-map JSON 응답에 중복 key가 있습니다: {key}"
            )
        value[key] = item
    return value


def _error_details(resp: httpx.Response) -> dict[str, Any] | None:
    """RFC7807 problem+json의 top-level 확장 `details`(dict)를 읽는다. 없거나 dict가 아니면 None."""
    try:
        payload = resp.json()
    except ValueError:
        return None
    if isinstance(payload, Mapping):
        details = payload.get("details")
        if isinstance(details, dict):
            return details
    return None


def _echo_selectors(value: object) -> frozenset[str] | None:
    """echo 한쪽(`match`/`exclude`) — 문자열 목록이면 집합, 아니면 None(타입 불일치)."""
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        return None
    return frozenset(value)


def _verify_feature_match_echo(
    meta: Mapping[str, Any], *, sent_match: Sequence[str], sent_exclude: Sequence[str]
) -> None:
    """`meta.feature_match`가 보낸 선택자와 **집합으로** 같은지 본다(순서 차이는 통과).

    다음은 모두 불일치다: echo 없음, `null`, 객체가 아님, `match`/`exclude` 키 없음, 목록이 아님, 문자열이 아닌
    원소, 집합이 다름. 불일치면 보낸 선택자와 받은 echo를 ERROR로 남기고 `KorTravelMapFilterEchoMismatch`를 낸다.
    """
    received = meta.get("feature_match")
    matched = False
    if isinstance(received, Mapping) and "match" in received and "exclude" in received:
        echo_match = _echo_selectors(received["match"])
        echo_exclude = _echo_selectors(received["exclude"])
        matched = echo_match == frozenset(sent_match) and echo_exclude == frozenset(sent_exclude)
    if matched:
        return
    logger.error(
        "kor_travel_map.feature_filter_unverified error_class=FeatureFilterEchoMismatch "
        "sent_match=%s sent_exclude=%s received=%r",
        list(sent_match),
        list(sent_exclude),
        received,
    )
    raise KorTravelMapFilterEchoMismatch(
        "kor-travel-map in-bounds 응답의 meta.feature_match가 보낸 선택자와 다릅니다",
        sent_match=sent_match,
        sent_exclude=sent_exclude,
        received=received,
    )


def _error_code(resp: httpx.Response) -> str | None:
    """RFC7807 problem+json의 top-level 확장 `code`를 읽는다(구 `error.code`는 fallback)."""
    try:
        payload = resp.json()
    except ValueError:
        return None
    if isinstance(payload, Mapping):
        code = payload.get("code")  # problem+json top-level 확장(kor_travel_map 0e45bd7)
        if isinstance(code, str):
            return code
        error = payload.get("error")  # 구 envelope fallback
        if isinstance(error, Mapping):
            legacy = error.get("code")
            if isinstance(legacy, str):
                return legacy
    return None


def create_kor_travel_map_client(app_settings: Settings) -> KorTravelMapClient:
    """설정 기반 client 생성 (httpx.AsyncClient 1개)."""
    http = ApiCallLoggingClient(
        base_url=app_settings.pinvi_kor_travel_map_api_base_url,
        timeout=app_settings.pinvi_kor_travel_map_timeout_seconds,
        limits=httpx.Limits(
            max_connections=100,
            max_keepalive_connections=20,
            keepalive_expiry=KEEPALIVE_EXPIRY_SECONDS,
        ),
        event_hooks=api_call_event_hooks(provider="kor_travel_map"),
    )
    return KorTravelMapClient(
        http,
        service_token=app_settings.pinvi_kor_travel_map_service_token,
        public_api_key=(
            app_settings.pinvi_kor_travel_map_public_api_key or app_settings.pinvi_vworld_api_key
        ),
        max_attempts=app_settings.pinvi_kor_travel_map_max_attempts,
        batch_chunk_size=app_settings.pinvi_kor_travel_map_batch_chunk_size,
        surface_concurrency={
            "features": app_settings.pinvi_kor_travel_map_features_max_concurrency,
            "search": app_settings.pinvi_kor_travel_map_search_max_concurrency,
            "trips": app_settings.pinvi_kor_travel_map_trips_max_concurrency,
            "viewport": app_settings.pinvi_kor_travel_map_viewport_max_concurrency,
        },
    )


@asynccontextmanager
async def kor_travel_map_client_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """FastAPI lifespan — httpx client 1개 생성 후 `app.state`에 보관."""
    client = create_kor_travel_map_client(settings)
    app.state.kor_travel_map_client = client
    logger.info(
        "kor_travel_map.client_ready",
        extra={"base_url": settings.pinvi_kor_travel_map_api_base_url},
    )
    async with outbound_resilience_lifespan():
        try:
            yield
        finally:
            await client.aclose()
            app.state.kor_travel_map_client = None


def get_kor_travel_map_client(request: Request) -> KorTravelMapClient:
    """FastAPI 의존성 — `app.state`의 client. 미주입 시 503."""
    client = getattr(request.app.state, "kor_travel_map_client", None)
    if not isinstance(client, KorTravelMapClient):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "FEATURE_SERVICE_UNAVAILABLE",
                "message": "지도 feature 서비스가 일시적으로 사용 불가합니다.",
            },
        )
    return client


KorTravelMapHttpClientDep = Annotated[KorTravelMapClient, Depends(get_kor_travel_map_client)]


def get_optional_kor_travel_map_client(request: Request) -> KorTravelMapClient | None:
    """FastAPI 의존성 — client 또는 None. 미주입 시 503이 아니라 None 반환.

    feature가 보조 정보인 경로(trip 상세 view 등)에서 쓴다 — client 부재 시 POI
    `feature_snapshot`으로 degrade한다. 사용자 대면 feature read 라우터는
    `get_kor_travel_map_client`(503)를 쓴다.
    """
    client = getattr(request.app.state, "kor_travel_map_client", None)
    return client if isinstance(client, KorTravelMapClient) else None


OptionalKorTravelMapHttpClientDep = Annotated[
    KorTravelMapClient | None, Depends(get_optional_kor_travel_map_client)
]
