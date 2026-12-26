"""Weather 서비스 DTO를 화면의 측정값으로 변환한다. 기존 호환 모델명은 유지한다."""

from __future__ import annotations

import logging
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from datetime import date, datetime, time, timedelta
from datetime import date as _Date
from typing import Any, Final, Literal

from kortravelcommon.feature.markers import WEATHER_LOCATION, WeatherFeatureFields
from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StrictFloat,
    StrictInt,
    StrictStr,
    ValidationError,
    model_validator,
)

from app.core.time import KST
from app.services.weather_metrics import provider_rank

logger = logging.getLogger(__name__)

SectionStatus = Literal["ok", "not_loaded", "unavailable", "no_data"]
#: 그 부분을 읽지 못했다(빈 데이터가 아니다) — 호출자는 "모른다"로 강등한다.
FAILED_SECTION_STATUSES: Final[frozenset[str]] = frozenset({"not_loaded", "unavailable"})

ScalarValue = StrictFloat | StrictInt | StrictStr | None

_KMA_PROVIDER: Final = "python-kma-api"
# kor-travel-weather `src/kortravelweather/providers/kma.py` `KMA_METRIC_UNITS`·`KMA_METRIC_NAMES`(같은 provider의
# 고정 표 — weather가 KMA 사실에 붙이는 단위·이름). Map 상태 값에는 이 둘이 없어 여기서 같은 값을 채운다.
KMA_METRIC_UNITS: Final[dict[str, str]] = {
    "T1H": "deg_c",
    "TMP": "deg_c",
    "TMN": "deg_c",
    "TMX": "deg_c",
    "T3H": "deg_c",
    "REH": "%",
    "WSD": "m/s",
    "WSDM": "m/s",
    "VEC": "deg",
    "RN1": "mm",
    "PCP": "mm",
    "SNO": "cm",
    "PTY": "code",
    "SKY": "code",
    "POP": "%",
    "WAV": "m",
    "UUU": "m/s",
    "VVV": "m/s",
    "LGT": "code",
}
KMA_METRIC_NAMES: Final[dict[str, str]] = {
    "T1H": "현재 기온",
    "TMP": "기온",
    "TMN": "일 최저기온",
    "TMX": "일 최고기온",
    "T3H": "3시간 기온",
    "REH": "상대습도",
    "WSD": "풍속",
    "WSDM": "평균 풍속",
    "VEC": "풍향",
    "RN1": "1시간 강수량",
    "PCP": "강수량",
    "SNO": "적설",
    "PTY": "강수형태",
    "SKY": "하늘상태",
    "POP": "강수확률",
    "WAV": "파고",
    "UUU": "동서바람성분",
    "VVV": "남북바람성분",
    "LGT": "낙뢰",
}
#: kor-travel-weather `providers/external.py` metric별 단위 — 모든 외부 provider가 같다(`WIND_SPEED` 제외, 아래 표).
EXTERNAL_METRIC_UNITS: Final[dict[str, str]] = {
    "TEMP": "deg_c",
    "FEELS_LIKE": "deg_c",
    "HUMIDITY": "%",
    "PRESSURE": "hPa",
    "WIND_DIRECTION": "deg",
    "PRECIP": "mm",
    "PRECIP_PROB": "%",
    "CLOUD_COVER": "%",
    "VISIBILITY": "km",
    "UV_INDEX": "index",
    "WEATHER_CODE": "code",
}
#: `WIND_SPEED` 단위는 provider마다 다르다(weather `providers/external.py`·`providers/khoa.py`).
WIND_SPEED_UNITS: Final[dict[str, str]] = {
    "weatherapi": "km/h",
    "open_meteo": "km/h",
    "visual_crossing": "km/h",
    "weatherstack": "km/h",
    "accuweather": "km/h",
    "wttr_in": "km/h",
    "openweathermap": "m/s",
    "tomorrow_io": "m/s",
    "weatherbit": "m/s",
    "python-khoa-api": "m/s",
}
#: KHOA 해수욕장 예보(`providers/khoa.py` `_METRIC_FIELDS`).
KHOA_METRIC_UNITS: Final[dict[str, str]] = {
    "WAVE_HEIGHT": "m",
    "WATER_TEMP": "℃",
    "TEMP": "℃",
    "WIND_SPEED": "m/s",
}
_KHOA_PROVIDER: Final = "python-khoa-api"

#: Map `dto.weather_state.daily_slot_bounds`(KST): 아침 [05,11)·점심 [11,17)·저녁 [17,23).
DAILY_SLOT_HOURS: Final[dict[str, tuple[int, int]]] = {
    "morning": (5, 11),
    "noon": (11, 17),
    "evening": (17, 23),
}
_DAILY_SLOT_LABELS: Final[dict[str, str]] = {"morning": "아침", "noon": "점심", "evening": "저녁"}


# ── Map 응답 모델(소비하는 필드만, 추가 필드는 무시 — Map의 additive 변경에 깨지지 않는다) ──────────────


class _MapModel(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)


class MapWeatherFreshness(_MapModel):
    dataset: str
    stale: bool
    source_status: Literal["ok", "stale"] | None = None
    loaded_at: AwareDatetime
    source_collected_at: AwareDatetime | None
    checked_at: AwareDatetime | None


class MapWeatherSource(_MapModel):
    #: Map만 싣는다. kor-travel-weather 상세 표면(weather ADR-107)은 같은 모양에서 이 필드만 없다 — 매칭은 `location_id`.
    feature_id: str | None = None
    location_id: str
    distance_m: StrictFloat | StrictInt | None


class MapWeatherCoord(_MapModel):
    lon: StrictFloat | StrictInt
    lat: StrictFloat | StrictInt


class MapWeatherObservation(_MapModel):
    provider: str
    metric_key: str
    value: ScalarValue
    unit: str | None = None
    target_at: AwareDatetime
    known_at: AwareDatetime
    forecast_style: Literal["observed", "nowcast"]


class MapWeatherLocation(_MapModel):
    #: Weather 영역 마커에는 있고, 단일 지점 상세에는 없다.
    feature_id: str | None = None
    location_id: str
    name: str
    coord: MapWeatherCoord | None
    distance_m: StrictFloat | StrictInt | None = None
    observations: list[MapWeatherObservation] | None = None


class MapWeatherForecastGroup(_MapModel):
    provider: str
    known_at: AwareDatetime
    published_at: AwareDatetime
    target_at: list[AwareDatetime]
    metrics: dict[str, list[ScalarValue]]

    @model_validator(mode="after")
    def _aligned(self) -> MapWeatherForecastGroup:
        for key, values in self.metrics.items():
            if len(values) != len(self.target_at):
                raise ValueError(f"metric {key} 길이가 target_at과 다르다")
        return self


class MapWeatherSlotDelta(_MapModel):
    previous_date: date
    temp_min_delta: StrictFloat | StrictInt | None
    temp_max_delta: StrictFloat | StrictInt | None
    temp_avg_delta: StrictFloat | StrictInt | None
    humidity_avg_delta: StrictFloat | StrictInt | None


class MapWeatherDailySlot(_MapModel):
    date: _Date
    slot: Literal["morning", "noon", "evening"]
    temp_min: StrictFloat | StrictInt | None = None
    temp_max: StrictFloat | StrictInt | None = None
    temp_avg: StrictFloat | StrictInt | None = None
    humidity_avg: StrictFloat | StrictInt | None = None
    precip_sum_mm: StrictFloat | StrictInt | None = None
    sample_count: StrictInt
    source_providers: list[str]
    partial: bool
    vs_previous_day: MapWeatherSlotDelta | None = None


class MapWeatherCurrentSection(_MapModel):
    status: SectionStatus
    source: MapWeatherSource | None
    freshness: MapWeatherFreshness | None
    observations: list[MapWeatherObservation]


class MapWeatherForecastSection(_MapModel):
    status: SectionStatus
    source: MapWeatherSource | None
    freshness: MapWeatherFreshness | None
    groups: list[MapWeatherForecastGroup]


class MapWeatherForecastSections(_MapModel):
    ultra_short: MapWeatherForecastSection | None = None
    short: MapWeatherForecastSection | None = None
    mid: MapWeatherForecastSection | None = None
    external: MapWeatherForecastSection | None = None

    def by_style(self) -> list[tuple[str, MapWeatherForecastSection]]:
        out: list[tuple[str, MapWeatherForecastSection]] = []
        for style in ("ultra_short", "short", "mid", "external"):
            section = getattr(self, style)
            if section is not None:
                out.append((style, section))
        return out


class MapWeatherDailySection(_MapModel):
    status: SectionStatus
    source: MapWeatherSource | None
    freshness: MapWeatherFreshness | None
    slots: list[MapWeatherDailySlot]


class MapWeatherBundle(_MapModel):
    """Map 묶음(그리고 같은 모양의 weather 상세 묶음 — `weather_detail.DetailWeatherBundle`의 바탕).

    요청하지 않은 부분은 `null`이고, 키가 아예 없어도 받는다(`= None`). Map `daily_summaries` 퇴역 2단계(weather
    `docs/design/weather-detail-state-cache.md` §9)가 Map 묶음에서 그 키를 지우면 PinVi는 그 키 없이 받아야 한다 — required로
    두면 그 배포 순간 Map 묶음 해석이 전부 깨진다. weather 상세 묶음은 계속 `daily_summaries`를 준다.
    """

    location: MapWeatherLocation
    current: MapWeatherCurrentSection | None = None
    forecasts: MapWeatherForecastSections = Field(default_factory=MapWeatherForecastSections)
    daily_summaries: MapWeatherDailySection | None = None

    def section_location_ids(self) -> list[str]:
        """값이 온 위치 id(대표 위치 먼저, 순서 보존 dedupe) — `/nearest`는 부분마다 다른 위치를 고른다."""
        ids = [self.location.location_id]
        sections: list[Any] = [self.current, self.daily_summaries]
        sections += [section for _style, section in self.forecasts.by_style()]
        for section in sections:
            if section is not None and section.source is not None:
                ids.append(section.source.location_id)
        return list(dict.fromkeys(ids))

    def any_section_failed(self) -> bool:
        """요청한 부분 중 하나라도 읽지 못했는지(`not_loaded`·`unavailable`)."""
        sections: list[Any] = [self.current, self.daily_summaries]
        sections += [section for _style, section in self.forecasts.by_style()]
        return any(s is not None and s.status in FAILED_SECTION_STATUSES for s in sections)


class MapWeatherBatchMissing(_MapModel):
    feature_id: str | None = None
    location_id: str | None


class MapWeatherBatch(_MapModel):
    items: list[MapWeatherBundle]
    missing: list[MapWeatherBatchMissing]


class WeatherServiceMarker(MapWeatherLocation):
    """마커 전용 계약. 구 Weather가 공통 필드 전체를 생략한 경우만 허용한다."""

    @model_validator(mode="before")
    @classmethod
    def validate_projection(cls, raw: Any) -> Any:
        if isinstance(raw, dict) and not WeatherFeatureFields.model_fields.keys().isdisjoint(raw):
            location_id = raw.get("location_id")
            if not isinstance(location_id, str) or not WEATHER_LOCATION.matches(location_id, raw):
                raise ValueError("Weather 마커의 지점과 공통 장소 정보가 일치하지 않습니다.")
        return raw


class MapWeatherLocationList(_MapModel):
    items: list[WeatherServiceMarker]
    truncated: bool
    freshness: MapWeatherFreshness
    current_freshness: MapWeatherFreshness | None = None


class MapWeatherContractError(ValueError):
    """Map weather 응답이 PinVi 해석 모델과 맞지 않음(필드 누락·타입·배열 길이)."""


def _parse[ModelT: BaseModel](model: type[ModelT], data: dict[str, Any]) -> ModelT:
    try:
        return model.model_validate(data)
    except ValidationError as exc:
        raise MapWeatherContractError(f"Map weather 응답 해석 실패({model.__name__})") from exc


def parse_bundle(data: dict[str, Any]) -> MapWeatherBundle:
    return _parse(MapWeatherBundle, data)


def parse_batch(data: dict[str, Any]) -> MapWeatherBatch:
    return _parse(MapWeatherBatch, data)


def parse_location_list(data: dict[str, Any]) -> MapWeatherLocationList:
    return _parse(MapWeatherLocationList, data)


# ── 평탄 행 ──────────────────────────────────────────────────────────────────────────────


@dataclass(frozen=True, slots=True)
class MapWeatherValue:
    """Map 상태 값 한 칸을 kor-travel-weather `WeatherValueOut`과 같은 축의 행으로 편 것(`WeatherFact`).

    Map에 없는 필드(`weather_domain`·`timeline_bucket`·`valid_from` 등)는 `None`이다 — 지어내지 않는다.
    `collected_at`은 Map 값에 없어 `known_at`으로 둔다(동률 판정의 대체 시각으로만 쓰인다).
    """

    location_id: str
    provider: str
    forecast_style: str
    metric_key: str
    target_at: datetime
    known_at: datetime | None
    collected_at: datetime
    source_stale: bool = False
    value_number: float | None = None
    value_text: str | None = None
    unit: str | None = None
    metric_name: str | None = None
    weather_domain: str | None = None
    timeline_bucket: str | None = None
    severity: str | None = None
    issued_at: datetime | None = None
    valid_at: datetime | None = None
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    observed_at: datetime | None = None


def _split_scalar(value: ScalarValue) -> tuple[float | None, str | None]:
    if isinstance(value, str):
        return None, value
    if value is None:
        return None, None
    return float(value), None


def _kma_unit_name(provider: str, metric_key: str) -> tuple[str | None, str | None]:
    if provider != _KMA_PROVIDER:
        return None, None
    return KMA_METRIC_UNITS.get(metric_key), KMA_METRIC_NAMES.get(metric_key)


def forecast_unit(provider: str, metric_key: str) -> str | None:
    """Map 예보 값의 단위 — weather provider 고정 표(모듈 docstring). 모르면 `None`."""
    if provider == _KMA_PROVIDER:
        return KMA_METRIC_UNITS.get(metric_key)
    if provider == _KHOA_PROVIDER:
        return KHOA_METRIC_UNITS.get(metric_key)
    if metric_key == "WIND_SPEED":
        return WIND_SPEED_UNITS.get(provider)
    return EXTERNAL_METRIC_UNITS.get(metric_key)


def observation_values(
    location_id: str, observations: Iterable[MapWeatherObservation]
) -> list[MapWeatherValue]:
    out: list[MapWeatherValue] = []
    for obs in observations:
        number, text = _split_scalar(obs.value)
        if number is None and text is None:
            continue
        kma_unit, kma_name = _kma_unit_name(obs.provider, obs.metric_key)
        out.append(
            MapWeatherValue(
                location_id=location_id,
                provider=obs.provider,
                forecast_style=obs.forecast_style,
                metric_key=obs.metric_key,
                target_at=obs.target_at,
                known_at=obs.known_at,
                collected_at=obs.known_at,
                value_number=number,
                value_text=text,
                unit=obs.unit or kma_unit,
                metric_name=kma_name,
                valid_at=obs.target_at,
                observed_at=obs.target_at if obs.forecast_style == "observed" else None,
            )
        )
    return out


def forecast_values(
    location_id: str, style: str, groups: Iterable[MapWeatherForecastGroup]
) -> list[MapWeatherValue]:
    """예보 묶음을 행으로 편다(`target_at[i]`와 metric, null 자리는 버린다)."""
    forecast_style = "short" if style == "external" else style
    out: list[MapWeatherValue] = []
    for group in groups:
        for metric_key, values in group.metrics.items():
            _kma_unit, kma_name = _kma_unit_name(group.provider, metric_key)
            unit = forecast_unit(group.provider, metric_key)
            if unit is None and metric_key == "WIND_SPEED":
                continue
            for target_at, raw in zip(group.target_at, values, strict=True):
                number, text = _split_scalar(raw)
                if number is None and text is None:
                    continue
                out.append(
                    MapWeatherValue(
                        location_id=location_id,
                        provider=group.provider,
                        forecast_style=forecast_style,
                        metric_key=metric_key,
                        target_at=target_at,
                        known_at=group.known_at,
                        collected_at=group.known_at,
                        value_number=number,
                        value_text=text,
                        unit=unit,
                        metric_name=kma_name,
                        issued_at=group.published_at,
                        valid_at=target_at,
                    )
                )
    return out


def slot_bounds(day: date, slot: str) -> tuple[datetime, datetime]:
    start_hour, end_hour = DAILY_SLOT_HOURS[slot]
    start = datetime.combine(day, time(start_hour), tzinfo=KST)
    return start, start + timedelta(hours=end_hour - start_hour)


#: 세 구간 요약 행의 `forecast_style`(web `TripWeatherSummary`가 구간별로 따로 보인다).
DAILY_SUMMARY_STYLE: Final = "daily_summary"
_DAILY_METRICS: Final[tuple[tuple[str, str, str, str], ...]] = (
    # (slot 필드, PinVi metric_key — KMA 일 최저/최고 TMN/TMX와 겹치지 않게, 이름 꼬리, 단위)
    ("temp_min", "SLOT_TEMP_MIN", "최저기온", "deg_c"),
    ("temp_max", "SLOT_TEMP_MAX", "최고기온", "deg_c"),
    ("humidity_avg", "SLOT_HUMIDITY_AVG", "평균 습도", "%"),
    ("precip_sum_mm", "SLOT_PRECIP_SUM", "강수량", "mm"),
)


def daily_values(
    location_id: str,
    section: MapWeatherDailySection,
    *,
    dates: Iterable[date],
    complete_only: Iterable[date] = (),
) -> list[MapWeatherValue]:
    """세 구간 요약을 `dates`에 든 날짜만 행으로 편다(지난 여행 일자 — 직접 경로의 과거 timeline 대신).

    표본이 없는 구간(`sample_count=0`)·provider가 없는 구간은 건너뛴다. `complete_only`에 든 날짜(오늘)는 끝난 구간
    (`partial=false`)만 낸다. `forecast_style="daily_summary"`, `timeline_bucket`은 구간 이름, `valid_from`·`valid_until`은
    KST 구간 경계다.
    """
    wanted = set(dates)
    complete = set(complete_only)
    collected = (
        section.freshness.source_collected_at or section.freshness.loaded_at
        if section.freshness is not None
        else None
    )
    out: list[MapWeatherValue] = []
    for slot in section.slots:
        if slot.date not in wanted or slot.sample_count == 0 or not slot.source_providers:
            continue
        if slot.date in complete and slot.partial:
            continue
        provider = min(slot.source_providers, key=provider_rank)
        start, end = slot_bounds(slot.date, slot.slot)
        label = _DAILY_SLOT_LABELS[slot.slot]
        for field_name, metric_key, name_tail, unit in _DAILY_METRICS:
            raw = getattr(slot, field_name)
            if raw is None:
                continue
            out.append(
                MapWeatherValue(
                    location_id=location_id,
                    provider=provider,
                    forecast_style=DAILY_SUMMARY_STYLE,
                    metric_key=metric_key,
                    target_at=start,
                    known_at=collected,
                    collected_at=collected or end,
                    value_number=float(raw),
                    unit=unit,
                    metric_name=f"{label} {name_tail}",
                    timeline_bucket=slot.slot,
                    valid_at=start,
                    valid_from=start,
                    valid_until=end,
                )
            )
    return out


def _section_location(bundle: MapWeatherBundle, source: MapWeatherSource | None) -> str:
    return source.location_id if source is not None else bundle.location.location_id


def _with_source_freshness(
    values: Sequence[MapWeatherValue], freshness: MapWeatherFreshness | None
) -> list[MapWeatherValue]:
    # Pinvi 정책: 수집 SLA 초과 또는 원천의 지연된 성공 집합 재사용을 모두 경고한다.
    # 메타 부재는 최신 확인을 뜻하지 않으며, 위치 roster/해석 캐시 상태는 섞지 않는다.
    stale = freshness is not None and (freshness.stale or freshness.source_status == "stale")
    return [replace(value, source_stale=stale) for value in values]


def bundle_values(
    bundle: MapWeatherBundle,
    *,
    daily_dates: Sequence[date] = (),
    daily_complete_only: Sequence[date] = (),
) -> list[MapWeatherValue]:
    """묶음의 `ok` 부분을 행으로 편다(`not_loaded`·`unavailable`·`no_data` 부분은 행이 없다)."""
    out: list[MapWeatherValue] = []
    if bundle.current is not None and bundle.current.status == "ok":
        out += _with_source_freshness(
            observation_values(
                _section_location(bundle, bundle.current.source), bundle.current.observations
            ),
            bundle.current.freshness,
        )
    for style, section in bundle.forecasts.by_style():
        if section.status == "ok":
            out += _with_source_freshness(
                forecast_values(_section_location(bundle, section.source), style, section.groups),
                section.freshness,
            )
    daily = bundle.daily_summaries
    if daily_dates and daily is not None and daily.status == "ok":
        out += _with_source_freshness(
            daily_values(
                _section_location(bundle, daily.source),
                daily,
                dates=daily_dates,
                complete_only=daily_complete_only,
            ),
            daily.freshness,
        )
    return out


def chunked(items: Sequence[str], size: int) -> list[list[str]]:
    return [list(items[i : i + size]) for i in range(0, len(items), size)]
