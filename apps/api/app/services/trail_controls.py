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

NOTICES_URL: Final = "https://www.knps.or.kr/"
CHECK_NOTE: Final = (
    "지금 통제하는지는 이 자료로 알 수 없습니다. 가기 전에 국립공원공단 공지를 확인하세요."
)
UNKNOWN_TRAIL: Final = "어느 탐방로인지 확인하지 못함"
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


def is_control(notice_group: str | None, record_type: object, category: object) -> bool:
    """통제가 아닌 공지(개방 안내)를 통제로 세지 않는다. `notice_group`이 없는 옛 forest는 공지의 종류로 가른다."""
    if notice_group is not None:
        return notice_group == "control"
    return not (record_type == _NOTICE and category == "개방")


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
        opening = values.get("category") == "개방"
        if end:
            when = f"{begin or '시작하는 날은 적혀 있지 않음'} ~ {end}"
        elif begin and "~" in begin:
            when = begin
        else:
            when = " · ".join(
                filter(
                    None,
                    (
                        f"{begin}부터" if begin else None,
                        None if opening else "끝나는 날은 적혀 있지 않음",
                    ),
                )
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
    """통제와 그 밖의 공지. 원천의 순서(지금 것부터)를 지킨다."""

    controls: tuple[Item, ...]
    others: tuple[Item, ...]

    def timed(self, timing: str) -> list[Item]:
        # 모르는 때는 날짜를 알 수 없는 것으로 본다. 지난 것으로 숨기지 않는다.
        known = (*_OPEN, "past")
        return [
            item
            for item in self.controls
            if (item.timing if item.timing in known else "unknown") == timing
        ]


def _read(supplements: Iterable[Mapping[str, Any]]) -> _Controls:
    rows = [row for row in supplements if row.get("dataset") == TRAIL_CONTROLS]
    found = forest_items(rows).get(TRAIL_CONTROLS, [])
    # `forest_items`는 이름이 없는 줄을 뺀다. 구분은 줄마다 다시 읽는다.
    groups = [row.get("notice_group") for row in rows if clean(row.get("name"))]
    controls: list[Item] = []
    others: list[Item] = []
    for item, group in zip(found, groups, strict=True):
        control = is_control(
            group if isinstance(group, str) else None,
            item.values.get("record_type"),
            item.values.get("category"),
        )
        (controls if control else others).append(item)
    return _Controls(tuple(controls), tuple(others))


def _link() -> InfoBlock:
    return InfoBlock(
        note=CHECK_NOTE, link=InfoLink(label="국립공원공단 공지 보기", url=NOTICES_URL)
    )


def control_section(
    supplements: Iterable[Mapping[str, Any]], today: date, *, on_trail: bool
) -> InfoSection | None:
    """탐방로나 국립공원 자신에 붙은 통제 자료."""
    found = _read(supplements)
    open_items = {timing: found.timed(timing) for timing in _OPEN}
    past = found.timed("past")
    others = [item for item in found.others if item.timing != "past"]
    count = sum(map(len, open_items.values()))
    if not count and not past and not others:
        return None

    def row(item: Item) -> InfoRow:
        shown = _row(item, today, on_trail=on_trail)
        unknown = item.match == "trail_unknown"
        return shown.model_copy(update={"tag": UNKNOWN_TRAIL}) if unknown else shown

    blocks = [_link()]
    blocks += [
        InfoBlock(head=f"{_HEADS[timing]} {len(items)}", rows=[row(item) for item in items])
        for timing, items in open_items.items()
        if items
    ]
    if others:
        blocks.append(
            InfoBlock(head=f"그 밖의 공지 {len(others)}", rows=[row(item) for item in others])
        )
    if past:
        shown = [_row(item, today, on_trail=on_trail) for item in past[:PAST_ROWS]]
        hidden = f", 최근 {PAST_ROWS}건" if len(past) > PAST_ROWS else ""
        blocks.append(
            InfoBlock(fold=InfoFold(title=f"지난 이력 {len(past)}건{hidden}", rows=shown))
        )
    blocks.append(InfoBlock(source=(*found.controls, *found.others)[0].source))
    if count:
        summary = " · ".join(
            f"{_SUMMARY[timing]} {len(items)}" for timing, items in open_items.items() if items
        )
        title = f"탐방로 통제 공지 {count}건"
    else:
        # 지난 것뿐이면 경고하지 않는다.
        title = "탐방로 통제 이력" if past else "탐방로 공지"
        summary = f"지난 이력 {len(past)}건" if past else f"{len(others)}건"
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
) -> InfoSection | None:
    """어느 탐방로인지 확인되지 않아 공원에만 붙은 공지. 지난 것은 빼고 알린다."""
    found = _read(supplements)
    items = [
        item
        for timing in _OPEN
        for item in found.timed(timing)
        if item.match in ("trail_unknown", "park")
    ]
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
                note=f"{what}에 해당하는지 알 수 없습니다. 가기 전에 확인하세요.",
                link=InfoLink(label="국립공원공단 공지 보기", url=NOTICES_URL),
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
        for item in listed.items:
            if item.timing == "past" or not is_control(
                item.notice_group, item.record_type, item.category
            ):
                continue
            if item.match != "trail_unknown":
                self._by_trail.setdefault(item.place_id, []).append(item)
            self._by_park.setdefault(item.park_place_id or item.place_id, []).append(item)

    def of(self, place_id: UUID, *, is_park: bool) -> Sequence[TrailControl]:
        """탐방로면 그 탐방로의 것, 국립공원이면 공원 안의 모든 것."""
        return (self._by_park if is_park else self._by_trail).get(place_id, ())


def control_sign(
    items: Iterable[TrailControl], visit: date | None, today: date
) -> SafetySign | None:
    """가는 날에 해당할 수 있는 통제가 있는가. 날짜를 모르면 해당할 수 있다고 본다."""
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
        return SafetySign(kind="trail_control", text="통제 공지 있음 · 출발 전 확인", tone="warn")
    if planned and visit is not None:
        return SafetySign(
            kind="trail_control",
            text=f"{visit.month}월 {visit.day}일 통제 계획 · 출발 전 확인",
            tone="warn",
        )
    return None
