"""kor-travel-weather service 상세 표면(`/v1/service/weather/*`, weather ADR-107) 응답 fixture (PinVi ADR-086).

모든 대표 본문은 vendored `contract/kor-travel-weather-openapi.json`의 응답 schema에 맞는다 —
`tests/unit/test_kor_travel_weather_detail_contract.py`가 `all_fixtures()` 전부를 매번 대조한다(낡은 대역이 계약
파손을 가리지 않게). 모양은 Map weather 묶음(`weather_map_fixtures.py`)과 같고 Map 전용 `feature_id`(와 Map 마커
필드)가 없다 — 위치에는 `station`이 더 있다.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any

from kortravelcommon.feature.markers import WEATHER_LOCATION

from app.core.time import KST

LOC_KMA = "kma-grid-60-127"
LOC_AIR = "airkorea-station-abc"
LOC_EXT = "openweathermap-seoul"
TOKEN = "svc-weather-detail-token"


def iso(value: datetime) -> str:
    return value.isoformat()


def hours_from_now(hours: float) -> str:
    base = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
    return iso(base + timedelta(hours=hours))


def freshness(dataset: str, *, stale: bool = False, served_from: str = "valkey") -> dict[str, Any]:
    valkey = served_from == "valkey"
    return {
        "dataset": dataset,
        "served_from": served_from,
        "generation": "g-20261202T0900" if valkey else None,
        "source_collected_at": "2026-12-02T09:00:00+09:00",
        "source_status": "ok" if valkey else None,
        "loaded_at": "2026-12-02T09:05:00+09:00",
        "checked_at": "2026-12-02T09:05:00+09:00" if valkey else None,
        "writer_lag_seconds": 3 if valkey else None,
        "age_seconds": 600,
        "max_age_seconds": 10800,
        "stale": stale,
        "item_count": 3 if valkey else None,
    }


def delay(dataset: str | None = None) -> dict[str, Any]:
    """위치별 지연(weather #435). 값이 없으면 받은 시각을 몰라 `unknown`이다."""
    if dataset is None:
        return {"status": "unknown", "sources": []}
    return {
        "status": "ok",
        "sources": [
            {
                "provider": "python-kma-api",
                "dataset_key": dataset,
                "collected_at": "2026-12-02T09:00:00+09:00",
                "data_revision_at": "2026-12-02T09:00:00+09:00",
                "max_age_seconds": 10800,
                "status": "ok",
            }
        ],
    }


def location_freshness() -> dict[str, Any]:
    out = freshness("locations")
    out["source_status"] = None
    out["source_collected_at"] = None
    return out


def meta(served_from: str = "valkey") -> dict[str, Any]:
    return {
        "request_id": "req-1",
        "generated_at": "2026-12-02T09:05:01+09:00",
        "duration_ms": 4,
        "served_from": served_from,
        "valkey": "ok",
    }


def location(
    location_id: str = LOC_KMA,
    *,
    name: str = "서울 중구",
    station: bool = False,
    distance_m: float | None = None,
) -> dict[str, Any]:
    return {
        "location_id": location_id,
        "name": name,
        "coord": {"lon": 126.978, "lat": 37.5665},
        "address": {"sido_name": "서울특별시", "sigungu_name": "중구", "bjd_code": "1114010300"},
        "station": station,
        "distance_m": distance_m,
    }


def source(location_id: str, *, distance_m: float | None = None) -> dict[str, Any]:
    return {"location_id": location_id, "distance_m": distance_m}


def observation(
    metric_key: str,
    value: float | str | None,
    *,
    provider: str = "python-kma-api",
    unit: str | None = None,
    forecast_style: str = "observed",
    target_at: str | None = None,
) -> dict[str, Any]:
    # 이번 정각. 한 시간 전으로 하면 자정 뒤 한 시간 동안 어제 관측이 되어 어제 카드에 섞인다.
    at = target_at or hours_from_now(0)
    return {
        "provider": provider,
        "metric_key": metric_key,
        "value": value,
        "unit": unit,
        "target_at": at,
        "known_at": at,
        "forecast_style": forecast_style,
    }


def service_marker(
    location_id: str = LOC_KMA,
    *,
    lon: float | None = 126.978,
    lat: float | None = 37.5665,
    observations: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    return {
        **WEATHER_LOCATION.fields(location_id),
        "location_id": location_id,
        "name": "서울 중구",
        "coord": None if lon is None or lat is None else {"lon": lon, "lat": lat},
        "observations": observations or [],
        "delay": delay("current" if observations else None),
    }


def marker_body(items: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "data": {
            "items": items,
            "truncated": False,
            "freshness": freshness("locations", served_from="database"),
            "current_freshness": freshness("weather.current"),
        },
        "meta": meta(),
    }


def current_section(
    status: str = "ok",
    *,
    location_id: str = LOC_KMA,
    observations: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    ok = status == "ok"
    return {
        "status": status,
        "source": source(location_id) if ok else None,
        "freshness": freshness("current") if status != "not_loaded" else None,
        "observations": (observations or []) if ok else [],
        "delay": delay("current" if ok and observations else None),
    }


def forecast_group(
    metrics: dict[str, list[float | str | None]],
    *,
    provider: str = "python-kma-api",
    target_at: list[str] | None = None,
) -> dict[str, Any]:
    times = target_at or [
        hours_from_now(h) for h in range(1, 1 + len(next(iter(metrics.values()))))
    ]
    return {
        "provider": provider,
        "known_at": hours_from_now(-2),
        "published_at": hours_from_now(-2),
        "target_at": times,
        "metrics": metrics,
    }


def forecast_section(
    style: str,
    status: str = "ok",
    *,
    location_id: str = LOC_KMA,
    groups: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    ok = status == "ok"
    return {
        "status": status,
        "source": source(location_id) if ok else None,
        "freshness": freshness(f"forecast_{style}") if status != "not_loaded" else None,
        "groups": (groups or []) if ok else [],
        "delay": delay("forecasts" if ok and groups else None),
    }


def daily_slot(
    day: date,
    slot: str = "morning",
    *,
    temp_min: float | None = 8.0,
    temp_max: float | None = 14.0,
    sample_count: int = 6,
    partial: bool = False,
) -> dict[str, Any]:
    return {
        "date": day.isoformat(),
        "slot": slot,
        "temp_min": temp_min,
        "temp_max": temp_max,
        "temp_avg": 11.0,
        "humidity_avg": 60.0,
        "precip_sum_mm": 0.0,
        "precip_occurred": False,
        "sky_code": 1,
        "wind_speed_avg": 2.1,
        "sample_count": sample_count,
        "source_providers": ["python-kma-api"],
        "partial": partial,
        "vs_previous_day": None,
    }


def daily_section(
    status: str = "ok",
    *,
    location_id: str = LOC_KMA,
    slots: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    ok = status == "ok"
    return {
        "status": status,
        "source": source(location_id) if ok else None,
        "freshness": freshness("daily_summaries") if status != "not_loaded" else None,
        "slots": (slots or []) if ok else [],
        "delay": delay("daily_summaries" if ok and slots else None),
    }


def alert_value(location_id: str = LOC_KMA, *, title: str = "강풍주의보") -> dict[str, Any]:
    """`WeatherValueOut` 특보 행(공개 경로와 같은 행)."""
    now = datetime.now(UTC).replace(microsecond=0)
    return {
        "value_id": f"alert-{location_id}",
        "location_id": location_id,
        "provider": "python-kma-api",
        "dataset_key": "kma.weather_alert",
        "weather_domain": "weather_alert",
        "forecast_style": "nowcast",
        "timeline_bucket": None,
        "metric_key": "WEATHER_ALERT",
        "metric_name": title,
        "source_metric_key": None,
        "source_metric_name": None,
        "value_number": None,
        "value_text": title,
        "unit": None,
        "severity": "주의보",
        "issued_at": iso(now - timedelta(hours=1)),
        "valid_at": iso(now),
        "valid_from": iso(now - timedelta(hours=1)),
        "valid_until": iso(now + timedelta(hours=6)),
        "observed_at": None,
        "target_at": iso(now),
        "known_at": iso(now - timedelta(minutes=50)),
        "normalization_version": "1",
        "collected_at": iso(now - timedelta(minutes=50)),
        "source_record_key": f"kma-alert-{location_id}",
    }


def alerts_section(
    status: str = "ok", *, items: list[dict[str, Any]] | None = None
) -> dict[str, Any]:
    return {
        "status": status,
        "served_from": "database",
        "alert_scope_unverified": False,
        "items": (items or []) if status == "ok" else [],
    }


def bundle(
    location_id: str = LOC_KMA,
    *,
    station: bool = False,
    current: dict[str, Any] | None = None,
    forecasts: dict[str, dict[str, Any]] | None = None,
    daily: dict[str, Any] | None = None,
    alerts: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """`DetailBundle`. 생략한 부분은 요청하지 않은 부분(`null`)이다."""
    out: dict[str, Any] = {
        "location": location(location_id, station=station),
        "location_freshness": location_freshness(),
        "current": current,
        "forecasts": forecasts or {},
        "daily_summaries": daily,
    }
    if alerts is not None:
        out["alerts"] = alerts
    return out


def kma_bundle(location_id: str = LOC_KMA) -> dict[str, Any]:
    """KMA 격자 위치 하나의 정상 묶음(관측·초단기·단기·요약·특보)."""
    today = datetime.now(KST).date()
    return bundle(
        location_id,
        current=current_section(
            location_id=location_id,
            observations=[
                observation("T1H", 12.5, unit="deg_c"),
                observation("REH", 55, unit="%"),
            ],
        ),
        forecasts={
            "ultra_short": forecast_section(
                "ultra_short",
                location_id=location_id,
                groups=[forecast_group({"T1H": [13.0, 14.0], "RN1": [0.0, None]})],
            ),
            "short": forecast_section(
                "short",
                location_id=location_id,
                groups=[forecast_group({"TMP": [15.0, None, 16.0], "POP": [20, 30, None]})],
            ),
        },
        daily=daily_section(
            location_id=location_id,
            slots=[
                daily_slot(today - timedelta(days=2), "morning"),
                daily_slot(today - timedelta(days=1), "noon"),
                daily_slot(today, "morning", partial=True),
            ],
        ),
        alerts=alerts_section(items=[alert_value(location_id)]),
    )


def air_bundle() -> dict[str, Any]:
    """측정소(AirKorea) — 관측만 있고 예보는 `no_data`, 요약은 `not_loaded`(모른다)."""
    return bundle(
        LOC_AIR,
        station=True,
        current=current_section(
            location_id=LOC_AIR,
            observations=[observation("PM10", 31, provider="python-airkorea-api", unit="ug/m3")],
        ),
        forecasts={"ultra_short": forecast_section("ultra_short", "no_data")},
        daily=daily_section("not_loaded"),
    )


def batch_body(items: list[dict[str, Any]], missing: list[str] | None = None) -> dict[str, Any]:
    return {
        "data": {
            "items": items,
            "missing": [{"location_id": lid, "feature_id": None} for lid in missing or []],
        },
        "meta": meta(),
    }


def _pick(location_id: str | None, status: str = "ok") -> dict[str, Any]:
    return {
        "status": status,
        "source": source(location_id) if location_id is not None and status == "ok" else None,
        "freshness": freshness("current") if status != "not_loaded" else None,
    }


#: resolve 부분별 선택 이름 — `current`·`forecasts.<style>`·`daily_summaries`.
PICK_PARTS = (
    "current",
    "forecasts.ultra_short",
    "forecasts.short",
    "forecasts.mid",
    "forecasts.external",
    "daily_summaries",
)


def resolve_body(
    source_location_ids: list[str] | None = None,
    *,
    picks: dict[str, tuple[str, str | None]] | None = None,
    lat: float = 37.5665,
    lon: float = 126.978,
    radius_m: float = 20000.0,
) -> dict[str, Any]:
    """기본 선택: 관측·초단기·단기·요약은 마지막 위치(KMA 격자)에 `ok`, 중기·외부는 `no_data`(어디에도 없음).

    ``picks``로 부분마다 ``(status, location_id)``를 바꾼다.
    """
    ids = source_location_ids or [LOC_AIR, LOC_KMA]
    chosen: dict[str, tuple[str, str | None]] = {
        "current": ("ok", ids[-1]),
        "forecasts.ultra_short": ("ok", ids[-1]),
        "forecasts.short": ("ok", ids[-1]),
        "forecasts.mid": ("no_data", None),
        "forecasts.external": ("no_data", None),
        "daily_summaries": ("ok", ids[-1]),
    }
    chosen.update(picks or {})

    def pick(part: str) -> dict[str, Any]:
        status, location_id = chosen[part]
        return _pick(location_id, status)

    return {
        "data": {
            "requested": {"latitude": lat, "longitude": lon, "radius_m": radius_m},
            "anchor": location(ids[0], station=ids[0].startswith("airkorea-"), distance_m=412.3),
            "sources": [source(lid, distance_m=412.3 + 100 * i) for i, lid in enumerate(ids)],
            "location_freshness": location_freshness(),
            "current": pick("current"),
            "forecasts": {
                style: pick(f"forecasts.{style}")
                for style in ("ultra_short", "short", "mid", "external")
            },
            "daily_summaries": pick("daily_summaries"),
            "source_location_ids": ids,
        },
        "meta": meta(),
    }


def problem_body(status: int, code: str, detail: str | None = None) -> dict[str, Any]:
    return {
        "type": "about:blank",
        "title": "요청 처리 실패",
        "status": status,
        "detail": detail if detail is not None else code,
        "code": code,
        "request_id": "req-1",
    }


def all_fixtures() -> dict[str, Any]:
    """대조 대상 대표 본문 — 이름은 `RESPONSE_SCHEMAS` 키와 같다."""
    today = datetime.now(KST).date()
    return {
        "markers": marker_body([service_marker(observations=[observation("T1H", 12.5)])]),
        "batch_full": batch_body([kma_bundle(), air_bundle()], ["gone-location"]),
        "batch_db_path": {
            "data": {
                "items": [
                    bundle(
                        current=current_section("no_data"),
                        daily=daily_section(slots=[daily_slot(today - timedelta(days=1))]),
                    )
                ],
                "missing": [],
            },
            "meta": meta("database"),
        },
        "resolve": resolve_body(),
        "resolve_degraded": resolve_body(
            picks={"forecasts.external": ("not_loaded", None), "current": ("unavailable", None)}
        ),
        "problem_detail_unavailable": problem_body(503, "DETAIL_UNAVAILABLE"),
        "problem_not_found": problem_body(
            404, "HTTP_ERROR", "요청 좌표 반경 안에 활성 위치가 없습니다."
        ),
    }


RESPONSE_SCHEMAS: dict[str, str] = {
    "markers": "MarkerResponse",
    "batch_full": "DetailBatchResponse",
    "batch_db_path": "DetailBatchResponse",
    "resolve": "DetailResolveResponse",
    "resolve_degraded": "DetailResolveResponse",
    "problem_detail_unavailable": "Problem",
    "problem_not_found": "Problem",
}
