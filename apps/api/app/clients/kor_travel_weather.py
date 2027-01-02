"""`kor-travel-weather` 공개 REST client (transport-only) — ADR-068.

`kor-travel-weather`의 `/v1/weather/*` 공개 read를 호출하는 httpx 기반 client다. 운영에서는 날씨 전용
읽기 자격을 헤더로 보낸다. 관리자나 다른 서비스의 키는 쓰지 않는다.
(`docs/integrations/kor-travel-weather.md` §2.1).

- transport 역할만 한다(kor_travel_map.py와 동일 원칙). 응답은 envelope(`{data, meta}`)에서
  `data`만 풀어 반환한다. Pinvi schema(`FeatureWeatherCard` 등)로의 매핑은 라우터/서비스
  계층 책임이다(P3/P4/P5, T-362~364).
- 5개 엔드포인트를 구현한다 — 설계 문서 §2.1이 정한 Pinvi 소비 표면 전체다:
  `resolve`(좌표→location 1회 해석) / `markers`(다지점 현재값+특보) / `latest`(단일 지점
  현재값) / `forecast`(단일 지점 예보 구간) / `nearby`(반경 내 location 목록 +
  현재값, T-368 지도 weather marker 전용). `get_location`/`list_locations`/admin
  표면은 Pinvi가 쓰지 않으므로 만들지 않는다.
- 최초 라우팅 대상은 `GET /features/{id}/weather` 등 feature 축 weather였다
  (T-360/P1). T-368부터는 feature와 무관한 지도 marker 축도 이 client를 쓴다 —
  두 축 모두 `kor_travel_map.py`를 거치지 않는다는 점은 동일하다.

계약: `docs/integrations/kor-travel-weather.md`, 원본
`kor-travel-weather` `packages/kor-travel-weather-api/openapi.json`.
"""

from __future__ import annotations

import asyncio
import logging
import math
import re
import time
from collections.abc import AsyncIterator, Callable, Collection, Iterator, Mapping, Sequence
from contextlib import asynccontextmanager, contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Annotated, Any
from urllib.parse import quote

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, status
from kortravelcommon.backoff import exponential_delay
from pydantic import ValidationError

from app.clients._resilience import BULKHEAD_REJECTIONS
from app.clients.kor_travel_weather_detail import SERVICE_TOKEN_HEADER
from app.clients.weather_alert_events import RegionalAlertEvents
from app.clients.weather_wildfire import WildfireRisk
from app.core.config import Settings, settings
from app.core.time import parse_iso_datetime
from app.middleware.api_call_logging import ApiCallLoggingClient, api_call_event_hooks

logger = logging.getLogger(__name__)

_LAT_MIN, _LAT_MAX = 33.0, 43.0
_LON_MIN, _LON_MAX = 124.0, 132.0
_RADIUS_KM_MAX = 500.0
_MARKERS_MAX_LOCATION_IDS = 500  # 서버 422 상한(OpenAPI 스키마 밖, `docs/weather-api.md`)
_LATEST_MAX_LIMIT = 1000
_FORECAST_MAX_LIMIT = 5000
_NEARBY_LIMIT_MAX = 100  # 서버 스키마 상한(OpenAPI `nearby` limit maximum)

# 회로차단 기본값(ADR-074 결정 4(c), `docs/integrations/kor-travel-weather.md` §8.3 "대응").
# 단위는 **논리 호출**(`_send` 1회 — 재시도 attempt가 아니다), 회로는 엔드포인트마다 하나다(T-378). 연속 실패가 임계에 닿으면 open
# 동안 transport를 부르지 않고 즉시 `KorTravelWeatherUnavailable`이며, open이 끝나면 half-open
# 시험 호출 1회만 내보낸다. env·settings로 노출하지 않는다 — 값을 바꾸기로 하면(ADR-074 열린
# 결정 2) 그때 settings로 승격한다. 보존 기간 점검은 별도 클라이언트로 화면 회로와 분리한다.
_CIRCUIT_FAILURE_THRESHOLD = 3
# 30초보다 드문 view도 곧바로 새 timeout 시험을 만들지 않게 한다(#621).
_CIRCUIT_OPEN_SECONDS = 120.0

# host 회로(T-379) — 엔드포인트 회로 **앞에** 하나 더 둔다. connect 단계 실패(`ConnectError`, 또는 deadline이
# 깎지 않은 상한에서 난 `ConnectTimeout`)만 세고 같은 임계·open 시간을 쓴다. 연결조차 안 되는 것은 엔드포인트가
# 아니라 서비스 전체 장애의 증거라, 열리면 모든 엔드포인트가 함께 즉시 `Unavailable`이다. 응답을 받은 호출
# (`_send` 성공)이 연속 수를 되돌린다. read timeout·5xx는 연결이 됐다는 뜻이라 host 회로에 세지 않는다(그것은
# 엔드포인트 회로 몫). deadline 범위당 최대 1회 규칙도 같다.
_HOST_CIRCUIT_NAME = "host"

# 호출자 deadline(event loop 시각) — trip view가 view 예산 안에서 weather를 부를 때 건다.
# 설정돼 있으면 attempt마다 (a) httpx 단계별 timeout을 남은 시간으로 깎고 (b) attempt 전체를
# `asyncio.timeout(남은 시간)`으로 묶는다(본문이 찔끔찔끔 와도 deadline을 넘지 않게). 그래야 연결은
# 받고 응답하지 않는 피호출자(read 10 s — 2026-11-02부터 read timeout은 재시도하지 않는다)도 예산 안에서 **attempt timeout**으로 끝나
# 회로차단 실패로 세진다 — 바깥 `asyncio.timeout`의 취소는 실패로 세지 않으므로(결과 없음), 이것이
# 없으면 trip view 트래픽만으로는 회로가 열리지 않는다.
#
# 단, deadline이 깎은 timeout이 "피호출자 장애"의 증거가 되려면 attempt가 의미 있는 시간을 받았어야
# 한다: attempt 예산이 정상 read timeout의 `_DEADLINE_MEANINGFUL_READ_FRACTION` 이상일 때만 실패로
# 세고, 그보다 짧은 예산에서 깎인 timeout은 "호출자 예산 소진"(`KorTravelWeatherDeadlineExhausted`,
# 회로 미집계)이다 — 느리지만 살아 있는 피호출자에서 한 view의 병렬 forecast 10개가 예산 끝에 함께
# 끊겨 회로를 여는 일을 막는다. 같은 범위에서 **같은 엔드포인트가** 이미 성공했으면(그 엔드포인트가 살아
# 있다는 증거, 예: forecast(loc A) 성공 뒤 forecast(loc B)가 예산 끝에서 끊김) deadline이 깎은 timeout은
# 예산 길이와 무관하게 소진으로 본다 — 다른 엔드포인트(markers)의 성공은 보호하지 않는다. 또 한 deadline 범위에서 세는
# 실패는 엔드포인트마다 **최대 1회**다.
#
# 성공 관측·실패 집계·회로는 전부 **엔드포인트별**이다(T-378, #584 최종 리뷰). 한 view에서 markers·resolve는
# 응답하고 forecast만 멈추면, 범위 전체의 성공 관측이 forecast의 hang을 "소진"으로 바꾸고 markers 성공이
# 공유 회로의 연속 실패 수를 0으로 되돌려 회로가 영영 열리지 않았다(view마다 ≈9.9 s). 이제 같은 엔드포인트의
# 성공만 그 엔드포인트의 timeout을 소진으로 보고, 범위당 실패 1회도 엔드포인트마다이며, 회로도 엔드포인트마다
# 하나라 forecast만 열리고 markers는 계속 산다. 대가: view 예산(≈9.9 s) 안에 한 번도 응답하지 않는 엔드포인트는
# 느린 것뿐이라도 실패로 센다(같은 view에서 그 엔드포인트가 한 번이라도 응답했으면 보호).
#
# 단건 카드(2026-11-02)는 예산(≈3.9 s)이 이 하한(read 10 s의 절반)보다 짧다. 하한을 그대로 두면 연결은 받고
# 응답하지 않는 `/resolve`를 카드 트래픽으로는 영영 세지 못한다(카드마다 3.9 s를 쓰고 `/resolve`를 하나씩 더
# 보낸다). 카드는 `count_short_timeouts_for=("resolve",)`와 카드 예산의 절반(`min_counted_remaining`)으로
# `/resolve`만 세고, 그 실패는 **카드 전용 회로**(`resolve@short`)에 쌓는다. 카드 예산으로는 '느리지만 살아
# 있음(4~9 s)'과 '응답 없음'을 가를 수 없으므로, trip view(≈9.9 s 예산)와 공유하는 `resolve`·latest·forecast
# 회로는 카드가 열지 않는다.
_DEADLINE_MEANINGFUL_READ_FRACTION = 0.5
_SHORT_BUDGET_CIRCUIT_SUFFIX = "@short"
# attempt 전체 `asyncio.timeout(남은 시간)`보다 httpx의 pool 단계 timeout이 먼저 나게 하는 여유 — 그래야
# 우리 쪽 연결 풀 경합이 `PoolTimeout`으로 드러나 피호출자 실패로 세지 않는다.
_POOL_TIMEOUT_GRACE_SECONDS = 0.05


def _location_path(location_id: str, leaf: str) -> str:
    """`/v1/weather/locations/{location_id}/{leaf}` — id를 한 경로 세그먼트로 quote한다(`/`가 경로를 쪼개지 않게)."""
    return f"/v1/weather/locations/{quote(location_id, safe='')}/{leaf}"


@dataclass(slots=True)
class _ScopeState:
    """deadline 범위의 공유 상태 — 중첩 범위도 같은 객체를 써서 두 번 세지 않는다."""

    counted_endpoints: set[str] = field(default_factory=set)
    succeeded_endpoints: set[str] = field(default_factory=set)
    host_counted: bool = False


@dataclass(slots=True)
class _CallScope:
    deadline: float
    state: _ScopeState
    #: 짧은 예산에서도 deadline이 깎은 timeout을 실패로 세는 엔드포인트와, 그때 attempt가 받았어야 하는
    #: 최소 남은 시간(`kor_travel_weather_call_deadline` 참조).
    count_short_timeouts_for: frozenset[str] = frozenset()
    min_counted_remaining: float = 0.0


_call_scope: ContextVar[_CallScope | None] = ContextVar(
    "kor_travel_weather_call_scope", default=None
)


@contextmanager
def kor_travel_weather_call_deadline(
    deadline: float,
    *,
    count_short_timeouts_for: Collection[str] = (),
    min_counted_remaining: float = 0.0,
) -> Iterator[None]:
    """이 문맥(과 그 안에서 만든 task)의 weather 호출을 `deadline`(loop 시각)까지로 묶는다.

    중첩되면 더 이른 deadline을 쓰고(안쪽 범위가 예산을 넓히지 못한다) 집계 상태(엔드포인트별
    실패 1회·성공 관측)는 바깥 범위와 공유한다.

    `count_short_timeouts_for`: 이 엔드포인트들은 예산이 정상 read의 절반보다 짧아도, attempt가
    `min_counted_remaining` 이상을 받았으면 deadline이 깎은 timeout을 실패로 센다(단건 카드의 `/resolve` —
    `_DEADLINE_MEANINGFUL_READ_FRACTION` 주석). 카드 예산 끝에서 잘린 latest·forecast처럼 짧게 받은 attempt나
    느리지만 살아 있는 엔드포인트는 여전히 소진으로 본다 — trip view와 공유하는 회로를 카드가 열지 않게.
    """
    if isinstance(count_short_timeouts_for, str):
        raise TypeError(
            "count_short_timeouts_for는 엔드포인트 이름의 모음이다(문자열 하나가 아니라)"
        )
    current = _call_scope.get()
    if current is None:
        scope = _CallScope(
            deadline=deadline,
            state=_ScopeState(),
            count_short_timeouts_for=frozenset(count_short_timeouts_for),
            min_counted_remaining=min_counted_remaining,
        )
    else:
        scope = _CallScope(
            deadline=min(current.deadline, deadline),
            state=current.state,
            count_short_timeouts_for=current.count_short_timeouts_for
            | frozenset(count_short_timeouts_for),
            min_counted_remaining=max(current.min_counted_remaining, min_counted_remaining),
        )
    token = _call_scope.set(scope)
    try:
        yield
    finally:
        _call_scope.reset(token)


@contextmanager
def kor_travel_weather_detached_call_deadline(deadline: float) -> Iterator[None]:
    """바깥 범위와 **무관한** 새 deadline 범위를 연다(#621 markers 공유 조회).

    여러 요청이 기다리는 공유 조회는 그것을 처음 시작한 요청의 짧은 view 예산에 묶이면 안 된다 — 그 요청이
    예산을 넘겨 떠나도 조회는 끝까지 가서 캐시를 채워야 한다. 그래서 중첩 규칙(더 이른 deadline·공유 집계)을
    따르지 않고 자기 deadline과 자기 집계 상태를 쓴다. 회로·bulkhead는 client가 그대로 적용한다.
    """
    token = _call_scope.set(_CallScope(deadline=deadline, state=_ScopeState()))
    try:
        yield
    finally:
        _call_scope.reset(token)


def _cap(value: float | None, remaining: float) -> float:
    return remaining if value is None else min(value, remaining)


def _deadline_bound_timeout(
    exc: BaseException, *, base: httpx.Timeout, applied: httpx.Timeout
) -> bool:
    """이 timeout이 deadline이 **깎은** 값에서 났는가(정상 timeout이었다면 False)."""
    if isinstance(exc, TimeoutError):  # attempt 전체 `asyncio.timeout(남은 시간)`
        return True
    pairs: tuple[tuple[type[httpx.TimeoutException], float | None, float | None], ...] = (
        (httpx.ConnectTimeout, applied.connect, base.connect),
        (httpx.ReadTimeout, applied.read, base.read),
        (httpx.WriteTimeout, applied.write, base.write),
        (httpx.PoolTimeout, applied.pool, base.pool),
    )
    for kind, used, normal in pairs:
        if isinstance(exc, kind):
            return used is not None and (normal is None or used < normal)
    return False


class KorTravelWeatherError(Exception):
    """`kor-travel-weather` 호출 일반 오류."""


class KorTravelWeatherContractError(KorTravelWeatherError):
    """성공 HTTP 응답이 합의한 JSON/데이터 계약을 위반함."""


class KorTravelWeatherUnavailable(KorTravelWeatherError):
    """timeout / 연결 실패 / 5xx — 재시도 후에도 실패(503 매핑 대상)."""


class KorTravelWeatherDeadlineExhausted(KorTravelWeatherUnavailable):
    """호출자 deadline(`kor_travel_weather_call_deadline`)이 이미 지나 attempt를 하나도 보내지 않음.

    피호출자 장애의 증거가 아니므로 회로차단 실패로 세지 않는다.
    """


class KorTravelWeatherConnectFailed(KorTravelWeatherUnavailable):
    """마지막 attempt가 connect 단계에서 실패함(연결 거부, 또는 deadline이 깎지 않은 상한의 connect timeout).

    서비스 전체 장애의 증거라 엔드포인트 회로와 함께 host 회로에도 센다(T-379).
    """


class KorTravelWeatherBadRequest(KorTravelWeatherError):
    """4xx — RFC7807 `problem+json` (`Problem` 스키마)."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int,
        code: str | None = None,
        detail: str | None = None,
    ) -> None:
        self.status_code = status_code
        self.code = code
        self.detail = detail
        super().__init__(message)


class KorTravelWeatherNotFound(KorTravelWeatherBadRequest):
    """404 — location이 없거나 비활성(disabled는 404로 숨겨진다, `docs/weather-api.md`)."""


# ── DTO (dataclass — 알려진 field만 복사한다. 더해진 필드는 무시, 필수 필드는 검사) ──


@dataclass(frozen=True)
class MeasurementPointOut:
    provider: str
    station_name: str
    latitude: float
    longitude: float
    distance_km: float
    station_id: str | None = None
    address: str | None = None
    network: str | None = None


@dataclass(frozen=True)
class LocationOut:
    location_id: str
    name: str
    latitude: float
    longitude: float
    enabled: bool
    nx: int | None = None
    ny: int | None = None
    region_code: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class CoordinateRequestOut:
    latitude: float
    longitude: float


@dataclass(frozen=True)
class WeatherValueOut:
    """개별 weather 사실(`WeatherValueOut`). `target_at`=대상 시각, `known_at`=수신 시각."""

    value_id: str
    location_id: str
    provider: str
    dataset_key: str
    weather_domain: str
    forecast_style: str
    metric_key: str
    target_at: datetime
    normalization_version: str
    collected_at: datetime
    source_record_key: str
    timeline_bucket: str | None = None
    metric_name: str | None = None
    source_metric_key: str | None = None
    source_metric_name: str | None = None
    value_number: float | None = None
    value_text: str | None = None
    unit: str | None = None
    severity: str | None = None
    issued_at: datetime | None = None
    valid_at: datetime | None = None
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    observed_at: datetime | None = None
    known_at: datetime | None = None
    # 내부 공통 fact 속성이다. 직접 API wire 필드/수집 SLA를 새로 가정하지 않는다.
    source_stale: bool = False


@dataclass(frozen=True)
class ResolvedWeatherOut:
    requested: CoordinateRequestOut
    location: LocationOut
    distance_km: float
    measurement_point: MeasurementPointOut | None = None
    source_locations: tuple[LocationOut, ...] = ()
    latest: tuple[WeatherValueOut, ...] = ()
    forecast: tuple[WeatherValueOut, ...] = ()
    alerts: tuple[WeatherValueOut, ...] = ()


@dataclass(frozen=True)
class NearbyOut:
    location_id: str
    name: str
    latitude: float
    longitude: float
    enabled: bool
    distance_km: float
    nx: int | None = None
    ny: int | None = None
    region_code: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)
    measurement_point: MeasurementPointOut | None = None
    latest: tuple[WeatherValueOut, ...] = ()
    forecast: tuple[WeatherValueOut, ...] = ()
    alerts: tuple[WeatherValueOut, ...] = ()


@dataclass(frozen=True)
class WeatherMarkerOut:
    location_id: str
    measurement_point: MeasurementPointOut | None = None
    latest: tuple[WeatherValueOut, ...] = ()
    alerts: tuple[WeatherValueOut, ...] = ()


# ── decode(필수 필드 검사 + 알려진 필드만 복사) ─────────────────────────────────

_MEASUREMENT_POINT_REQUIRED = {"provider", "station_name", "latitude", "longitude", "distance_km"}
_MEASUREMENT_POINT_OPTIONAL = {"station_id", "address", "network"}
_MEASUREMENT_POINT_FIELDS = _MEASUREMENT_POINT_REQUIRED | _MEASUREMENT_POINT_OPTIONAL

_LOCATION_REQUIRED = {"location_id", "name", "latitude", "longitude", "enabled"}
_LOCATION_OPTIONAL = {"sido_name", "sigungu_name", "nx", "ny", "region_code", "metadata"}
_LOCATION_FIELDS = _LOCATION_REQUIRED | _LOCATION_OPTIONAL

_WEATHER_VALUE_REQUIRED = {
    "value_id",
    "location_id",
    "provider",
    "dataset_key",
    "weather_domain",
    "forecast_style",
    "metric_key",
    "target_at",
    "normalization_version",
    "collected_at",
    "source_record_key",
}
_WEATHER_VALUE_OPTIONAL = {
    "timeline_bucket",
    "metric_name",
    "source_metric_key",
    "source_metric_name",
    "value_number",
    "value_text",
    "unit",
    "severity",
    "issued_at",
    "valid_at",
    "valid_from",
    "valid_until",
    "observed_at",
    "known_at",
}
_WEATHER_VALUE_FIELDS = _WEATHER_VALUE_REQUIRED | _WEATHER_VALUE_OPTIONAL
_WEATHER_VALUE_DATETIMES = {
    "target_at",
    "collected_at",
    "issued_at",
    "valid_at",
    "valid_from",
    "valid_until",
    "observed_at",
    "known_at",
}


def _require_mapping(raw: object, *, what: str) -> Mapping[str, Any]:
    if not isinstance(raw, Mapping):
        raise KorTravelWeatherContractError(f"kor-travel-weather {what}이(가) object가 아닙니다.")
    return raw


_WARNED_ADDITIVE: set[tuple[str, frozenset[str]]] = set()


def _check_fields(
    raw: Mapping[str, Any], *, required: set[str], allowed: set[str], what: str
) -> None:
    missing = required - raw.keys()
    if missing:
        raise KorTravelWeatherContractError(
            f"kor-travel-weather {what}에 필수 필드가 없습니다: {sorted(missing)}"
        )
    # 내부 소비자는 정확한 셰입을 핀하지 않는다(런타임 검증) — 더해진 필드는 무시한다.
    # 2026-11-02 prod e2e: weather가 resolve 응답에 `alert_scope_unverified`를 더하자 이 검사가
    # 모든 trip POI 날씨를 `unavailable`로 만들었다. 필수 필드 검사는 그대로 둔다(이 decoder의
    # 타입 검사는 일부 필드에만 있다 — datetime·배열·object 셰입). 같은 (위치, 키 집합)은 프로세스당
    # 한 번 warning으로 남긴다 — 더해진 키가 실은 선택 필드의 **개명**이면 값이 조용히 비므로.
    extra = frozenset(raw.keys() - allowed)
    if extra:
        key = (what, extra)
        if key in _WARNED_ADDITIVE:
            logger.debug("kor_travel_weather.%s additive fields ignored: %s", what, sorted(extra))
        else:
            _WARNED_ADDITIVE.add(key)
            logger.warning("kor_travel_weather.%s additive fields ignored: %s", what, sorted(extra))


def _decode_datetime(raw: object, *, field_name: str, what: str) -> datetime:
    if not isinstance(raw, str):
        raise KorTravelWeatherContractError(
            f"kor-travel-weather {what}.{field_name}가 문자열이 아닙니다."
        )
    try:
        return parse_iso_datetime(raw.replace("Z", "+00:00"))
    except ValueError as exc:
        raise KorTravelWeatherContractError(
            f"kor-travel-weather {what}.{field_name}가 ISO 8601 datetime이 아닙니다."
        ) from exc


def _decode_optional_datetime(raw: object, *, field_name: str, what: str) -> datetime | None:
    if raw is None:
        return None
    return _decode_datetime(raw, field_name=field_name, what=what)


def _decode_measurement_point(raw: object) -> MeasurementPointOut:
    obj = _require_mapping(raw, what="measurement_point")
    _check_fields(
        obj,
        required=_MEASUREMENT_POINT_REQUIRED,
        allowed=_MEASUREMENT_POINT_FIELDS,
        what="measurement_point",
    )
    return MeasurementPointOut(
        provider=obj["provider"],
        station_name=obj["station_name"],
        latitude=obj["latitude"],
        longitude=obj["longitude"],
        distance_km=obj["distance_km"],
        station_id=obj.get("station_id"),
        address=obj.get("address"),
        network=obj.get("network"),
    )


def _decode_optional_measurement_point(raw: object) -> MeasurementPointOut | None:
    return None if raw is None else _decode_measurement_point(raw)


def _decode_location(raw: object) -> LocationOut:
    obj = _require_mapping(raw, what="location")
    _check_fields(obj, required=_LOCATION_REQUIRED, allowed=_LOCATION_FIELDS, what="location")
    metadata = obj.get("metadata", {})
    if not isinstance(metadata, Mapping):
        raise KorTravelWeatherContractError(
            "kor-travel-weather location.metadata가 object가 아닙니다."
        )
    return LocationOut(
        location_id=obj["location_id"],
        name=obj["name"],
        latitude=obj["latitude"],
        longitude=obj["longitude"],
        enabled=obj["enabled"],
        nx=obj.get("nx"),
        ny=obj.get("ny"),
        region_code=obj.get("region_code"),
        metadata=dict(metadata),
    )


def _decode_coordinate_request(raw: object) -> CoordinateRequestOut:
    obj = _require_mapping(raw, what="requested")
    _check_fields(
        obj,
        required={"latitude", "longitude"},
        allowed={"latitude", "longitude"},
        what="requested",
    )
    return CoordinateRequestOut(latitude=obj["latitude"], longitude=obj["longitude"])


def _decode_weather_value(raw: object) -> WeatherValueOut:
    obj = _require_mapping(raw, what="weather_value")
    _check_fields(
        obj,
        required=_WEATHER_VALUE_REQUIRED,
        allowed=_WEATHER_VALUE_FIELDS,
        what="weather_value",
    )
    kwargs: dict[str, Any] = {
        k: obj[k] for k in _WEATHER_VALUE_REQUIRED if k not in _WEATHER_VALUE_DATETIMES
    }
    for name in _WEATHER_VALUE_DATETIMES:
        if name in _WEATHER_VALUE_REQUIRED:
            kwargs[name] = _decode_datetime(obj[name], field_name=name, what="weather_value")
        else:
            kwargs[name] = _decode_optional_datetime(
                obj.get(name), field_name=name, what="weather_value"
            )
    for name in _WEATHER_VALUE_OPTIONAL - _WEATHER_VALUE_DATETIMES:
        kwargs[name] = obj.get(name)
    return WeatherValueOut(**kwargs)


def _decode_weather_value_list(raw: object, *, what: str) -> tuple[WeatherValueOut, ...]:
    if not isinstance(raw, list):
        raise KorTravelWeatherContractError(f"kor-travel-weather {what}가 배열이 아닙니다.")
    return tuple(_decode_weather_value(item) for item in raw)


def _decode_resolved_weather(raw: object) -> ResolvedWeatherOut:
    obj = _require_mapping(raw, what="resolve 응답")
    required = {"requested", "location", "distance_km"}
    # 범위 미확인 표시는 알려진 선택 필드다. 기존 공개 투영에는 노출하지 않는다.
    optional = {
        "alert_scope_unverified",
        "measurement_point",
        "source_locations",
        "latest",
        "forecast",
        "alerts",
    }
    _check_fields(obj, required=required, allowed=required | optional, what="resolve 응답")
    source_locations = obj.get("source_locations", [])
    if not isinstance(source_locations, list):
        raise KorTravelWeatherContractError(
            "kor-travel-weather resolve.source_locations가 배열이 아닙니다."
        )
    return ResolvedWeatherOut(
        requested=_decode_coordinate_request(obj["requested"]),
        location=_decode_location(obj["location"]),
        distance_km=obj["distance_km"],
        measurement_point=_decode_optional_measurement_point(obj.get("measurement_point")),
        source_locations=tuple(_decode_location(item) for item in source_locations),
        latest=_decode_weather_value_list(obj.get("latest", []), what="resolve.latest"),
        forecast=_decode_weather_value_list(obj.get("forecast", []), what="resolve.forecast"),
        alerts=_decode_weather_value_list(obj.get("alerts", []), what="resolve.alerts"),
    )


def _decode_marker(raw: object) -> WeatherMarkerOut:
    obj = _require_mapping(raw, what="marker")
    required = {"location_id"}
    optional = {"alert_scope_unverified", "measurement_point", "latest", "alerts"}
    _check_fields(obj, required=required, allowed=required | optional, what="marker")
    return WeatherMarkerOut(
        location_id=obj["location_id"],
        measurement_point=_decode_optional_measurement_point(obj.get("measurement_point")),
        latest=_decode_weather_value_list(obj.get("latest", []), what="marker.latest"),
        alerts=_decode_weather_value_list(obj.get("alerts", []), what="marker.alerts"),
    )


def _decode_marker_list(raw: object) -> tuple[WeatherMarkerOut, ...]:
    if not isinstance(raw, list):
        raise KorTravelWeatherContractError("kor-travel-weather markers 응답이 배열이 아닙니다.")
    return tuple(_decode_marker(item) for item in raw)


_NEARBY_REQUIRED = {"location_id", "name", "latitude", "longitude", "enabled", "distance_km"}
_NEARBY_OPTIONAL = {
    "sido_name",
    "sigungu_name",
    "alert_scope_unverified",
    "nx",
    "ny",
    "region_code",
    "metadata",
    "measurement_point",
    "latest",
    "forecast",
    "alerts",
}
_NEARBY_FIELDS = _NEARBY_REQUIRED | _NEARBY_OPTIONAL


def _decode_nearby(raw: object) -> NearbyOut:
    obj = _require_mapping(raw, what="nearby")
    _check_fields(obj, required=_NEARBY_REQUIRED, allowed=_NEARBY_FIELDS, what="nearby")
    metadata = obj.get("metadata", {})
    if not isinstance(metadata, Mapping):
        raise KorTravelWeatherContractError(
            "kor-travel-weather nearby.metadata가 object가 아닙니다."
        )
    return NearbyOut(
        location_id=obj["location_id"],
        name=obj["name"],
        latitude=obj["latitude"],
        longitude=obj["longitude"],
        enabled=obj["enabled"],
        distance_km=obj["distance_km"],
        nx=obj.get("nx"),
        ny=obj.get("ny"),
        region_code=obj.get("region_code"),
        metadata=dict(metadata),
        measurement_point=_decode_optional_measurement_point(obj.get("measurement_point")),
        latest=_decode_weather_value_list(obj.get("latest", []), what="nearby.latest"),
        forecast=_decode_weather_value_list(obj.get("forecast", []), what="nearby.forecast"),
        alerts=_decode_weather_value_list(obj.get("alerts", []), what="nearby.alerts"),
    )


def _decode_nearby_list(raw: object) -> tuple[NearbyOut, ...]:
    if not isinstance(raw, list):
        raise KorTravelWeatherContractError("kor-travel-weather nearby 응답이 배열이 아닙니다.")
    return tuple(_decode_nearby(item) for item in raw)


class _CircuitBreaker:
    """연속 실패 회로차단 — closed → open(`_CIRCUIT_OPEN_SECONDS`) → half-open(시험 1회). **엔드포인트마다 하나**.

    `found`를 지어내지 않는다: 열린 동안 호출자는 평소와 같은 `KorTravelWeatherUnavailable`을
    받을 뿐이고 그것을 `unavailable`/빈 카드로 투영하는 것은 서비스 계층이다. 회로는 client
    인스턴스 안에 엔드포인트(호출부가 넘기는 리터럴 이름)마다 하나라 같은 엔드포인트를 부르는 trip view·단건
    카드·resolver·Admin·지도 마커가 공유하고, forecast가 열려도 markers는 닫힌 채다(T-378). client는
    lifespan마다 하나이므로 **회로는 worker 프로세스마다 따로**다(uvicorn worker N개면 회로 N개 —
    공유 저장소 없음). 같은 클래스로 connect 단계 실패만 세는 host 회로 하나를 더 둔다(T-379).
    """

    def __init__(
        self, *, failure_threshold: int, open_seconds: float, clock: Callable[[], float]
    ) -> None:
        self._failure_threshold = max(1, failure_threshold)
        self._open_seconds = open_seconds
        self._clock = clock
        self._consecutive_failures = 0
        self._opened_at: float | None = None
        self._trial_in_flight = False
        self._generation = 0

    def acquire(self) -> tuple[bool, int]:
        """호출 허가. 거부면 `KorTravelWeatherUnavailable`. 반환값은 (half-open 시험 호출 여부, 출발 세대)다."""
        if self._opened_at is None:
            return False, self._generation
        if self._clock() - self._opened_at < self._open_seconds or self._trial_in_flight:
            raise KorTravelWeatherUnavailable("kor-travel-weather 회로 열림 — 호출하지 않음")
        self._trial_in_flight = True
        return True, self._generation

    def is_open(self) -> bool:
        """열린 채 open 시간이 아직 남았는가(읽기 전용 — half-open 시험 자리를 잡지 않는다)."""
        return self._opened_at is not None and self._clock() - self._opened_at < self._open_seconds

    def record_success(self, *, trial: bool, generation: int) -> None:
        # 열린 뒤 도착한 옛 호출은 현재 시험 결과를 대신할 수 없다.
        if generation != self._generation:
            return
        if self._opened_at is not None:
            self._generation += 1
        self._consecutive_failures = 0
        self._opened_at = None
        self._trial_in_flight = False

    def record_failure(self, *, endpoint: str, trial: bool, generation: int) -> None:
        if generation != self._generation:
            return
        self._consecutive_failures += 1
        if trial or self._consecutive_failures >= self._failure_threshold:
            if self._opened_at is None or trial:
                logger.warning(
                    "kor_travel_weather.circuit_open",
                    extra={
                        "endpoint": endpoint,
                        "consecutive_failures": self._consecutive_failures,
                    },
                )
            self._opened_at = self._clock()
            self._generation += 1
        if trial:
            # 시험 호출 자신의 실패만 시험 자리를 돌려준다. 회로가 열리기 전에 출발한 옛 호출의
            # 늦은 실패가 진행 중인 시험 자리를 비우면 half-open 시험이 동시에 둘이 된다.
            self._trial_in_flight = False

    def release(self, *, trial: bool) -> None:
        """결과 없이 끝난 호출(취소 등) — 상태는 그대로 두고 시험 호출 자리만 돌려준다."""
        if trial:
            self._trial_in_flight = False


def _require_aware_datetime(value: datetime, *, field_name: str) -> None:
    """transport로 나가는 시각은 offset이 있어야 한다(`kor_travel_map.py`와 동일 정책).

    naive → aware 보정은 시간대 의미를 아는 HTTP 경계(라우터)가 한다. transport는 의미를
    추측하지 않는다.
    """
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError(f"{field_name}에는 UTC offset이 필요합니다.")


class KorTravelWeatherClient:
    """`kor-travel-weather` 공개 REST 전송 전용 client (httpx.AsyncClient 1개, 서비스 읽기 전용)."""

    def __init__(
        self,
        http: httpx.AsyncClient,
        *,
        max_attempts: int = 3,
        backoff_base_seconds: float = 0.2,
        clock: Callable[[], float] = time.monotonic,
        max_concurrent_requests: int = 16,
    ) -> None:
        self._http = http
        self._max_attempts = max(1, max_attempts)
        self._backoff_base_seconds = backoff_base_seconds
        self._clock = clock
        if max_concurrent_requests < 1:
            raise ValueError("max_concurrent_requests는 양수여야 합니다.")
        self._slots = asyncio.Semaphore(max_concurrent_requests)
        self._circuits: dict[str, _CircuitBreaker] = {}
        self._host_circuit = _CircuitBreaker(
            failure_threshold=_CIRCUIT_FAILURE_THRESHOLD,
            open_seconds=_CIRCUIT_OPEN_SECONDS,
            clock=clock,
        )

    async def aclose(self) -> None:
        await self._http.aclose()

    # ── 내부 ────────────────────────────────────────────────────────────────

    def _circuit_for(self, endpoint: str) -> _CircuitBreaker:
        circuit = self._circuits.get(endpoint)
        if circuit is None:
            circuit = _CircuitBreaker(
                failure_threshold=_CIRCUIT_FAILURE_THRESHOLD,
                open_seconds=_CIRCUIT_OPEN_SECONDS,
                clock=self._clock,
            )
            self._circuits[endpoint] = circuit
        return circuit

    async def _send(
        self,
        method: str,
        path: str,
        *,
        endpoint: str,
        params: Mapping[str, Any] | None = None,
        read_timeout_seconds: float | None = None,
    ) -> httpx.Response:
        if self._slots.locked():
            BULKHEAD_REJECTIONS.labels(provider="kor_travel_weather", scope="all").inc()
            raise KorTravelWeatherUnavailable("kor-travel-weather 동시 호출 상한 — 호출하지 않음")
        # 포화는 원격 실패가 아니다. 회로 시험 자리도 잡기 전에 즉시 거부한다.
        async with self._slots:
            return await self._send_with_circuits(
                method,
                path,
                endpoint=endpoint,
                params=params,
                read_timeout_seconds=read_timeout_seconds,
            )

    async def _send_with_circuits(
        self,
        method: str,
        path: str,
        *,
        endpoint: str,
        params: Mapping[str, Any] | None = None,
        read_timeout_seconds: float | None = None,
    ) -> httpx.Response:
        """논리 호출 1회 — 회로차단을 거쳐 `_send_with_retries`를 부른다.

        host 회로를 먼저, 그다음 그 엔드포인트의 회로를 본다 — 어느 쪽이든 열려 있으면 transport를 부르지
        않고 즉시 `KorTravelWeatherUnavailable`이다. 재시도 끝의 `Unavailable`만 엔드포인트 실패로 세고
        (4xx·계약 오류는 피호출자가 살아 있다는 뜻), 그중 connect 단계 실패(`KorTravelWeatherConnectFailed`)만
        host 실패로도 센다(T-379).
        """
        host = self._host_circuit
        host_trial, host_generation = host.acquire()
        # 짧은 예산에서 센 엔드포인트(단건 카드의 `/resolve`)는 **별도 회로**를 쓴다 — trip view와 공유하는
        # 회로를, 카드 예산으로는 '느리지만 살아 있음'과 '응답 없음'을 가를 수 없는 실패로 열지 않게.
        call_scope = _call_scope.get()
        short_budget = call_scope is not None and endpoint in call_scope.count_short_timeouts_for
        circuit_name = f"{endpoint}{_SHORT_BUDGET_CIRCUIT_SUFFIX}" if short_budget else endpoint
        shared = self._circuits.get(endpoint)
        if short_budget and shared is not None and shared.is_open():
            # 긴 예산(trip view)이 이미 연 공유 회로를 존중한다 — 시험 자리는 잡지 않는다(카드 예산으로는
            # 그 회로의 판정을 내릴 수 없다).
            host.release(trial=host_trial)
            raise KorTravelWeatherUnavailable("kor-travel-weather 회로 열림 — 호출하지 않음")
        circuit = self._circuit_for(circuit_name)
        try:
            trial, generation = circuit.acquire()
        except BaseException:
            host.release(trial=host_trial)
            raise
        try:
            resp = await self._send_with_retries(
                method,
                path,
                params=params,
                endpoint=endpoint,
                read_timeout_seconds=read_timeout_seconds,
            )
        except KorTravelWeatherDeadlineExhausted:
            circuit.release(trial=trial)
            host.release(trial=host_trial)
            raise
        except KorTravelWeatherUnavailable as exc:
            scope = _call_scope.get()
            if scope is not None and endpoint in scope.state.counted_endpoints and not trial:
                # 한 deadline 범위(= trip view 1회)는 엔드포인트마다 회로 실패를 한 번만 센다.
                circuit.release(trial=trial)
            else:
                if scope is not None:
                    scope.state.counted_endpoints.add(endpoint)
                circuit.record_failure(endpoint=circuit_name, trial=trial, generation=generation)
            if not isinstance(exc, KorTravelWeatherConnectFailed) and host_trial:
                # host 시험 호출이 연결은 됐다(read timeout·5xx) — host 회로를 닫는다. 슬롯만 돌려주면
                # 연결은 되지만 오류를 내는 동안 host가 half-open에 머물러 호출이 하나씩 줄 선다.
                host.record_success(trial=host_trial, generation=host_generation)
            elif not isinstance(exc, KorTravelWeatherConnectFailed) or (
                scope is not None and scope.state.host_counted and not host_trial
            ):
                # 연결은 됐거나(read timeout·5xx — 엔드포인트 회로 몫) 이 범위에서 이미 host 실패를 셌다.
                host.release(trial=host_trial)
            else:
                if scope is not None:
                    scope.state.host_counted = True
                host.record_failure(
                    endpoint=_HOST_CIRCUIT_NAME, trial=host_trial, generation=host_generation
                )
            raise
        except BaseException:
            circuit.release(trial=trial)
            host.release(trial=host_trial)
            raise
        scope = _call_scope.get()
        if scope is not None:
            scope.state.succeeded_endpoints.add(endpoint)
        circuit.record_success(trial=trial, generation=generation)
        host.record_success(trial=host_trial, generation=host_generation)
        return resp

    async def _send_with_retries(
        self,
        method: str,
        path: str,
        *,
        endpoint: str,
        params: Mapping[str, Any] | None = None,
        read_timeout_seconds: float | None = None,
    ) -> httpx.Response:
        """transient 실패 중 **연결 실패(연결 거부·connect timeout)·빠른 5xx·그 밖의 전송 오류**만 지수 백오프로
        재시도한다. read 예산 절반 이상 걸린 5xx와 연결 뒤 timeout(read·write·pool·attempt 전체)은
        재시도하지 않는다.

        호출자 deadline(`kor_travel_weather_call_deadline`)이 있으면: attempt마다 timeout을 남은
        시간으로 깎고 attempt 전체를 `asyncio.timeout`으로 묶는다; backoff가 남은 시간 이상이면 자지
        않고 멈춘다; deadline이 깎은 timeout은 예산이 정상 read의 `_DEADLINE_MEANINGFUL_READ_FRACTION`
        미만이거나 같은 범위에서 **같은 엔드포인트의** 성공을 이미 봤으면
        `KorTravelWeatherDeadlineExhausted`(회로 미집계)다(다른 엔드포인트의 성공은 이 엔드포인트가 살아
        있다는 증거가 아니다 — T-378).
        """
        last: KorTravelWeatherUnavailable | None = None
        cleaned = {k: v for k, v in (params or {}).items() if v is not None}
        scope = _call_scope.get()
        base = self._http.timeout
        if read_timeout_seconds is not None:
            base = httpx.Timeout(
                connect=base.connect, read=read_timeout_seconds, write=base.write, pool=base.pool
            )
        floor = 0.0 if base.read is None else base.read * _DEADLINE_MEANINGFUL_READ_FRACTION
        retry_reads = [value for value in (self._http.timeout.read, base.read) if value is not None]
        slow_retry_floor = (
            min(retry_reads) * _DEADLINE_MEANINGFUL_READ_FRACTION if retry_reads else None
        )
        loop = asyncio.get_running_loop()

        def exhausted() -> KorTravelWeatherDeadlineExhausted:
            return KorTravelWeatherDeadlineExhausted(f"kor-travel-weather 호출자 예산 소진({path})")

        for attempt in range(self._max_attempts):
            resp: httpx.Response | None = None
            remaining: float | None = None
            applied: httpx.Timeout | None = None
            request_kwargs: dict[str, Any] = {}
            if read_timeout_seconds is not None:
                request_kwargs["timeout"] = base
            # 연결은 됐는데 응답이 늦어 난 timeout(read·write·pool·attempt 전체)은 재시도하지 않는다 —
            # 2026-11-02 점검: 단건 카드가 read 10 s x 3회 + backoff ≈ 31 s를 붙잡았다. 다시 보내도 같은
            # 피호출자가 같은 만큼 느리다. 연결 실패·빠른 5xx만 계속 재시도한다.
            retry_allowed = True
            if scope is not None:
                remaining = scope.deadline - loop.time()
                if remaining <= 0:
                    if last is None:
                        raise exhausted()
                    break
                applied = httpx.Timeout(
                    connect=_cap(base.connect, remaining),
                    read=_cap(base.read, remaining),
                    write=_cap(base.write, remaining),
                    pool=_cap(base.pool, max(remaining - _POOL_TIMEOUT_GRACE_SECONDS, 0.001)),
                )
                request_kwargs["timeout"] = applied
            request = self._http.build_request(method, path, params=cleaned, **request_kwargs)
            previous_trace = request.extensions.get("trace")
            sent_started_at: float | None = None

            async def trace(
                name: str, info: dict[str, Any], *, prior_trace: Any = previous_trace
            ) -> None:
                nonlocal sent_started_at
                # httpcore는 풀 자리를 받은 뒤 새 연결을 만들거나 재사용 연결에 headers를 보낸다.
                # HTTP/1.1 keep-alive·HTTP/2와 기존 request trace callback을 모두 보존한다.
                if sent_started_at is None and name.endswith(
                    (
                        "connect_tcp.started",
                        "connect_unix_socket.started",
                        "send_request_headers.started",
                    )
                ):
                    sent_started_at = loop.time()
                if prior_trace is not None:
                    await prior_trace(name, info)

            request.extensions["trace"] = trace
            attempt_started = loop.time()
            try:
                async with asyncio.timeout(remaining):  # None이면 상한 없음
                    resp = await self._http.send(request)
            except (httpx.TimeoutException, TimeoutError) as exc:
                # 전송 직전에 남은 예산만 원격 서비스에 주어진 시간이다. trace가 없는 transport
                # (기존 MockTransport 포함)는 종전의 attempt 예산 판정을 유지한다.
                remote_remaining = remaining
                if scope is not None and sent_started_at is not None:
                    remote_remaining = max(scope.deadline - sent_started_at, 0.0)
                if isinstance(exc, httpx.PoolTimeout):
                    # PinVi 쪽 httpx 연결 풀이 붐볐다 — 연결을 시도조차 못 했으니 피호출자 장애의 증거가
                    # 아니다(회로 미집계). 앞선 attempt의 진짜 실패가 있으면 그것을 남긴다.
                    logger.warning("kor_travel_weather.pool_timeout", extra={"path": path})
                    last = (
                        last
                        if last is not None
                        else KorTravelWeatherDeadlineExhausted(
                            f"kor-travel-weather 연결 풀 대기 초과({path})"
                        )
                    )
                elif (
                    scope is not None
                    and remote_remaining is not None
                    and applied is not None
                    and (
                        (
                            remote_remaining < floor
                            and not (
                                endpoint in scope.count_short_timeouts_for
                                and remote_remaining >= scope.min_counted_remaining
                            )
                        )
                        or endpoint in scope.state.succeeded_endpoints
                    )
                    and _deadline_bound_timeout(exc, base=base, applied=applied)
                ):
                    # deadline이 끊었지만 장애 증거가 아니다(짧은 예산이거나 같은 범위에서 피호출자가
                    # 이미 응답했다). 앞선 attempt의 진짜 실패가 있으면 그것을 남긴다.
                    last = last if last is not None else exhausted()
                elif isinstance(exc, httpx.ConnectTimeout) and (
                    applied is None or not _deadline_bound_timeout(exc, base=base, applied=applied)
                ):
                    # 정상 connect 상한까지 기다려도 연결이 안 됐다 — host 회로 증거(T-379).
                    last = KorTravelWeatherConnectFailed(
                        f"kor-travel-weather 연결 실패({path}): {exc!r}"
                    )
                elif isinstance(last, KorTravelWeatherConnectFailed) and (
                    applied is not None and _deadline_bound_timeout(exc, base=base, applied=applied)
                ):
                    # 앞 attempt의 연결 실패가 증거다 — deadline에 잘린 마지막 attempt가 덮어쓰지 않는다.
                    pass
                else:
                    last = KorTravelWeatherUnavailable(
                        f"kor-travel-weather 요청 실패({path}): {exc!r}"
                    )
                retry_allowed = isinstance(exc, httpx.ConnectTimeout)
            except httpx.ConnectError as exc:
                last = KorTravelWeatherConnectFailed(
                    f"kor-travel-weather 연결 실패({path}): {exc!r}"
                )
            except httpx.TransportError as exc:
                last = KorTravelWeatherUnavailable(f"kor-travel-weather 요청 실패({path}): {exc!r}")
            if resp is not None:
                if resp.status_code >= status.HTTP_500_INTERNAL_SERVER_ERROR:
                    # long read는 성공 기회를 늘릴 뿐 무거운 실패의 재시도를 늘리지 않는다.
                    # native·호출별 read 중 짧은 값의 절반을 쓰며 풀 대기 시간은 제외한다.
                    remote_started = attempt_started if sent_started_at is None else sent_started_at
                    if (
                        slow_retry_floor is not None
                        and loop.time() - remote_started >= slow_retry_floor
                    ):
                        retry_allowed = False
                    last = KorTravelWeatherUnavailable(
                        f"kor-travel-weather {resp.status_code} ({path})"
                    )
                else:
                    return resp
            if not retry_allowed:
                break
            if attempt + 1 < self._max_attempts:
                delay = exponential_delay(self._backoff_base_seconds, attempt)
                if scope is not None and scope.deadline - loop.time() <= delay:
                    # backoff가 deadline을 넘는다 — 자다가 바깥 취소(미집계)를 맞지 않도록
                    # 여기서 멈추고 마지막 실패를 그대로 올린다.
                    break
                await asyncio.sleep(delay)
        if isinstance(last, KorTravelWeatherDeadlineExhausted):
            raise last
        logger.warning("kor_travel_weather.unavailable", extra={"path": path})
        raise last or KorTravelWeatherUnavailable(f"kor-travel-weather 요청 실패({path})")

    @staticmethod
    def _problem_fields(resp: httpx.Response) -> tuple[str | None, str | None]:
        """RFC7807 `Problem`에서 `(code, detail)`을 읽는다. 파싱 실패 시 둘 다 `None`."""
        try:
            payload = resp.json()
        except ValueError:
            return None, None
        if not isinstance(payload, Mapping):
            return None, None
        code = payload.get("code")
        detail = payload.get("detail")
        return (
            code if isinstance(code, str) else None,
            detail if isinstance(detail, str) else None,
        )

    def _unwrap_data(self, resp: httpx.Response, *, path: str) -> Any:
        """성공 응답에서 `data`를 추출. 오류 status는 도메인 예외로 변환.

        envelope = `{data, meta}`. 오류는 RFC7807 `application/problem+json`(`Problem`).
        """
        sc = resp.status_code
        if sc == status.HTTP_404_NOT_FOUND:
            code, detail = self._problem_fields(resp)
            raise KorTravelWeatherNotFound(
                f"kor-travel-weather {sc} ({path})", status_code=sc, code=code, detail=detail
            )
        if sc >= status.HTTP_400_BAD_REQUEST:
            code, detail = self._problem_fields(resp)
            raise KorTravelWeatherBadRequest(
                f"kor-travel-weather {sc} ({path})", status_code=sc, code=code, detail=detail
            )
        try:
            payload = resp.json()
        except ValueError as exc:
            raise KorTravelWeatherContractError(
                f"kor-travel-weather JSON 응답을 해석할 수 없습니다({path})"
            ) from exc
        if not isinstance(payload, Mapping) or "data" not in payload:
            raise KorTravelWeatherContractError(f"예상치 못한 응답 셰입({path})")
        return payload["data"]

    # ── 공개 표면 (설계 문서 §2.1) ────────────────────────────────────────────

    async def alert_events(self, *, bjd_code: str, since: datetime) -> RegionalAlertEvents:
        """공식 발표 관측만 조회한다. 지역/원천 의미 재해석은 하지 않는다."""
        if not re.fullmatch(r"(?:[0-9]{2}|[0-9]{5}|[0-9]{10})", bjd_code):
            raise ValueError("확인할 BJD 코드 형식이 올바르지 않습니다.")
        if since.tzinfo is None or since.utcoffset() is None:
            raise ValueError("since에는 UTC offset이 필요합니다.")
        # 서버가 초 단위로 돌려줘도 범위 검사가 어긋나지 않게 초 단위 UTC로 보낸다.
        since = since.astimezone(UTC).replace(microsecond=0)
        path = "/v1/weather/alert-events"
        resp = await self._send(
            "GET",
            path,
            endpoint="alert_events",
            params={"bjd_code": bjd_code, "since": since.isoformat()},
        )
        try:
            result = RegionalAlertEvents.model_validate(self._unwrap_data(resp, path=path))
        except ValidationError:
            raise KorTravelWeatherContractError(
                "특보 발표 응답 계약이 올바르지 않습니다."
            ) from None
        if (
            result.bjd_code != bjd_code
            or result.absence_is_clear is not False
            or result.queried_since.astimezone(UTC).replace(microsecond=0) != since
        ):
            raise KorTravelWeatherContractError("특보 발표 응답 범위가 일치하지 않습니다.")
        return result

    async def wildfire_risk(
        self, *, sigungu_code: str, read_timeout_seconds: float | None = None
    ) -> WildfireRisk:
        """시군구의 산불위험예보. 이 조회가 없는 옛 weather는 `KorTravelWeatherNotFound`다."""
        if not re.fullmatch(r"[0-9]{5}", sigungu_code):
            raise ValueError("시군구 코드는 다섯 자리여야 합니다.")
        path = "/v1/weather/wildfire-risk"
        resp = await self._send(
            "GET",
            path,
            endpoint="wildfire_risk",
            params={"bjd_code": sigungu_code},
            read_timeout_seconds=read_timeout_seconds,
        )
        try:
            return WildfireRisk.model_validate(self._unwrap_data(resp, path=path))
        except ValidationError:
            raise KorTravelWeatherContractError(
                "산불위험예보 응답 계약이 올바르지 않습니다."
            ) from None

    async def resolve(
        self,
        *,
        lat: float,
        lon: float,
        radius_km: float | None = None,
        read_timeout_seconds: float | None = None,
    ) -> ResolvedWeatherOut:
        """좌표 → 최근접 anchor + 전체 source bundle. **1회용 discovery** — 3.1 MB급 응답.

        배경 해석은 read_timeout_seconds로 read만 늘린다. connect/write/pool은 client 기본값이다.
        조회 경로에서 반복 호출하지 않는다. 결과(`location.location_id` +
        `source_locations`)를 호출자가 캐시한다(설계 §3.2/§3.3).
        """
        if read_timeout_seconds is not None and (
            not math.isfinite(read_timeout_seconds) or read_timeout_seconds <= 0
        ):
            raise ValueError("read_timeout_seconds는 유한한 양수여야 합니다.")
        if not _LAT_MIN <= lat <= _LAT_MAX:
            raise ValueError(f"lat는 {_LAT_MIN}..{_LAT_MAX} 범위여야 합니다: {lat}")
        if not _LON_MIN <= lon <= _LON_MAX:
            raise ValueError(f"lon은 {_LON_MIN}..{_LON_MAX} 범위여야 합니다: {lon}")
        if radius_km is not None and not 0 < radius_km <= _RADIUS_KM_MAX:
            raise ValueError(f"radius_km은 0 초과 {_RADIUS_KM_MAX} 이하여야 합니다: {radius_km}")
        resp = await self._send(
            "GET",
            "/v1/weather/resolve",
            endpoint="resolve",
            params={"lat": lat, "lon": lon, "radius_km": radius_km},
            read_timeout_seconds=read_timeout_seconds,
        )
        return _decode_resolved_weather(self._unwrap_data(resp, path="/v1/weather/resolve"))

    async def markers(self, location_ids: Sequence[str]) -> tuple[WeatherMarkerOut, ...]:
        """다지점 현재값 + 특보(예보 없음). 지도 marker 배치 갱신용, ~2 KB/지점."""
        ids = list(location_ids)
        if not ids:
            raise ValueError("location_ids는 최소 1개 이상이어야 합니다.")
        if len(ids) > _MARKERS_MAX_LOCATION_IDS:
            raise ValueError(
                f"location_ids는 최대 {_MARKERS_MAX_LOCATION_IDS}개까지입니다: {len(ids)}개"
            )
        resp = await self._send(
            "GET", "/v1/weather/markers", endpoint="markers", params={"location_id": ids}
        )
        return _decode_marker_list(self._unwrap_data(resp, path="/v1/weather/markers"))

    async def nearby(
        self, *, lat: float, lon: float, radius_km: float = 25.0, limit: int = 20
    ) -> tuple[NearbyOut, ...]:
        """좌표 반경 내 location 목록 + 현재값(latest)/예보/특보. T-368 지도 weather marker 전용.

        `/resolve`(1회용 discovery, 3.1 MB급 응답)와 달리 `limit`으로 bounded돼 viewport
        반복 호출에 쓸 수 있다.
        """
        if not _LAT_MIN <= lat <= _LAT_MAX:
            raise ValueError(f"lat는 {_LAT_MIN}..{_LAT_MAX} 범위여야 합니다: {lat}")
        if not _LON_MIN <= lon <= _LON_MAX:
            raise ValueError(f"lon은 {_LON_MIN}..{_LON_MAX} 범위여야 합니다: {lon}")
        if not 0 < radius_km <= _RADIUS_KM_MAX:
            raise ValueError(f"radius_km은 0 초과 {_RADIUS_KM_MAX} 이하여야 합니다: {radius_km}")
        if not 1 <= limit <= _NEARBY_LIMIT_MAX:
            raise ValueError(f"limit은 1..{_NEARBY_LIMIT_MAX} 범위여야 합니다: {limit}")
        resp = await self._send(
            "GET",
            "/v1/weather/nearby",
            endpoint="nearby",
            params={"lat": lat, "lon": lon, "radius_km": radius_km, "limit": limit},
        )
        return _decode_nearby_list(self._unwrap_data(resp, path="/v1/weather/nearby"))

    async def latest(
        self, location_id: str, *, limit: int | None = None
    ) -> tuple[WeatherValueOut, ...]:
        """단일 지점 현재값. 존재하지 않거나 비활성인 location_id는 404."""
        if not location_id:
            raise ValueError("location_id가 비어 있습니다.")
        if limit is not None and not 1 <= limit <= _LATEST_MAX_LIMIT:
            raise ValueError(f"limit은 1..{_LATEST_MAX_LIMIT} 범위여야 합니다: {limit}")
        path = _location_path(location_id, "latest")
        resp = await self._send("GET", path, endpoint="latest", params={"limit": limit})
        return _decode_weather_value_list(self._unwrap_data(resp, path=path), what="latest")

    async def forecast(
        self,
        location_id: str,
        *,
        from_: datetime | None = None,
        to: datetime | None = None,
        dataset_key: str | None = None,
        metric_key: str | None = None,
        history: bool = False,
        limit: int | None = None,
    ) -> tuple[WeatherValueOut, ...]:
        """단일 지점 예보/관측 구간. `from_` 생략 시 최고령 행부터 열리므로 **항상 넘긴다**."""
        if not location_id:
            raise ValueError("location_id가 비어 있습니다.")
        if from_ is not None:
            _require_aware_datetime(from_, field_name="from_")
        if to is not None:
            _require_aware_datetime(to, field_name="to")
        if limit is not None and not 1 <= limit <= _FORECAST_MAX_LIMIT:
            raise ValueError(f"limit은 1..{_FORECAST_MAX_LIMIT} 범위여야 합니다: {limit}")
        path = _location_path(location_id, "forecast")
        resp = await self._send(
            "GET",
            path,
            endpoint="forecast",
            params={
                "from": from_.isoformat() if from_ else None,
                "to": to.isoformat() if to else None,
                "dataset_key": dataset_key,
                "metric_key": metric_key,
                "history": history if history else None,
                "limit": limit,
            },
        )
        return _decode_weather_value_list(self._unwrap_data(resp, path=path), what="forecast")


def kor_travel_weather_timeout(app_settings: Settings) -> httpx.Timeout:
    """read/write/pool은 `timeout_seconds`, connect만 `connect_timeout_seconds`(ADR-074 결정 4(a))."""
    return httpx.Timeout(
        app_settings.pinvi_kor_travel_weather_timeout_seconds,
        connect=app_settings.pinvi_kor_travel_weather_connect_timeout_seconds,
    )


def create_kor_travel_weather_client(app_settings: Settings) -> KorTravelWeatherClient:
    """날씨 전용 세션만 사용하고 리다이렉트 대상에 자격을 전달하지 않는다."""
    secret = app_settings.pinvi_kor_travel_weather_service_token
    token = secret.get_secret_value().strip() if secret else ""
    http = ApiCallLoggingClient(
        base_url=app_settings.pinvi_kor_travel_weather_base_url,
        headers={SERVICE_TOKEN_HEADER: token} if token else {},
        follow_redirects=False,
        timeout=kor_travel_weather_timeout(app_settings),
        event_hooks=api_call_event_hooks(provider="kor_travel_weather"),
    )
    return KorTravelWeatherClient(
        http,
        max_attempts=app_settings.pinvi_kor_travel_weather_max_attempts,
        max_concurrent_requests=app_settings.pinvi_kor_travel_weather_max_concurrency,
    )


@asynccontextmanager
async def kor_travel_weather_client_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """FastAPI lifespan — httpx client 1개 생성 후 `app.state`에 보관.

    T-362/T-363/T-364는 이 client가 유일한 날씨 소스다(구 kor-travel-map 경로는
    T-365에서 제거됨). `pinvi_kor_travel_weather_map_markers_enabled`(T-368,
    지도 marker 전용)가 꺼져 있어도 항상 생성한다 — httpx.AsyncClient 하나
    생성뿐이라 비용이 없고, 그 flag를 재배포 없이 바꿀 수 있게 한다.
    """
    client = create_kor_travel_weather_client(settings)
    app.state.kor_travel_weather_client = client
    logger.info(
        "kor_travel_weather.client_ready",
        extra={"base_url": settings.pinvi_kor_travel_weather_base_url},
    )
    try:
        yield
    finally:
        await client.aclose()
        app.state.kor_travel_weather_client = None


def get_kor_travel_weather_client(request: Request) -> KorTravelWeatherClient:
    """FastAPI 의존성 — `app.state`의 client. 미주입 시 503."""
    client = getattr(request.app.state, "kor_travel_weather_client", None)
    if not isinstance(client, KorTravelWeatherClient):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "WEATHER_SERVICE_UNAVAILABLE",
                "message": "날씨 서비스가 일시적으로 사용 불가합니다.",
            },
        )
    return client


KorTravelWeatherClientDep = Annotated[
    KorTravelWeatherClient, Depends(get_kor_travel_weather_client)
]


def get_optional_kor_travel_weather_client(request: Request) -> KorTravelWeatherClient | None:
    """FastAPI 의존성 — client 또는 None(503 없음).

    T-362(P3)의 단건 weather 라우터가 쓴다 — flag가 꺼져 있으면(기본값) 이 client를
    아예 쓰지 않으므로, **필수 dependency로 선언하면 flag off인 기존 경로 테스트까지
    이 dependency를 항상 resolve하게 되어**(client override가 없는 테스트는 lifespan도
    안 걸린 채 503을 맞는다) 실측으로 회귀가 났다. optional로 선언해 두면
    `app.dependency_overrides`는 그대로 쓰면서 flag off 경로는 영향받지 않는다. flag
    on인데 None이면(배선 누락) 호출부가 직접 503으로 승격한다.
    """
    client = getattr(request.app.state, "kor_travel_weather_client", None)
    return client if isinstance(client, KorTravelWeatherClient) else None


OptionalKorTravelWeatherClientDep = Annotated[
    KorTravelWeatherClient | None, Depends(get_optional_kor_travel_weather_client)
]
