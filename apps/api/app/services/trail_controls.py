"""국립공원 탐방로 통제 자료를 상세의 칸과 일정의 표시로 바꾼다.

자료는 공지, 이력, 계획을 모은 것이고 지금의 통제 여부가 아니다. "통제 중"이나 "열림"으로 읽히는 말을 만들지 않고, 출발 전에 공단의
공지를 확인하게 안내한다. 어느 탐방로인지 확인되지 않은 것은 그 탐방로의 것이라고 적지 않는다.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from typing import Any, Final
from uuid import UUID

from app.clients.kor_travel_forest import TrailControl, TrailControls
from app.schemas.place_info import (
    InfoBlock,
    InfoFold,
    InfoLink,
    InfoRow,
    InfoSection,
    SafetySign,
)
from app.services.place_info import (
    TRAIL_CONTROLS,
    Item,
    clean,
    forest_items,
    korean_day,
)

_KNPS_LINK: Final = InfoLink(label="국립공원공단 공지 보기", url="https://www.knps.or.kr/")
#: 한라산은 제주특별자치도가 관리해 공단의 공지에 없다. 관리소는 탐방로마다 지금 갈 수 있는지를 적는다.
_HALLASAN_LINK: Final = InfoLink(
    label="한라산국립공원관리소 안내 보기",
    url="https://www.jeju.go.kr/hallasan/info/info/realtime.htm",
)
UNKNOWN_TRAIL: Final = "어느 탐방로인지 확인하지 못함"
#: 국립공원에 붙은 통제는 구간만 적힌 것이 많다. 공원 전체의 통제로 읽히지 않게 한다.
PART_NOTE: Final = (
    "어느 탐방로인지 확인하지 못한 공지는 적힌 구간의 것이고, 공원 전체를 통제한다는 뜻이 아닙니다."
)
#: 탐방로에 잇지 못해 국립공원에 붙은 것.
PARK_MATCHES: Final = frozenset({"trail_unknown", "park"})
#: 지난 이력을 펼쳤을 때 보이는 줄의 상한. 탐방로 하나에 십 년 치가 붙기도 한다.
PAST_ROWS: Final = 20
_OPEN: Final = ("current", "unknown", "planned")
_HEADS: Final = {
    "current": "아직 끝나지 않았을 수 있음",
    "unknown": "날짜를 알 수 없음",
    "planned": "앞으로의 계획",
}
_SUMMARY: Final = {"current": "끝나지 않았을 수 있음", "unknown": "날짜 모름", "planned": "계획"}
_NOTICE: Final = "공지"


def is_control(notice_group: object) -> bool:
    """forest가 통제가 아니라고 한 것만 뺀다. 모르는 값은 통제로 본다.

    공지의 분류로 가르지 않는다. 분류가 "개방"인 부분 개방 안내는 나머지가 아직 닫혀 있다는 뜻이다.
    """
    return notice_group != "other"


# ── 기간의 말 ─────────────────────────────────────────────────────────────────

_DATE: Final = re.compile(r"(\d{4})-(\d{2})-(\d{2})")


def _dates_in_korean(text: str, today: date) -> str:
    def replace(found: re.Match[str]) -> str:
        try:
            return korean_day(date(*map(int, found.groups())), today)
        except ValueError:
            return found[0]

    return _DATE.sub(replace, text)


def period_line(values: Mapping[str, Any], today: date) -> str:
    """적힌 기간을 그대로 옮긴다. 적혀 있지 않은 것은 적혀 있지 않다고 쓴다."""
    period = clean(values.get("period_text")) or ""
    if values.get("record_type") == _NOTICE:
        posted, *rest = [part.strip() for part in period.split("·")]
        begin, end = (
            next((part.removeprefix(name).strip() for part in rest if part.startswith(name)), None)
            for name in ("적용 시작", "적용 종료")
        )
        if end:
            when = f"{begin or '시작하는 날은 적혀 있지 않음'} ~ {end}"
        elif begin and "~" in begin:
            when = begin
        else:
            when = " · ".join(
                filter(None, (f"{begin}부터" if begin else None, "끝나는 날은 적혀 있지 않음"))
            )
        parts = (_NOTICE, f"{posted} 올림" if posted else None, when)
        return _dates_in_korean(" · ".join(filter(None, parts)), today)
    if not period:
        period = "기간은 적혀 있지 않음"
    year = values.get("reference_year")
    if "이력" in str(values.get("record_type") or "") and year and str(int(year)) not in period:
        # 이력은 달만 적혀 있어 해를 앞에 붙인다.
        period = f"{int(year)}년 {period}"
    return _dates_in_korean(period, today)


def _row(item: Item, today: date, *, on_trail: bool) -> InfoRow:
    """탐방로의 상세에서는 사유가 제목이고, 공원에서는 구간 이름이 제목이다."""
    when = period_line(item.values, today)
    reason = clean(item.values.get("reason"))
    if item.values.get("record_type") == _NOTICE:
        return InfoRow(title=item.name, line=when)
    if on_trail and reason and item.match != "trail_unknown":
        return InfoRow(title=reason, line=when)
    return InfoRow(title=item.name, line=" · ".join(filter(None, (reason, when))))


# ── 상세의 칸 ─────────────────────────────────────────────────────────────────


@dataclass(frozen=True, slots=True)
class _Controls:
    """원천의 순서(지금 것부터)를 지킨다."""

    #: 끝나지 않았을 수 있는 통제. 때를 모르는 것도 든다.
    open: Mapping[str, Sequence[Item]]
    history: Sequence[Item]


def _read(supplements: Iterable[Mapping[str, Any]]) -> _Controls:
    rows = [row for row in supplements if row.get("dataset") == TRAIL_CONTROLS]
    found = forest_items(rows).get(TRAIL_CONTROLS, [])
    # `forest_items`는 이름이 없는 줄을 뺀다. 구분은 줄마다 다시 읽는다.
    groups = [row.get("notice_group") for row in rows if clean(row.get("name"))]
    opened: dict[str, list[Item]] = {timing: [] for timing in _OPEN}
    history: list[Item] = []
    for item, group in zip(found, groups, strict=True):
        if not is_control(group):
            # 개방 공지는 보이지 않는다. 그 뒤의 통제가 접혀 있으면 지금 열린 것으로 읽힌다.
            continue
        if item.timing == "past":
            history.append(item)
        else:
            # 모르는 때는 날짜를 알 수 없는 것으로 본다. 지난 것으로 숨기지 않는다.
            opened[item.timing if item.timing in opened else "unknown"].append(item)
    return _Controls(opened, history)


def _notices(manager: str | None) -> InfoLink:
    """지금 통제하는지 확인할 곳. 관리하는 곳을 적지 않는 옛 forest면 공단이다."""
    return _HALLASAN_LINK if manager == "jeju" else _KNPS_LINK


def _part_note(items: Iterable[Item]) -> str:
    return f"{PART_NOTE} " if any(item.match == "trail_unknown" for item in items) else ""


def _check(manager: str | None, before: str) -> InfoBlock:
    link = _notices(manager)
    where = link.label.removesuffix(" 보기")
    return InfoBlock(
        note=f"{before}지금 통제하는지는 이 자료로 알 수 없습니다. 가기 전에 {where}를 확인하세요.",
        link=link,
    )


def control_section(
    supplements: Iterable[Mapping[str, Any]],
    today: date,
    *,
    on_trail: bool,
    truncated: bool = False,
    manager: str | None = None,
) -> InfoSection | None:
    """탐방로나 국립공원 자신에 붙은 통제 자료. `truncated`면 원천이 오래된 이력을 뺐다."""
    found = _read(supplements)
    count = sum(map(len, found.open.values()))
    history = found.history
    if not count and not history:
        return None
    past = f"지난 이력 {len(history)}건{' 이상' if truncated else ''}"

    def row(item: Item) -> InfoRow:
        shown = _row(item, today, on_trail=on_trail)
        unknown = item.match == "trail_unknown"
        return shown.model_copy(update={"tag": UNKNOWN_TRAIL}) if unknown else shown

    part = _part_note(item for items in found.open.values() for item in items)
    blocks = [_check(manager, part)]
    blocks += [
        InfoBlock(head=f"{_HEADS[timing]} {len(items)}", rows=[row(item) for item in items])
        for timing, items in found.open.items()
        if items
    ]
    if history:
        hidden = f", 최근 {PAST_ROWS}건" if len(history) > PAST_ROWS else ""
        blocks.append(
            InfoBlock(
                fold=InfoFold(
                    title=f"{past}{hidden}",
                    rows=[_row(item, today, on_trail=on_trail) for item in history[:PAST_ROWS]],
                )
            )
        )
    first = next((items[0] for items in found.open.values() if items), None) or history[0]
    blocks.append(InfoBlock(source=first.source))
    if count:
        title = f"탐방로 통제 공지 {count}건"
        summary = " · ".join(
            f"{_SUMMARY[timing]} {len(items)}" for timing, items in found.open.items() if items
        )
        if part:
            summary = f"구간 확인 필요 · {summary}"
    else:
        # 지난 것뿐이면 경고하지 않는다.
        title, summary = "탐방로 통제 이력", past
    return InfoSection(
        id="trail-controls",
        title=title,
        summary=summary,
        tone="warn" if count else "plain",
        blocks=blocks,
    )


def park_section(
    park_name: str,
    supplements: Iterable[Mapping[str, Any]],
    today: date,
    *,
    on_trail: bool,
    manager: str | None = None,
) -> InfoSection | None:
    """어느 탐방로인지 확인되지 않아 공원에만 붙은 공지. 지난 것은 빼고 알린다."""
    found = _read(supplements)
    items = [item for group in found.open.values() for item in group if item.match in PARK_MATCHES]
    if not items:
        return None
    what = "이 길" if on_trail else "이곳에서 오르는 길"
    return InfoSection(
        id="park-controls",
        title=f"{park_name} 공지 {len(items)}건",
        summary=UNKNOWN_TRAIL,
        blocks=[
            InfoBlock(rows=[_row(item, today, on_trail=False) for item in items]),
            InfoBlock(
                note=f"{_part_note(items)}{what}에 해당하는지 알 수 없습니다. 가기 전에 확인하세요.",
                link=_notices(manager),
            ),
            InfoBlock(source=items[0].source),
        ],
    )


# ── 일정의 표시 ───────────────────────────────────────────────────────────────


class OpenControls:
    """끝나지 않았을 수 있는 통제의 전국 목록. 장소 번호로 찾는다."""

    def __init__(self, listed: TrailControls) -> None:
        self._by_trail: dict[UUID, list[TrailControl]] = {}
        self._by_park: dict[UUID, list[TrailControl]] = {}
        #: 어느 탐방로인지 모르거나 공원 전체에 낸 것.
        self._park_wide: dict[UUID, list[TrailControl]] = {}
        for item in listed.items:
            if item.timing == "past" or not is_control(item.notice_group):
                continue
            if item.match != "trail_unknown":
                self._by_trail.setdefault(item.place_id, []).append(item)
            park = item.park_place_id or item.place_id
            self._by_park.setdefault(park, []).append(item)
            # 때를 모르는 것까지 붙이면 그 공원의 모든 길에 늘 표시가 붙는다.
            if item.match in PARK_MATCHES and item.timing != "unknown":
                self._park_wide.setdefault(park, []).append(item)

    def of(self, place_id: UUID, *, is_park: bool) -> Sequence[TrailControl]:
        """탐방로면 그 탐방로의 것, 국립공원이면 공원 안의 모든 것."""
        return (self._by_park if is_park else self._by_trail).get(place_id, ())

    def park_wide(self, park_id: UUID) -> Sequence[TrailControl]:
        """그 공원의 어느 길에나 해당할 수 있는 것."""
        return self._park_wide.get(park_id, ())


def control_sign(
    items: Iterable[TrailControl], visit: date | None, today: date, *, is_park: bool = False
) -> SafetySign | None:
    """가는 날에 해당할 수 있는 통제가 있는가. 날짜를 모르면 해당할 수 있다고 본다.

    국립공원(`is_park`)이면 공원 안 어느 구간의 것이다. 공원 전체의 통제로 읽히지 않게 적는다.
    """
    what, check = ("탐방로 통제", "구간 확인 필요") if is_park else ("통제", "출발 전 확인")
    if visit is not None and visit < today:
        return None
    planned = False
    for item in items:
        if visit is not None and item.ends_on is not None and item.ends_on < visit:
            continue
        if item.timing == "planned":
            started = visit is not None and item.starts_on is not None and item.starts_on <= visit
            planned = planned or started
            continue
        return SafetySign(kind="trail_control", text=f"{what} 공지 있음 · {check}", tone="warn")
    if planned and visit is not None:
        return SafetySign(
            kind="trail_control",
            text=f"{visit.month}월 {visit.day}일 {what} 계획 · {check}",
            tone="warn",
        )
    return None
