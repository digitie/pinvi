"""Map `FeatureOpeningHours`(Google Places 호환 영업시간) → 사람이 읽는 요일별 줄.

장소 영업 정보 저장(`poi_place_details`)과 지도 feature 상세 카드(`feature_detail`)가 같은 규칙을 쓴다 —
같은 영업시간이 화면마다 다르게 보이지 않게 한 곳에 둔다.

형식: `day` 0=일요일 ~ 6=토요일, `time` "HHMM", `periods[]`는 open/close 쌍, 24시간 연중무휴는 open(day=0,
"0000") 하나에 close 없음. `weekday_text`가 있으면 그대로 쓴다.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from zoneinfo import ZoneInfo

from kortravelcommon.opening_hours import (
    FeatureOpeningHours,
    OpeningHours,
    OpeningPeriod,
    OpeningTime,
    decode_hours,
    today_summary,
    weekly_rows,
)
from pydantic import ValidationError

from app.schemas.feature import PlaceHoursSummary

WEEKDAYS = ("일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일")
# 표시는 월요일부터.
DISPLAY_ORDER = (1, 2, 3, 4, 5, 6, 0)


def _decode(value: Any) -> FeatureOpeningHours | None:
    if not isinstance(value, dict):
        return None
    try:
        return decode_hours(value)
    except ValidationError:
        # 이전 Map 응답에는 종료 시각이 빠진 구간도 있다. 현재 상태는 추정하지 않는다.
        return None


def hours_summary(value: Any, at: datetime | None = None) -> PlaceHoursSummary | None:
    """저장된 주간 표시와 별개로, 해당 요청의 현지 시점에만 유효한 안내를 만든다."""
    hours = _decode(value)
    if hours is None:
        return None
    groups = isinstance(hours, OpeningHours) and hours.day_groups is not None
    originals = _originals(hours)
    if not (
        hours.periods
        or hours.special_days
        or groups
        or (isinstance(hours, OpeningHours) and hours.source_text)
    ):
        return None
    local = (at or datetime.now(UTC)).astimezone(ZoneInfo(hours.timezone))
    today = today_summary(hours, local)
    exceptions = []
    for day in sorted(hours.special_days, key=lambda item: item.date):
        if day.date >= local.date():
            instant = datetime.combine(day.date, local.timetz())
            text = today_summary(hours, instant)["text"]
            exceptions.append(f"{day.date}: {text}")
    return PlaceHoursSummary(
        as_of_ms=int(local.timestamp()) // 60 * 60_000,
        as_of=local.strftime("%Y-%m-%d %H:%M"),
        status=today["status"],
        text=today["text"],
        carry_until=today["carry_until"],
        week=[f"{r['label']}: {r['text']}" for r in weekly_rows(hours)]
        if hours.periods or groups
        else [],
        exceptions=exceptions,
        source_text=originals,
    )


def _originals(hours: FeatureOpeningHours) -> list[str]:
    lines = list(hours.weekday_text)
    if isinstance(hours, OpeningHours):
        if hours.source_text and hours.source_text.strip():
            lines.append(hours.source_text)
        group = hours.day_groups
        if group:
            # 한쪽 시각만 있으면 주간 표는 미확정으로 두고 받은 쪽만 원문에 남긴다.
            for label, start, end in (
                ("평일", group.weekday_open, group.weekday_close),
                ("토요일", group.saturday_open, group.saturday_close),
            ):
                opened, closed = (start or "").strip(), (end or "").strip()
                if bool(opened) != bool(closed):
                    lines.append(f"{label}: {opened}~{closed}")
            # 공휴일은 일요일에 대입하지 않고 공급자가 준 시각만 원문에 보인다.
            if group.holiday_open or group.holiday_close:
                lines.append(f"공휴일: {group.holiday_open or ''}~{group.holiday_close or ''}")
    return lines


def _hhmm(value: Any) -> str | None:
    if not isinstance(value, str) or len(value) != 4 or not value.isdigit():
        return None
    return f"{value[:2]}:{value[2:]}"


def _period_bounds(period: Any) -> tuple[int, str, str | None] | None:
    if not isinstance(period, dict):
        return None
    opening = period.get("open")
    if not isinstance(opening, dict):
        return None
    day = opening.get("day")
    start = _hhmm(opening.get("time"))
    if not isinstance(day, int) or not 0 <= day <= 6 or start is None:
        return None
    closing = period.get("close")
    end = _hhmm(closing.get("time")) if isinstance(closing, dict) else None
    return day, start, end


def _is_always_open(periods: list[Any]) -> bool:
    """Google Places 규칙: open(day=0, 0000) + close 없음 하나 = 24시간 연중무휴."""
    if len(periods) != 1 or not isinstance(periods[0], dict):
        return False
    bounds = _period_bounds(periods[0])
    return bounds is not None and bounds[:2] == (0, "00:00") and periods[0].get("close") is None


def _legacy_hours(hours: dict[str, Any], *, fuel: bool) -> tuple[list[str], set[int] | None]:
    """`FeatureOpeningHours` → (요일별 표시 줄, 쉬는 요일 집합 또는 판단 불가 None)."""
    weekday_text = [
        line.strip()
        for line in (hours["weekday_text"] if isinstance(hours.get("weekday_text"), list) else [])
        if isinstance(line, str) and line.strip()
    ]
    periods = hours.get("periods")
    periods = periods if isinstance(periods, list) else []
    if fuel and _is_always_open(periods):
        return weekday_text or ["매일 24시간 영업"], set()
    by_day: dict[int, list[str]] = {}
    for period in periods:
        if not fuel and isinstance(period, dict):
            # 끊긴 구간은 유효한 시작 시각만 남긴다. 잘못된 시각은 출력하지 않는다.
            try:
                OpeningTime.model_validate(period.get("open"))
                if period.get("close") is not None:
                    OpeningPeriod.model_validate(period)
            except ValidationError:
                continue
        bounds = _period_bounds(period)
        if bounds is None:
            continue
        day, start, end = bounds
        by_day.setdefault(day, []).append(f"{start}~{end}" if end else f"{start}~")
    if not fuel:
        # 검증에 실패한 옛 응답은 빈 요일을 휴무로 확정하지 않는다.
        if weekday_text or not by_day:
            return weekday_text, None
        return [
            f"{WEEKDAYS[d]}: {', '.join(by_day.get(d, ['정보 없음']))}" for d in DISPLAY_ORDER
        ], None
    closed = {day for day in range(7) if day not in by_day} if by_day else None
    if weekday_text:
        return weekday_text, closed
    lines = [
        f"{WEEKDAYS[day]}: {', '.join(by_day[day]) if day in by_day else '휴무'}"
        for day in DISPLAY_ORDER
    ]
    return (lines if by_day else []), closed


def hours_from_structured(
    hours: dict[str, Any], *, fuel: bool = False
) -> tuple[list[str], set[int] | None]:
    """주간 일정은 예외일과 독립적으로 검증한다. 주유소는 기존 표시를 유지한다."""
    if fuel:
        return _legacy_hours(hours, fuel=True)
    parsed = _decode({**hours, "special_days": []})
    if parsed is None:
        lines, _ = _legacy_hours(hours, fuel=False)
        note = hours.get("source_text")
        if isinstance(note, str) and note.strip():
            lines.append(note)
        return lines, None
    originals = _originals(parsed)
    groups = isinstance(parsed, OpeningHours) and parsed.day_groups is not None
    if not parsed.periods and not groups:
        return originals, None
    rows = weekly_rows(parsed)
    lines = [f"{row['label']}: {row['text']}" for row in rows]
    if groups:
        return lines + originals, None
    if len(parsed.periods) == 1 and parsed.periods[0].close is None:
        lines = ["매일 24시간 영업"]
    if parsed.weekday_text:
        lines = originals
    else:
        lines.extend(originals)
    if isinstance(parsed, OpeningHours) and parsed.partial:
        return lines, None
    return lines, {row["day"] for row in rows if row["text"] == "휴무"}


def opening_hours_text(hours: Any, *, fuel: bool = False) -> str | None:
    """구조화 영업시간(또는 문자열) → 줄바꿈으로 이은 표시 문자열. 줄 것이 없으면 None."""
    if isinstance(hours, str):
        return hours.strip() or None
    if not isinstance(hours, dict):
        return None
    lines, _closed = hours_from_structured(hours, fuel=fuel)
    return "\n".join(lines) or None
