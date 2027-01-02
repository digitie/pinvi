"""시군구의 산불위험예보(weather가 국립산림과학원에서 받은 것)를 읽고 잠깐 기억한다.

예보이고 시군구 전체의 값이다. 산에 들어갈 수 있는지를 말하지 않는다.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from enum import Enum
from typing import Final

from app.clients.kor_travel_weather import (
    KorTravelWeatherClient,
    KorTravelWeatherError,
    KorTravelWeatherNotFound,
)
from app.clients.weather_wildfire import RiskClass, WildfireEntry, WildfireRisk
from app.core.time import KST
from app.schemas.place_info import InfoBlock, InfoDay, InfoSection, SafetySign
from app.services.place_info import korean_day

logger = logging.getLogger(__name__)

TTL_SECONDS: Final = 1800.0
#: 읽지 못한 시군구를 다시 묻기까지. "다시 시도"를 누른 사람이 오래 기다리지 않게 짧다.
FAILED_TTL_SECONDS: Final = 15.0
#: 이 조회가 없는 옛 weather에 다시 묻기까지. 그동안 모든 시군구를 묻지 않는다.
ABSENT_SECONDS: Final = 600.0
#: 분석한 지 이만큼 지난 예보는 보이지 않는다(소유자 결정 2027-01-02, forest가 오래된 값으로 보는 기준).
MAX_AGE: Final = timedelta(hours=18)
_TIMEOUT_SECONDS: Final = 3.0
_READ_TIMEOUT_SECONDS: Final = 2.0
#: 여행 하나가 한꺼번에 여러 시군구를 물어도 weather의 공용 자리를 다 쓰지 않는다.
_CONCURRENCY: Final = 3

NAMES: Final[Mapping[RiskClass, str]] = {
    "low": "낮음",
    "somewhat_high": "다소높음",
    "high": "높음",
    "very_high": "매우높음",
}
_ORDER: Final[tuple[RiskClass, ...]] = ("low", "somewhat_high", "high", "very_high")
_HALF: Final = 50.0
#: 일정에 붙이는 단계(소유자 결정 2027-01-02).
_SIGNED: Final = frozenset({"high", "very_high"})
#: 시군구의 단계보다 위험하고 높음 이상인 곳이 이만큼(%) 넓으면 "일부 지역"으로 알린다.
PART_PERCENT: Final = 20.0


class Unread(Enum):
    """읽지 못했다. 값이 없는 것(None)과 다르다."""

    UNREAD = "unread"


UNREAD: Final = Unread.UNREAD


@dataclass(frozen=True, slots=True)
class DayRisk:
    #: 하루 가운데 가장 높은 때의 단계.
    level: RiskClass
    #: 시군구 안에 꽤 넓게 있는, `level`보다 위험한 단계. 높음이나 매우높음이다.
    part: RiskClass | None = None

    @property
    def title(self) -> str:
        if self.part:
            return f"일부 지역 산불위험 {NAMES[self.part]}"
        return f"산불위험예보 {NAMES[self.level]}"

    @property
    def worst(self) -> RiskClass:
        return self.part or self.level


@dataclass(frozen=True, slots=True)
class Outlook:
    region: str
    analysis_at: datetime
    collected_at: datetime | None
    agency: str
    days: Mapping[date, DayRisk]


def level_of(entry: WildfireEntry) -> RiskClass:
    """그 시군구의 단계.

    원천의 `leading_class`는 가장 넓은 등급이라, 위험한 쪽이 여러 등급으로 나뉘면 낮게 나온다(낮음 40%, 높음 25%, 매우높음 30%). 절반이
    넘는 넓이가 그 이상인 단계와 견줘 높은 쪽을 쓴다.
    """
    covered = 0.0
    for level in reversed(_ORDER):
        covered += getattr(entry.class_percent, level)
        if covered >= _HALF:
            return max(level, entry.leading_class, key=_ORDER.index)
    return entry.leading_class


def part_of(entry: WildfireEntry) -> RiskClass | None:
    """`PART_PERCENT` 이상이 그 단계 이상인 것 가운데 가장 높은 것. 높음보다 낮으면 None."""
    percent = entry.class_percent
    if percent.very_high >= PART_PERCENT:
        return "very_high"
    return "high" if percent.high + percent.very_high >= PART_PERCENT else None


def outlook_of(risk: WildfireRisk) -> Outlook | None:
    """값이 없거나 언제 분석했는지 모르면 None."""
    if risk.status != "known" or risk.region is None or risk.analysis_at is None:
        return None
    entries: dict[date, list[WildfireEntry]] = {}
    for entry in (*([risk.current] if risk.current else []), *risk.forecast):
        entries.setdefault(entry.target_at.astimezone(KST).date(), []).append(entry)
    if not entries:
        return None
    days = {day: _day_risk(found) for day, found in sorted(entries.items())}
    region = " ".join(filter(None, (risk.region.sido_name, risk.region.name)))
    agency = risk.source.provider if risk.source else "산림청 국립산림과학원"
    return Outlook(region, risk.analysis_at, risk.collected_at, agency, days)


def _day_risk(entries: Sequence[WildfireEntry]) -> DayRisk:
    level = max(map(level_of, entries), key=_ORDER.index)
    part = max(filter(None, map(part_of, entries)), key=_ORDER.index, default=None)
    higher = part is not None and _ORDER.index(part) > _ORDER.index(level)
    return DayRisk(level, part if higher else None)


@dataclass(frozen=True, slots=True)
class _Kept:
    until: float
    outlook: Outlook | None
    #: 이 답은 읽지 못해 앞서 읽은 것을 이어 쓴 것이다.
    failed: bool = False


class WildfireOutlooks:
    def __init__(
        self,
        client: KorTravelWeatherClient,
        *,
        clock: Callable[[], float] = time.monotonic,
        now: Callable[[], datetime] = lambda: datetime.now(KST),
    ) -> None:
        self._client = client
        self._clock = clock
        self._now = now
        self._kept: dict[str, _Kept] = {}
        self._tasks: dict[str, asyncio.Task[_Kept]] = {}
        self._slots = asyncio.Semaphore(_CONCURRENCY)
        self._absent_until = 0.0

    async def of(self, sigungu_code: str) -> Outlook | Unread | None:
        """지금 보일 수 있는 예보. 없거나 오래됐거나 이 조회가 없는 weather면 None, 읽지 못했으면 `UNREAD`."""
        kept = self._kept.get(sigungu_code)
        if kept is None or kept.until <= self._clock():
            if self._clock() < self._absent_until:
                return None
            task = self._tasks.get(sigungu_code)
            if task is None:
                task = asyncio.create_task(self._read(sigungu_code))
                self._tasks[sigungu_code] = task
                task.add_done_callback(lambda _done: self._tasks.pop(sigungu_code, None))
            # 요청이 먼저 끝나도 끝까지 읽어 다음 요청이 쓴다.
            kept = await asyncio.shield(task)
        found = kept.outlook
        if found is None or self._now() - found.analysis_at > MAX_AGE:
            return UNREAD if kept.failed else None
        return found

    async def _read(self, code: str) -> _Kept:
        try:
            async with self._slots, asyncio.timeout(_TIMEOUT_SECONDS):
                risk = await self._client.wildfire_risk(
                    sigungu_code=code, read_timeout_seconds=_READ_TIMEOUT_SECONDS
                )
        except KorTravelWeatherNotFound:
            self._absent_until = self._clock() + ABSENT_SECONDS
            logger.info("wildfire.not_served")
            return _Kept(0.0, None)
        except (KorTravelWeatherError, TimeoutError) as exc:
            logger.warning("wildfire.read_failed", extra={"failure_type": type(exc).__name__})
            # 잠깐 읽지 못했으면 앞서 읽은 예보를 쓴다. 오래된 것은 위에서 가린다.
            earlier = self._kept.get(code)
            until = self._clock() + FAILED_TTL_SECONDS
            self._kept[code] = _Kept(until, earlier.outlook if earlier else None, failed=True)
            return self._kept[code]
        self._kept[code] = _Kept(self._clock() + TTL_SECONDS, outlook_of(risk))
        return self._kept[code]

    async def aclose(self) -> None:
        tasks = list(self._tasks.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


def wildfire_section(outlook: Outlook, today: date) -> InfoSection | None:
    days = [(day, risk) for day, risk in outlook.days.items() if day >= today]
    if not days:
        return None
    first, risk = days[0]
    title = risk.title if first == today else f"{korean_day(first, today)} {risk.title}"
    analysis = outlook.analysis_at.astimezone(KST)
    received = outlook.collected_at.astimezone(KST) if outlook.collected_at else None
    later = [
        InfoDay(
            label=("내일 " if day == today + timedelta(days=1) else "")
            + f"{day.month}월 {day.day}일",
            value=NAMES[later_risk.level]
            + (f" · 일부 {NAMES[later_risk.part]}" if later_risk.part else ""),
            strong=later_risk.worst == "very_high",
        )
        for day, later_risk in days[1:]
    ]
    # 제목이 일부 지역의 것이면 시군구의 단계는 여기에 적는다.
    whole = f"산불위험예보 {NAMES[risk.level]} · " if risk.part else ""
    return InfoSection(
        id="wildfire",
        title=title,
        summary=f"{whole}{outlook.region} · {analysis.month}월 {analysis.day}일 {analysis:%H:%M} 분석",
        tone="warn" if risk.worst == "very_high" else "plain",
        blocks=[
            *([InfoBlock(head="앞으로의 예보", days=later)] if later else []),
            InfoBlock(
                note=(
                    "시군구의 넓은 곳이 해당하는 단계이고, 하루 가운데 가장 높은 때의 것입니다. "
                    + (
                        f"그보다 위험하고 높음 이상인 곳이 {PART_PERCENT:.0f}% 이상이면 일부 지역으로 적습니다. "
                        if any(row.part for _, row in days)
                        else "더 위험한 곳이 있을 수 있습니다. "
                    )
                    + "산에 들어갈 수 있는지는 따로 확인하세요."
                )
            ),
            InfoBlock(
                source=f"출처: {outlook.agency}"
                + (
                    f" · {received.month}월 {received.day}일 {received:%H:%M} 받음"
                    if received
                    else ""
                )
            ),
        ],
    )


def wildfire_sign(outlook: Outlook, visit: date) -> SafetySign | None:
    """가는 날의 예보가 "높음" 이상이거나 그런 곳이 일부라도 넓을 때만 붙인다."""
    risk = outlook.days.get(visit)
    if risk is None or risk.worst not in _SIGNED:
        return None
    text = risk.title
    if risk.part:
        # 일정에는 둘째 줄이 없다. 예보라는 말과, 시군구 전체도 높음이면 그것을 함께 적는다.
        whole = f" {NAMES[risk.level]}" if risk.level in _SIGNED else ""
        text = f"산불위험예보{whole} · 일부 지역 {NAMES[risk.part]}"
    return SafetySign(
        kind="wildfire",
        text=text,
        tone="warn" if risk.worst == "very_high" else "plain",
    )
