"""장소별 예보. 시간별 값에는 시각을 붙여 반일 전체의 확률로 오인하지 않게 한다."""

import re
import unicodedata
from datetime import date, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_weather_detail import KorTravelWeatherDetailClient
from app.core.time import KST
from app.models.poi import TripDayPoi
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.schemas.feature import WeatherMetric
from app.schemas.place_weather_brief import Period, PlaceWeather, PlaceWeatherBrief, WeatherIcon
from app.services.poi_weather import day_weather_keys
from app.services.telegram_itinerary import effective_date, local_time, summary
from app.services.trip import TripNotFoundError, TripValidationError
from app.services.trip_weather_batch import build_trip_weather_via_kor_travel_weather

_ICONS = {
    "sun": "☀️",
    "partly_cloudy": "⛅",
    "cloud": "☁️",
    "rain": "🌧️",
    "snow": "🌨️",
    "sleet": "🌨️",
    "fog": "🌫️",
    "unknown": "❔",
}
_SKY: dict[float, tuple[str, WeatherIcon]] = {
    1: ("맑음", "sun"),
    3: ("구름많음", "partly_cloudy"),
    4: ("흐림", "cloud"),
}
_PTY: dict[float, tuple[str, WeatherIcon]] = {
    1: ("비", "rain"),
    2: ("비/눈", "sleet"),
    3: ("눈", "snow"),
    4: ("소나기", "rain"),
    5: ("빗방울", "rain"),
    6: ("빗방울/눈날림", "sleet"),
    7: ("눈날림", "snow"),
}


def _period(values: dict[str, float], prefix: str) -> Period:
    label, icon = (
        _PTY.get(values.get("PTY", 0)) or _SKY.get(values.get("SKY", 0)) or ("예보", "unknown")
    )
    return Period(
        label=prefix + label,
        icon=icon,
        precipitation_probability=values.get("POP"),
        temperature_c=values.get("TMP"),
    )


def _priority(period: Period) -> tuple[bool, float]:
    return period.icon in {"rain", "snow", "sleet"}, period.precipitation_probability or 0


def _fill(place: PlaceWeather, card: dict[str, Any], day: date) -> None:
    if card.get("is_stale"):
        return
    groups: dict[tuple[str, datetime], dict[str, float]] = {}
    extrema: dict[str, float] = {}
    units = {
        "TMN": "deg_c",
        "TMX": "deg_c",
        "TMP": "deg_c",
        "T1H": "deg_c",
        "T3H": "deg_c",
        "POP": "%",
        "SKY": "code",
        "PTY": "code",
    }
    for raw in card.get("metrics", []):
        metric = WeatherMetric.model_validate(raw)
        if (
            metric.forecast_style not in {"short", "ultra_short", "mid", "daily"}
            or not metric.valid_at
        ):
            continue
        at = metric.valid_at.astimezone(KST)
        key, value = metric.metric_key, metric.value_number
        if at.date() != day or value is None or key not in units or metric.unit != units[key]:
            continue
        if key in {"TMN", "TMX"}:
            extrema[key] = value
            continue
        if key == "POP" and not 0 <= value <= 100:
            continue
        if (key == "PTY" and value not in _PTY) or (key == "SKY" and value not in _SKY):
            continue
        bucket = metric.timeline_bucket or ("daily" if metric.forecast_style == "daily" else "hour")
        if bucket not in {"daily", "morning", "afternoon", "hour"}:
            continue
        groups.setdefault((bucket, at), {})["TMP" if key in {"T1H", "T3H"} else key] = value

    def choose(side: str) -> Period | None:
        hours = []
        for (bucket, at), values in sorted(groups.items()):
            if bucket == side:
                return _period(values, "")
            if bucket == "hour" and (at.hour < 12) == (side == "morning"):
                hours.append(_period(values, at.strftime("%H:%M ")))
        return max(hours, key=_priority, default=None)

    place.morning = choose("morning")
    place.afternoon = choose("afternoon")
    if not place.morning and not place.afternoon:
        place.daily = next(
            (_period(v, "") for (bucket, _), v in groups.items() if bucket == "daily"), None
        )

        if place.daily is None and extrema:
            # 시간별 표본의 최솟값·최댓값을 일 예보로 쓰지 않는다.
            label = " / ".join(
                f"{title} {extrema[key]:g}°C"
                for key, title in (("TMN", "최저"), ("TMX", "최고"))
                if key in extrema
            )
            place.daily = Period(
                label=label, icon="unknown", precipitation_probability=None, temperature_c=None
            )


async def build_place_weather_brief(
    db: AsyncSession,
    *,
    trip: Trip,
    day_index: int,
    client: KorTravelWeatherDetailClient | None,
    visit_versions: dict[str, int] | None = None,
) -> PlaceWeatherBrief:
    """잠금·쓰기 전 읽기 단계에서 한 번 계산해 채널 간 공유한다."""
    day = await db.get(TripDay, (trip.trip_id, day_index))
    if day is None:
        raise TripNotFoundError("여행 일자를 찾을 수 없습니다.")
    target = effective_date(trip, day)
    if target is None:
        raise TripValidationError("여행 날짜가 정해지지 않았습니다.")
    pois = list(
        await db.scalars(
            select(TripDayPoi)
            .where(
                TripDayPoi.trip_id == trip.trip_id,
                TripDayPoi.day_index == day_index,
                TripDayPoi.deleted_at.is_(None),
            )
            .order_by(TripDayPoi.sort_order, TripDayPoi.attachment_id)
        )
    )
    if visit_versions is not None:
        # 예보와 같은 조회에서 가져온 방문만 발송 직전 대조에 사용한다.
        visit_versions.update({str(poi.attachment_id): poi.version for poi in pois})
    cards: dict[str, dict[str, Any]] = {}
    states: dict[str, dict[str, Any]] = {}
    now = datetime.now(KST)
    if client and pois and 0 <= (target - now.date()).days < 14:
        day_states, day_cards = await build_trip_weather_via_kor_travel_weather(
            db,
            pois=pois,
            day_effective_date={day_index: target},
            weather_client=client,
            summaries=False,
            budget_seconds=8,
            now=now,
        )
        states, cards = day_states[day_index], day_cards[day_index]
    places: dict[str, PlaceWeather] = {}
    for poi, key, identity in day_weather_keys(pois):
        if identity not in places:
            name = (
                poi.feature_snapshot.get("name")
                or poi.feature_snapshot.get("title")
                or "이름 없는 장소"
            )
            place = PlaceWeather(name=summary(str(name), 200), times=[])
            state = states.get(key, {})
            if state.get("state") == "found":
                _fill(place, cards[state["card_key"]], target)
            places[identity] = place
        times = [local_time(t) for t in (poi.planned_arrival_at, poi.planned_departure_at) if t]
        if times:
            places[identity].times.append("-".join(times))
    return PlaceWeatherBrief(date=target, places=list(places.values()))


def _describe(period: Period | None) -> str:
    if period is None:
        return "미제공"
    icon = (
        "🌡️"
        if period.icon == "unknown" and period.label.startswith(("최저", "최고"))
        else _ICONS[period.icon]
    )
    text = f"{icon} {period.label}"
    if period.precipitation_probability is not None:
        text += f" {period.precipitation_probability:g}%"
    if period.temperature_c is not None:
        text += f" {period.temperature_c:g}°C"
    return text


def _importance(place: PlaceWeather) -> tuple[bool, float]:
    return max(
        (_priority(p) for p in (place.morning, place.afternoon, place.daily) if p),
        default=(False, -1),
    )


def render_place_weather(brief: PlaceWeatherBrief, *, limit: int | None = None) -> str:
    places = brief.places
    if not places:
        return "방문지를 추가하면 장소별 날씨를 확인할 수 있어요."
    if limit is not None and limit < len(places):
        ranked = sorted(range(1, len(places)), key=lambda i: _importance(places[i]), reverse=True)
        places = [places[i] for i in sorted([0, *ranked][: max(0, limit)])]
    lines = []
    for place in places:
        lines.append(f"{place.name} · {_place_detail(place)}")
    if len(places) < len(brief.places):
        lines.append(f"외 {len(brief.places) - len(places)}곳")
    return "\n".join(lines)


def _place_detail(place: PlaceWeather) -> str:
    if place.daily:
        return f"하루 {_describe(place.daily)}"
    return f"오전 {_describe(place.morning)} · 오후 {_describe(place.afternoon)}"


_HAZARDS = {"rain", "sleet", "snow", "fog"}


def push_label(value: str, fallback: str, limit: int) -> str:
    # 생략하기 전에 검사한다. 여행명과 수동 핀에는 자유 입력한 연락처나 링크가 있을 수 있다.
    text = unicodedata.normalize("NFKC", value)
    if (
        any(unicodedata.category(c) == "Cf" for c in text)
        or re.search(r"[@:/\\]|[^\s.]\.\w{2,}|[。｡]", text)
        or sum(c.isdigit() for c in text) >= 7
    ):
        return fallback
    return summary(text, limit) or fallback


def _periods(place: PlaceWeather) -> list[tuple[str, Period | None]]:
    if place.daily:
        return [("하루", place.daily)]
    return [("오전", place.morning), ("오후", place.afternoon)]


def _push_period(side: str, period: Period | None) -> str:
    if not period:
        return f"{side} 미제공"
    # 시간별 표본에는 대표 시각을 남기고, 하루 최저·최고를 반일 값으로 나누지 않는다.
    if period.icon == "unknown":
        return f"{side} {_describe(period)}"
    time, _, label = period.label.partition(" ")
    parts = [side]
    if ":" in time:
        parts.append(time)
    else:
        label = period.label
    parts.append(_ICONS[period.icon])
    # 눈·비와 같은 아이콘을 쓰는 혼합·약한 강수는 현상명도 표시한다.
    if period.icon == "sleet" or label in {"소나기", "빗방울", "눈날림", "빗방울/눈날림"}:
        parts.append(label)
    if period.temperature_c is not None:
        parts.append(f"{period.temperature_c:g}°")
    if period.precipitation_probability is not None:
        parts.append(f"{period.precipitation_probability:g}%")
    return " ".join(parts)


def _push_headline(place: PlaceWeather, lead: str) -> tuple[str, str]:
    """한 장소의 한 예보에서만 시각·현상·수치를 가져온다."""
    name = push_label(place.name, "방문지", 20)
    available = [(side, p) for side, p in _periods(place) if p]
    if not available:
        return f"{lead} 예보 미제공 · {name}", "아직 확인된 날씨가 없어요."
    side, period = max(available, key=lambda row: (row[1].icon in _HAZARDS, _priority(row[1])))
    if period.icon not in _HAZARDS:
        return f"{lead} 날씨 · {name}", "  ·  ".join(_push_period(s, p) for s, p in _periods(place))
    clock, _, label = period.label.partition(" ")
    if ":" not in clock:
        clock, label = side, period.label
    when = "" if side == "하루" else f" {side}"
    details = [_ICONS[period.icon]]
    if period.precipitation_probability is not None:
        details.append(f"강수 확률 {period.precipitation_probability:g}%")
    if period.temperature_c is not None:
        separator = "· " if len(details) > 1 else ""
        details.append(f"{separator}{clock} {period.temperature_c:g}°")
    elif ":" in clock:
        details.append(f"{clock} 기준")
    if len(details) == 1:
        details.append(f"{label} 예보")
    return f"{lead}{when} {label} · {name}", " ".join(details)


def render_push_weather(
    brief: PlaceWeatherBrief, title: str, *, trip_title: str = ""
) -> tuple[str, str, str | None]:
    """변화가 큰 곳을 제목에 두고, 상세는 선택한 방문지의 일정 순서를 유지한다."""
    lead = title.split(" · ", 1)[0]
    if lead == "내일 출발":
        lead = "내일"
    elif lead.startswith("출발 "):
        lead = f"{brief.date.month}/{brief.date.day} 출발일"
    places = brief.places
    if not places:
        return lead + " 날씨", render_place_weather(brief), None

    def rank(i: int) -> tuple[bool, bool, tuple[bool, float]]:
        values = [p for _, p in _periods(places[i]) if p]
        return any(p.icon in _HAZARDS for p in values), bool(values), _importance(places[i])

    ranked = sorted(range(len(places)), key=rank, reverse=True)
    heading, body = _push_headline(places[ranked[0]], lead)
    day = brief.date
    weekday = "월화수목금토일"[day.weekday()]
    context = push_label(trip_title, f"{len(places)}곳", 22)
    lines = [f"{day.month}월 {day.day}일 ({weekday}) · {context}", ""]
    selected = ranked[:3]
    for i in sorted(selected):
        place = places[i]
        times = summary(", ".join(place.times), 24)
        name = push_label(place.name, "방문지", 26)
        lines.append(f"{name} · {times}" if times else name)
        lines.append("  ·  ".join(_push_period(s, p) for s, p in _periods(place)))
    if len(places) > len(selected):
        lines.append(f"외 {len(places) - len(selected)}곳은 앱에서 확인하세요.")
    return heading, body, "\n".join(lines)
