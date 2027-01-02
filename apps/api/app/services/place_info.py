"""Map과 kor-travel-forest가 장소에 붙여 준 다른 기관의 자료를 상세 칸으로 바꾼다.

규칙은 `docs/design/new-source-data.md`에 있다.

- 원천의 칸을 그대로 내지 않고 화면에 적을 말로 다듬는다. 값이 없으면 줄을 만들지 않고, 줄이 없으면 칸을 만들지 않는다.
- 여기에 적은 자료만 보인다. 모르는 자료와 모르는 칸은 버린다.
- 자료 하나가 어긋나면 그 칸만 빠진다. 상세는 열린다.
"""

from __future__ import annotations

import logging
import math
import re
from collections import Counter
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any, Final

from pydantic import ValidationError

from app.core.time import KST
from app.schemas.place_info import (
    HeritageZone,
    HeritageZones,
    InfoBar,
    InfoBlock,
    InfoFact,
    InfoFold,
    InfoLink,
    InfoRow,
    InfoSection,
    PlaceArticle,
    PlacePick,
)
from app.schemas.source_place import SourcePlace

logger = logging.getLogger(__name__)

PARK_OVERVIEWS: Final = "knps_park_overviews"
TRAIL_CONTROLS: Final = "knps_trail_controls"
BOUNDARIES: Final = "krheritage_boundaries"
#: 펼친 목록에 바로 보이는 줄. 나머지는 접는다.
ROWS_SHOWN: Final = 3
#: 탐방코스와 구간은 길 하나에 수십 개까지 붙는다.
_LONG_ROWS_SHOWN: Final = 6
_CROWD_DAYS: Final = 7
_WEEKDAYS: Final = "월화수목금토일"


@dataclass(frozen=True, slots=True)
class PlaceInfo:
    picks: list[PlacePick] = field(default_factory=list)
    sections: list[InfoSection] = field(default_factory=list)
    article: PlaceArticle | None = None
    has_heritage_zones: bool = False
    #: 국립공원의 번호(`jirisan`). 주차장 같은 다른 자료를 잇는 데 쓴다.
    park_id: str | None = None


@dataclass(frozen=True, slots=True)
class Item:
    """자료 한 건. 두 원천의 모양을 하나로 맞춘 것이다."""

    name: str
    values: Mapping[str, Any]
    source: str
    url: str | None = None
    match: str | None = None
    timing: str | None = None


type Items = Mapping[str, Sequence[Item]]


# ── 두 원천의 모양 ────────────────────────────────────────────────────────────


def map_items(feature: Mapping[str, Any]) -> dict[str, list[Item]]:
    """Map 상세의 `supplements`. 자료별로 묶여 있다."""
    found: dict[str, list[Item]] = {}
    for group in _rows(feature.get("supplements")):
        key, agency = group.get("dataset_key"), clean(group.get("source_name"))
        if not isinstance(key, str) or not agency:
            continue
        received = _day(group.get("refreshed_at"))
        found[key] = [
            Item(
                name=name,
                values=_mapping(row.get("details")),
                source=source_line(agency, row.get("reference_date"), received),
                url=http_url(row.get("url")),
            )
            for row in _rows(group.get("items"))
            if (name := clean(row.get("title")))
        ]
    return found


def forest_items(supplements: Iterable[Mapping[str, Any]]) -> dict[str, list[Item]]:
    """forest 상세의 `supplements`. 한 줄로 이어져 있다."""
    found: dict[str, list[Item]] = {}
    for row in supplements:
        key, name = row.get("dataset"), clean(row.get("name"))
        if not isinstance(key, str) or not name:
            continue
        values = _mapping(row.get("attributes"))
        found.setdefault(key, []).append(
            Item(
                name=name,
                values=values,
                source=source_line(
                    agency_of(row.get("attribution")),
                    values.get("reference_date") or row.get("reference_date"),
                    _day(row.get("collected_at")),
                ),
                url=http_url(row.get("homepage_url")),
                match=row.get("match"),
                timing=row.get("timing"),
            )
        )
    return found


#: 출처 글은 `국립공원공단 국립공원 조망점`처럼 기관과 자료 이름이 이어져 있다. 화면에는 기관만 적는다.
_AGENCIES: Final = (
    "산림청 국립자연휴양림관리소",
    "산림청",
    "국립공원공단",
    "한국산림복지진흥원",
    "한국수목원정원관리원",
    "기후에너지환경부",
    "한국등산·트레킹지원센터",
)


def agency_of(attribution: object) -> str:
    text = clean(attribution) or ""
    return next((name for name in _AGENCIES if text.startswith(name)), text)


def source_line(agency: str, reference: object, received: date | None) -> str:
    day = _day(reference)
    parts = [f"출처: {agency}" if agency else ""]
    parts.append(
        f"기준일 {day.isoformat()}"
        if day
        else f"받은 날 {received.isoformat()}"
        if received
        else ""
    )
    return " · ".join(filter(None, parts))


# ── 말 다듬기 ─────────────────────────────────────────────────────────────────


def clean(value: object) -> str | None:
    text = value.strip() if isinstance(value, str) else ""
    return text or None


def http_url(value: object) -> str | None:
    text = clean(value)
    return text if text and re.match(r"https?://", text) and len(text) <= 2048 else None


def _rows(value: object) -> list[Mapping[str, Any]]:
    return [row for row in value if isinstance(row, Mapping)] if isinstance(value, list) else []


def _mapping(value: object) -> Mapping[str, Any]:
    return value if isinstance(value, Mapping) else {}


def _day(value: object) -> date | None:
    """날짜나 시각의 글에서 한국 날짜를 읽는다."""
    text = clean(value)
    if not text:
        return None
    try:
        if len(text) == 10:
            return date.fromisoformat(text)
        moment = datetime.fromisoformat(text)
    except ValueError:
        return None
    return moment.astimezone(KST).date() if moment.tzinfo else moment.date()


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float) or not math.isfinite(value):
        return None
    return float(value) if value > 0 else None


def _plain(value: float) -> str:
    return f"{value:,.1f}".removesuffix(".0")


def _unit(value: object, unit: str) -> str | None:
    number = _number(value)
    return f"{_plain(number)}{unit}" if number else None


def won(value: object) -> str | None:
    number = _number(value)
    return f"{int(number):,}원" if number else None


def length(meters: object) -> str | None:
    number = _number(meters)
    if not number:
        return None
    return f"{number / 1000:,.1f}km" if number >= 1000 else f"{round(number):,}m"


def minutes(value: object) -> str | None:
    number = _number(value)
    if not number:
        return None
    hours, rest = divmod(round(number), 60)
    return " ".join(filter(None, (f"{hours}시간" if hours else "", f"{rest}분" if rest else "")))


def korean_day(day: date, today: date) -> str:
    """가까운 날은 해를 빼고, 반년 넘게 떨어진 날은 해를 붙인다."""
    near = abs((day - today).days) <= 180
    return f"{day.month}월 {day.day}일" if near else f"{day.year}년 {day.month}월 {day.day}일"


def _listed(value: object, separators: str = ",/") -> str | None:
    """`전화/방문/공문` → `전화, 방문, 공문`. 뜻이 없는 `기타`는 뺀다."""
    parts = re.split(rf"[{separators}](?![^(]*\))", clean(value) or "")
    return ", ".join(part for p in parts if (part := p.strip()) and part != "기타") or None


def _range(low: object, high: object, unit: str) -> str | None:
    first, last = _number(low), _number(high)
    if first and last and first != last:
        return f"{_plain(first)}~{_plain(last)}{unit}"
    return _unit(first or last, unit)


def _join(*parts: str | None) -> str | None:
    return " · ".join(part for part in parts if part) or None


def facts(values: Mapping[str, str | None]) -> list[InfoFact]:
    return [InfoFact(label=label, value=value) for label, value in values.items() if value]


def _list_block(
    rows: list[InfoRow], *, head: str | None = None, shown: int = ROWS_SHOWN
) -> InfoBlock:
    """앞의 몇 줄만 보이고 나머지는 접는다. 하나만 남으면 접지 않는다."""
    if len(rows) <= shown + 1:
        return InfoBlock(head=head, rows=rows)
    rest = rows[shown:]
    return InfoBlock(
        head=head, rows=rows[:shown], fold=InfoFold(title=f"{len(rest)}곳 더 보기", rows=rest)
    )


def _section(
    key: str, title: str, summary: str | None, blocks: Iterable[InfoBlock], source: str | None
) -> InfoSection | None:
    kept = [block for block in blocks if block.model_dump(exclude_defaults=True, exclude={"head"})]
    shown = [b for b in kept if b.facts or b.text or b.rows or b.days or b.bars or b.fold]
    if not shown:
        return None
    return InfoSection(
        id=key, title=title, summary=summary, blocks=[*kept, InfoBlock(source=source or None)]
    )


# ── Map 자료 ──────────────────────────────────────────────────────────────────


def _good_price(items: Items, _today: date) -> InfoSection | None:
    for item in items.get("datagokr_good_price_stores", ()):
        menus = [
            InfoRow(title=name, aside=won(menu.get("price_krw")))
            for menu in _rows(item.values.get("menus"))
            if (name := clean(menu.get("name")))
        ]
        if not menus:
            continue
        first = menus[0].title + (f" {menus[0].aside}" if menus[0].aside else "")
        return _section(
            "good-price",
            "착한가격업소",
            first + (f" 외 {len(menus) - 1}개" if len(menus) > 1 else ""),
            [
                InfoBlock(rows=menus),
                InfoBlock(note="석 달마다 나오는 목록의 가격입니다. 지금은 다를 수 있습니다."),
            ],
            item.source,
        )
    return None


def _hotel(items: Items, _today: date) -> InfoSection | None:
    for item in items.get("datagokr_barrier_free_hotels", ()):
        if text := clean(item.values.get("accessibility")):
            return _section(
                "hotel",
                "모두의 호텔",
                "무장애 객실 정보",
                [
                    InfoBlock(text=text, facts=facts({"문의": clean(item.values.get("phone"))})),
                    InfoBlock(note="가기 전에 숙소에 확인하세요."),
                ],
                item.source,
            )
    return None


def _crowd(items: Items, today: date) -> InfoSection | None:
    """관광지 집중률 예측. 오늘부터 이레만 보인다."""
    for item in items.get("visitkorea_concentration", ()):
        rates: dict[date, float] = {}
        for row in _rows(item.values.get("forecast")):
            day, rate = _day(row.get("date")), row.get("rate")
            if day and isinstance(rate, int | float) and not isinstance(rate, bool) and rate >= 0:
                rates[day] = min(float(rate), 100.0)
        days = [day for i in range(_CROWD_DAYS) if (day := today + timedelta(days=i)) in rates]
        if len(days) < 2:
            continue
        busy, quiet = max(days, key=rates.__getitem__), min(days, key=rates.__getitem__)
        differs = rates[busy] > rates[quiet]
        bars = [
            InfoBar(
                label=f"{day.month}월 {day.day}일 {_WEEKDAYS[day.weekday()]}",
                value=rates[day],
                mark="가장 붐빔"
                if differs and day == busy
                else "가장 한산"
                if differs and day == quiet
                else None,
                strong=differs and day == busy,
            )
            for day in days
        ]
        span = f"{days[0].month}월 {days[0].day}일~{days[-1].day}일"
        if days[0].month != days[-1].month:
            span = f"{days[0].month}월 {days[0].day}일~{days[-1].month}월 {days[-1].day}일"
        return _section(
            "crowd",
            "붐빔 예상",
            f"{span} 중 {busy.day}일 {_WEEKDAYS[busy.weekday()]}요일이 가장 붐빔"
            if differs
            else span,
            [
                InfoBlock(bars=bars),
                InfoBlock(
                    note="예측입니다. 실제 방문자 수가 아니며 이 장소의 날짜끼리만 견줄 수 있습니다."
                ),
            ],
            item.source,
        )
    return None


def _city_tour(items: Items, _today: date) -> InfoSection | None:
    found = items.get("datagokr_city_tours", ())
    blocks = []
    for item in found:
        get = item.values.get
        hours = " · ".join(filter(None, (clean(get("starts_at")), clean(get("ends_at")))))
        blocks.append(
            InfoBlock(
                head=item.name if len(found) > 1 else None,
                facts=facts(
                    {
                        "타는 곳": clean(get("boarding_place")),
                        "코스": clean(get("course")) or (item.name if len(found) == 1 else None),
                        "다니는 날": clean(get("operation_days")),
                        "첫차·막차": hours or None,
                        "운행 안내": clean(get("operation_info")),
                        "요금": _city_tour_fee(get("charge")),
                        "요금 안내": clean(get("charge_note")),
                        "문의": _join(clean(get("institution")), clean(get("phone"))),
                    }
                ),
                link=InfoLink(label="운영 기관 누리집", url=item.url) if item.url else None,
            )
        )
    if not blocks:
        return None
    first = found[0].values.get
    summary = (
        f"코스 {len(found)}개"
        if len(found) > 1
        else _join(clean(first("boarding_place")), clean(first("operation_days")))
    )
    note = "오래된 자료라 바뀌었을 수 있습니다. 타기 전에 확인하세요."
    return _section(
        "city-tour", "시티투어 타는 곳", summary, [*blocks, InfoBlock(note=note)], found[0].source
    )


def _city_tour_fee(value: object) -> str | None:
    """숫자만 있으면 원을 붙이고, 적힌 글이면 그대로 둔다."""
    text = clean(value)
    if text and re.fullmatch(r"[\d,]+", text):
        amount = int(text.replace(",", "") or 0)
        return f"{amount:,}원" if amount else "무료"
    return text


def _halls(items: Items, _today: date) -> InfoSection | None:
    found = [
        InfoRow(title=item.name, line=text)
        for item in items.get("krheritage_palace_buildings", ())
        if (text := clean(item.values.get("explanation")))
    ]
    if not found:
        return None
    return _section(
        "halls",
        "전각 해설",
        f"{len(found)}곳",
        [_list_block(found)],
        items["krheritage_palace_buildings"][0].source,
    )


def _heritage_zones(items: Items, _today: date) -> InfoSection | None:
    found = items.get(BOUNDARIES, ())
    buffers = {item.values.get("is_buffer") is True for item in found}
    rows = [
        InfoRow(title=title, line=line)
        for is_buffer, title, line in (
            (False, "지정구역", "국가유산으로 지정한 땅 · 빨간 선"),
            (True, "보호구역", "둘레를 지키려고 정한 땅 · 검은 점선"),
        )
        if is_buffer in buffers
    ]
    if not rows:
        return None
    return _section(
        "heritage-zones",
        "국가유산 구역",
        "과 ".join(row.title for row in rows),
        [
            InfoBlock(rows=rows),
            InfoBlock(
                note="지도의 선은 참고용이며 법적 효력이 없습니다. 선이 보이지 않으면 불러오지 못한 것입니다."
            ),
        ],
        found[0].source,
    )


def heritage_zones(rows: Iterable[Mapping[str, Any]]) -> HeritageZones:
    """Map `boundaries`의 항목 → 지도에 그릴 구역. 모양이 어긋난 항목은 뺀다."""
    zones = []
    for row in rows:
        is_buffer = _mapping(row.get("details")).get("is_buffer")
        try:
            zones.append(
                HeritageZone.model_validate(
                    {
                        "title": row.get("title"),
                        "zone": "buffer" if is_buffer is True else "designated",
                        "geometry": row.get("geometry"),
                    }
                )
            )
        except ValidationError:
            logger.warning("place_info.zone_dropped")
    return HeritageZones(zones=zones)


def _article(items: Items) -> PlaceArticle | None:
    for item in items.get("enckc_articles", ()):
        get = item.values.get
        if text := clean(get("summary")) or clean(get("definition")):
            kind = (clean(get("type")) or "").rsplit("/", 1)[-1]
            return PlaceArticle(
                headword=item.name,
                meta=_join(*dict.fromkeys((clean(get("field")), kind, clean(get("era"))))),
                text=text,
                url=item.url,
                citation=clean(get("citation")) or f"{item.name}, 『한국민족문화대백과사전』",
            )
    return None


# ── forest 자료 ───────────────────────────────────────────────────────────────


def _courses(items: Items, _today: date) -> InfoSection | None:
    courses = [
        InfoRow(
            title=item.name,
            aside=_unit(item.values.get("distance_km"), "km"),
            line=_join(
                clean(item.values.get("difficulty")),
                " ".join(
                    filter(
                        None,
                        (
                            clean(item.values.get("distance_type")),
                            minutes(item.values.get("duration_minutes")),
                        ),
                    )
                ),
                clean(item.values.get("transport")),
            ),
        )
        for item in items.get("knps_visit_courses", ())
    ]
    parts = [
        InfoRow(
            title=item.name,
            aside=length((_number(item.values.get("length_km")) or 0) * 1000),
            line=f"길 폭 {width}"
            if (
                width := _range(item.values.get("width_min_m"), item.values.get("width_max_m"), "m")
            )
            else None,
        )
        for item in items.get("knps_trail_sections", ())
    ]
    summary = _join(
        f"탐방코스 {len(courses)}개" if courses else None, f"구간 {len(parts)}개" if parts else None
    )
    first = next(
        (
            found[0]
            for key in ("knps_visit_courses", "knps_trail_sections")
            if (found := items.get(key))
        ),
        None,
    )
    return _section(
        "courses",
        "코스·길",
        summary,
        [
            _list_block(courses, head="탐방코스", shown=_LONG_ROWS_SHOWN),
            _list_block(parts, head="구간", shown=_LONG_ROWS_SHOWN),
        ],
        first.source if first else None,
    )


def _trail_grade(items: Items, _today: date) -> InfoSection | None:
    """국가숲길 이용등급. 등급의 뜻이 자료에 없어 숫자만 적는다."""

    def grades(value: object) -> str | None:
        pairs = sorted(_mapping(value).items())
        return ", ".join(f"{grade}등급 {text}" for grade, m in pairs if (text := length(m))) or None

    for item in items.get("krforest_trail_grades", ())[:1]:
        get = item.values.get
        slope = _unit(get("max_section_average_slope_percent"), "%")
        return _section(
            "trail-grade",
            "산길 이용등급",
            length(get("length_meters")),
            [
                InfoBlock(
                    facts=facts(
                        {
                            "길이": length(get("length_meters")),
                            "오르막": grades(get("uphill_grade_meters")),
                            "내리막": grades(get("downhill_grade_meters")),
                            "가파르기": f"가장 가파른 구간의 평균 {slope}" if slope else None,
                            "해발": _range(get("min_altitude_m"), get("max_altitude_m"), "m"),
                            "길 폭": f"가장 좁은 곳 {width}"
                            if (width := _unit(get("min_width_m"), "m"))
                            else None,
                        }
                    )
                ),
                InfoBlock(note="등급의 뜻은 자료에 적혀 있지 않아 숫자만 보여 줍니다."),
            ],
            item.source,
        )
    return None


def _rooms(facilities: object) -> list[InfoRow]:
    """방마다 한 줄이면 수십 줄이다. 넓이와 요금이 같은 것끼리 묶는다. 회의실 같은 부대시설은 뺀다."""
    kinds = {"숙박": "객실", "야영": "야영 자리"}
    fees = ("off_season_weekday_fee", "peak_weekday_fee", "peak_weekend_fee")
    groups: Counter[tuple[str, str, float, float, float]] = Counter()
    for room in _rows(facilities):
        if (kind := room.get("type")) in kinds:
            low, peak, weekend = (_number(room.get(fee)) or 0.0 for fee in fees)
            area = re.sub(r"m2$", "m²", clean(room.get("area")) or "")
            groups[(str(kind), area, low, peak, weekend)] += 1
    rows = []
    order = list(kinds)
    for (kind, area, low, peak, weekend), count in sorted(
        groups.items(), key=lambda group: (order.index(group[0][0]), group[0][2:], group[0][1])
    ):
        high = won(max(peak, weekend))
        rows.append(
            InfoRow(
                title=f"{kinds[kind]} {area}"
                if re.fullmatch(r"[1-9][\d.]*m²", area)
                else kinds[kind],
                aside=f"{count}곳",
                line=_join(
                    f"비수기 주중 {fee}" if (fee := won(low)) else None,
                    f"성수기 {high}" if high else None,
                ),
            )
        )
    return rows


def _lottery(items: Sequence[Item], today: date) -> str | None:
    """아직 신청할 수 있는 주말 추첨. 지난 것은 적지 않는다."""
    for item in items:
        for policy in sorted(
            _rows(item.values.get("policies")), key=lambda row: str(row.get("apply_from"))
        ):
            begin, end, use = (_day(policy.get(k)) for k in ("apply_from", "apply_to", "use_from"))
            if "주말 추첨" in str(policy.get("name")) and begin and end and use and end >= today:
                span = f"{korean_day(begin, today)}~{korean_day(end, today)}"
                return f"{use.month}월 이용분 주말 추첨은 {span} 신청"
    return None


def _stays(items: Items, today: date) -> InfoSection | None:
    """휴양림의 객실과 국립공원 야영장의 자리."""
    for item in items.get("knps_reservation_units", ())[:1]:
        rows = [
            InfoRow(
                title=name,
                aside=f"{int(count)}자리" if (count := _number(unit.get("count"))) else None,
                line=_join(
                    f"{int(people)}명 기준" if (people := _number(unit.get("capacity"))) else None,
                    f"주중 {fee}" if (fee := won(unit.get("weekday_fee"))) else None,
                    f"성수기 {fee}" if (fee := won(unit.get("peak_fee"))) else None,
                ),
            )
            for unit in _rows(item.values.get("units"))
            if (name := clean(unit.get("type")))
        ]

        def notes(key: str, item: Item = item) -> str | None:
            values = item.values.get(key)
            lines = [clean(v) for v in values] if isinstance(values, list) else []
            return "\n".join(filter(None, lines)) or None

        return _section(
            "stays",
            "자리·요금",
            _join(*(f"{row.title} {row.aside}" for row in rows[:2] if row.aside)),
            [
                _list_block(rows, shown=_LONG_ROWS_SHOWN),
                InfoBlock(
                    facts=facts(
                        {
                            "입실·퇴실": notes("check_in_out"),
                            "시설": notes("amenities"),
                            "이용 조건": notes("conditions"),
                        }
                    )
                ),
                InfoBlock(
                    note="요금은 기준일의 값입니다. 빈자리와 지금 요금은 국립공원 예약시스템에서 확인하세요."
                ),
            ],
            item.source,
        )
    details = items.get("krforest_recreation_details", ())
    by_type = {item.values.get("detail_type"): item for item in details}
    rooms, about = by_type.get("facilities"), by_type.get("introduction")
    policies = [
        item for item in details if item.values.get("detail_type") == "reservation_policies"
    ]
    rows = _rooms(rooms.values.get("facilities")) if rooms else []
    first = rooms or about or next(iter(policies), None)
    if first is None:
        return None
    return _section(
        "stays",
        "객실·요금",
        _join(*(f"{row.title} {row.aside}" for row in rows[:2])),
        [
            _list_block(rows, head="객실과 야영장", shown=_LONG_ROWS_SHOWN),
            InfoBlock(
                facts=facts(
                    {
                        "운영 시간": clean(about.values.get("opening_hours")) if about else None,
                        "예약": _lottery(policies, today),
                    }
                )
            ),
            InfoBlock(
                note="요금은 기준일의 값이라 지금과 다를 수 있습니다. 예약은 숲나들e에서 확인하세요."
            ),
        ],
        first.source,
    )


def _park_facilities(items: Items, _today: date) -> InfoSection | None:
    stays = items.get("knps_camp_shelters", ())
    offices = items.get("knps_visitor_offices", ())

    def size(item: Item) -> str | None:
        number, unit = _number(item.values.get("capacity")), clean(item.values.get("capacity_unit"))
        return f"{int(number):,}{unit or '명'}" if number else None

    rows = [
        InfoRow(title=item.name, aside=size(item), line=_other_word(item, "facility_type"))
        for item in stays
    ]
    rows += [InfoRow(title=item.name) for item in offices]
    counts = Counter(
        "야영장" if "야영" in f"{item.values.get('facility_type')}{item.name}" else "대피소"
        for item in stays
    )
    summary = _join(
        *(f"{name} {counts[name]}곳" for name in ("대피소", "야영장") if counts[name]),
        f"안내소 {len(offices)}곳" if offices else None,
    )
    first = next(iter((*stays, *offices)), None)
    return _section(
        "park-facilities",
        "대피소·야영장·안내소",
        summary,
        [_list_block(rows, shown=_LONG_ROWS_SHOWN)],
        first.source if first else None,
    )


def _other_word(item: Item, key: str) -> str | None:
    """이름에 이미 든 말은 되풀이하지 않는다."""
    text = clean(item.values.get(key))
    return text if text and text not in item.name else None


def _open_days(value: object) -> str | None:
    """`월요일,…,일요일,기타,월요일은 11월~2월 한시적 개관` → `매일, 월요일은 11월~2월 한시적 개관`"""
    parts = (_listed(value, ",") or "").split(", ")
    days = [part[0] for part in parts if re.fullmatch("[월화수목금토일]요일", part)]
    notes = [part for part in parts if part and not re.fullmatch("[월화수목금토일]요일", part)]
    return ", ".join([*(["매일"] if len(set(days)) == 7 else days), *notes]) or None


def _arboretum(items: Items, today: date) -> InfoSection | None:
    """수목원의 관람 안내."""
    for item in items.get("krforest_arboretum_details", ())[:1]:
        get = item.values.get
        people = (
            ("어른", "adult_fee"),
            ("청소년", "teen_fee"),
            ("어린이", "child_fee"),
            ("장애인", "disabled_fee"),
        )
        fee = (
            "무료"
            if get("fee_charged") is False
            else ", ".join(f"{who} {text}" for who, key in people if (text := won(get(key))))
        )
        plants = _mapping(get("seasonal_plants"))
        season = {12: "winter", 1: "winter", 2: "winter", 3: "spring", 4: "spring", 5: "spring"}
        season |= {6: "summer", 7: "summer", 8: "summer"}
        now = season.get(today.month, "autumn")
        words = {"spring": "봄", "summer": "여름", "autumn": "가을", "winter": "겨울"}
        plant = clean(plants.get(now))
        allowed = {True: "함께 갈 수 있음", False: "함께 갈 수 없음"}
        pets = get("pets_allowed")
        closed = _listed(get("closed_days"), ",")
        return _section(
            "arboretum",
            "관람 안내",
            _join(fee or None, f"{closed} 쉼" if closed else None),
            [
                InfoBlock(
                    facts=facts(
                        {
                            "관람료": fee or None,
                            "요금 안내": clean(get("fee_note")),
                            "여는 날": _open_days(get("open_days")),
                            "쉬는 날": closed,
                            "제철 식물": f"{words[now]}, {plant}" if plant else None,
                            "체험": _listed(get("programs"), ","),
                            "반려동물": allowed[pets] if isinstance(pets, bool) else None,
                            "안내견": allowed[True] if get("guide_dogs_allowed") is True else None,
                        }
                    )
                ),
                InfoBlock(note="요금과 쉬는 날은 기준일의 값이라 바뀌었을 수 있습니다."),
            ],
            item.source,
        )
    return None


def _healing(items: Items, _today: date) -> InfoSection | None:
    for item in items.get("krforest_healing_forests", ())[:1]:
        how = _listed(item.values.get("how_to_join"))
        return _section(
            "healing",
            "치유의숲 프로그램",
            f"{how} 예약" if how else None,
            [
                InfoBlock(
                    facts=facts({"참여 방법": how, "운영": clean(item.values.get("manager_type"))})
                )
            ],
            item.source,
        )
    return None


def _mountain(items: Items, _today: date) -> InfoSection | None:
    """산의 소개. 100대 명산 자료가 있으면 그것을, 없으면 산 정보를 쓴다."""
    for key in ("krforest_top_mountains", "krforest_mountain_infos"):
        for item in items.get(key, ())[:1]:
            get = item.values.get
            height = _unit(get("height_m"), "m")
            regions = get("regions")
            where = (
                ", ".join(filter(None, map(clean, regions))) if isinstance(regions, list) else ""
            )
            # 등산 코스와 버스 편 글은 오래돼 적지 않는다(forest 공개 지도와 같다).
            if section := _section(
                "mountain",
                "산 이야기",
                _join(f"높이 {height}" if height else None, where or None),
                [
                    InfoBlock(text=clean(get("overview")) or clean(get("introduction"))),
                    InfoBlock(
                        facts=facts({"높이": height, "뽑힌 이유": clean(get("selection_reason"))})
                    ),
                ],
                item.source,
            ):
                return section
    return None


def _park(items: Items, _today: date) -> InfoSection | None:
    for item in items.get(PARK_OVERVIEWS, ())[:1]:
        get = item.values.get
        area, opened = _unit(get("area_km2"), "km²"), _day(get("designated_on"))
        order, visitors = _number(get("designation_order")), _number(get("annual_visitors"))
        year, regions = _number(get("visitor_year")), get("regions")

        def month(key: str, item: Item = item) -> str | None:
            value = _number(item.values.get(key))
            return f"{int(value)}월" if value and value <= 12 else None

        return _section(
            "park",
            "공원 정보",
            _join(f"{opened.year}년 지정" if opened else None, area),
            [
                InfoBlock(
                    facts=facts(
                        {
                            "넓이": area,
                            "지정": f"{opened.year}년 {opened.month}월 {opened.day}일"
                            + (f", {int(order)}번째" if order else "")
                            if opened
                            else None,
                            "지역": ", ".join(filter(None, map(clean, regions)))
                            if isinstance(regions, list)
                            else None,
                            "탐방로": _unit(get("trail_km"), "km"),
                            "찾은 사람": (f"{int(year)}년 " if year else "")
                            + f"{int(visitors):,}명"
                            if visitors
                            else None,
                            "붐비는 달": month("peak_month"),
                            "한산한 달": month("quiet_month"),
                        }
                    )
                )
            ],
            item.source,
        )
    return None


# ── 숲·산 장소 자신의 값 ──────────────────────────────────────────────────────

_DIRECTIONS: Final = ("북쪽", "북동쪽", "동쪽", "남동쪽", "남쪽", "남서쪽", "서쪽", "북서쪽")


def _direction(azimuth: object) -> str | None:
    if isinstance(azimuth, bool) or not isinstance(azimuth, int | float):
        return None
    return _DIRECTIONS[round(azimuth / 45) % 8] if 0 <= azimuth <= 360 else None


def _months(value: object) -> str | None:
    """`2025-03~2025-11` → `2025년 3월~11월`. 모르는 모양은 그대로 둔다."""
    text = clean(value)
    found = re.fullmatch(r"(\d{4})-(\d{2})~(\d{4})-(\d{2})", text or "")
    if not found:
        return text
    begin, first, end, last = map(int, found.groups())
    return f"{begin}년 {first}월~" + (f"{last}월" if begin == end else f"{end}년 {last}월")


def _year(value: object) -> str | None:
    number = _number(value)
    return f"{int(number)}년" if number else None


_OWN: Final[Mapping[str, Callable[[Mapping[str, Any]], dict[str, str | None]]]] = {
    "knps_scenic_resources": lambda v: {
        "종류": clean(v.get("resource_type")),
        "국립공원 100경": "선정" if v.get("top_100_scenery") else None,
    },
    "knps_viewpoints": lambda v: {
        "높이": _unit(v.get("elevation"), "m"),
        "보는 방향": _direction(v.get("view_azimuth")),
    },
    "krforest_gardens": lambda v: {
        "종류": clean(v.get("garden_type")),
        "운영 시간": clean(v.get("opening_hours")),
        "입장료": clean(v.get("fee_note")),
        "좋은 때": clean(v.get("best_season")),
        "정원": clean(v.get("theme_gardens")),
        "주차": clean(v.get("parking")),
        "먹을 곳": clean(v.get("food")),
        "운영": clean(v.get("operator")),
    },
    "krforest_kid_forests": lambda v: {
        "여는 때": _months(v.get("operating_period")),
        "참여 방법": _listed(v.get("how_to_join")),
    },
    "krforest_renowned_forests": lambda v: {
        "선정": _year(v.get("selected_year")),
        "종류": clean(v.get("forest_type")),
        "나무": clean(v.get("main_species")),
        "넓이": _unit(v.get("area_hectares"), "ha"),
        "관리": clean(v.get("manager")),
        "차로 갈 때": clean(v.get("navigation_address")),
    },
    "krforest_barrier_free_trails": lambda v: {
        "길이": length(v.get("length_meters")),
        "만든 해": _year(v.get("built_year")),
        "관리": clean(v.get("manager")),
    },
    "krmount_trail_facilities": lambda v: {
        "산길": clean(v.get("trail_name")),
        "설명": clean(v.get("description")),
    },
}


def _about(place: SourcePlace | None) -> InfoSection | None:
    """새로 넣은 숲 장소 자신의 값. 다른 칸이 이미 보이는 값은 적지 않는다."""
    if place is None or (read := _OWN.get(place.dataset)) is None:
        return None
    found = facts(read(place.attributes))
    return _section(
        "about",
        "장소 정보",
        _join(*(f"{fact.label} {fact.value}" for fact in found[:2] if len(fact.value) <= 20)),
        [InfoBlock(facts=found)],
        source_line(agency_of(place.attribution), place.reference_date, None),
    )


def _picks(items: Items, place: SourcePlace | None) -> list[PlacePick]:
    found = []
    if place is not None and place.dataset == "krmount_peaks":
        # 이 자료가 곧 100대 명산의 봉우리다.
        day = _day(place.reference_date)
        line = _join("산림청 선정", f"기준일 {day.isoformat()}" if day else None)
        found.append(PlacePick(title="100대 명산", line=line or "산림청 선정"))
    for item in items.get("datagokr_century_stores", ())[:1]:
        agency, _, rest = item.source.removeprefix("출처: ").partition(" · ")
        found.append(PlacePick(title="백년가게", line=_join(f"{agency} 선정", rest) or agency))
    return found


#: 칸의 순서가 화면의 순서다(`docs/design/new-source-data.md`).
_SECTIONS: Final[tuple[Callable[[Items, date], InfoSection | None], ...]] = (
    _good_price,
    _courses,
    _trail_grade,
    _stays,
    _park_facilities,
    _arboretum,
    _healing,
    _hotel,
    _crowd,
    _city_tour,
    _halls,
    _mountain,
    _park,
    _heritage_zones,
)


def build_place_info(
    features: Iterable[Mapping[str, Any]],
    *,
    place: SourcePlace | None = None,
    supplements: Iterable[Mapping[str, Any]] = (),
    today: date,
) -> PlaceInfo:
    """Map 상세(같은 곳의 다른 자료도 함께)와 forest 상세에 붙은 자료 → 상세의 칸."""
    items: dict[str, list[Item]] = {}
    for found in (*map(map_items, features), forest_items(supplements)):
        for key, rows in found.items():
            items.setdefault(key, rows)
    sections = []
    for build in (lambda _items, _today: _about(place), *_SECTIONS):
        try:
            section = build(items, today)
        except (ValueError, TypeError, KeyError) as exc:
            logger.warning("place_info.section_failed", extra={"failure_type": type(exc).__name__})
            continue
        if section is not None:
            sections.append(section)
    park = next((item.values for item in items.get(PARK_OVERVIEWS, ())), {})
    return PlaceInfo(
        picks=_picks(items, place),
        sections=sections,
        article=_article(items),
        has_heritage_zones=any(section.id == "heritage-zones" for section in sections),
        park_id=clean(park.get("park_id")),
    )
