"""출발 전 확인 — 통제는 단정하지 않고, 읽지 못한 것을 "없음"으로 보이지 않고, 일정은 장소마다 원천을 부르지 않는다."""

from __future__ import annotations

import asyncio
from datetime import date, datetime, timedelta
from typing import Any
from unittest.mock import AsyncMock, patch
from uuid import UUID

import httpx
import pytest
from fastapi import HTTPException

from app.api.v1 import features as features_api
from app.clients.kor_travel_forest import KorTravelForestUnavailable, TrailControl, TrailControls
from app.clients.kor_travel_geo import KorTravelGeoError
from app.clients.kor_travel_map import KorTravelMapClient
from app.clients.kor_travel_weather import KorTravelWeatherError, KorTravelWeatherNotFound
from app.clients.weather_wildfire import WildfireRisk
from app.core.time import KST
from app.schemas.feature import FeatureWeatherCard
from app.services import alert_freshness, place_safety
from app.services.alert_freshness import AlertFreshness, check_card
from app.services.category_labels import CategoryLabels
from app.services.direct_places import DirectPlaces
from app.services.forest_places import ForestPlaces
from app.services.fuel_unobserved import UnobservedFuelStations
from app.services.place_safety import PlaceSafety, SigunguCodes, Visit, code_of, is_safety_target
from app.services.trail_controls import OpenControls, control_section, control_sign, park_section
from app.services.wildfire import (
    UNREAD,
    DayRisk,
    WildfireOutlooks,
    outlook_of,
    wildfire_section,
    wildfire_sign,
)
from tests.unit.test_forest_places import (
    FOREST,
    TRAIL,
    _client,
    _Forest,
    _Map,
    _map_feature,
    _place,
    _raw,
    _trail,
    contract_row,
)

TODAY = date(2027, 1, 3)
NOW = datetime(2027, 1, 3, 9, 0, tzinfo=KST)
PARK = "01a161cc-0000-7000-8000-000000000077"


def _control(name: str = "대남문~대성문", **over: Any) -> dict[str, Any]:
    values = {"record_type": "통제 이력", "period_text": "2026-12-01 ~ 2027-02-28"}
    return {
        "dataset": "knps_trail_controls",
        "name": name,
        "attribution": "국립공원공단 탐방로 통제",
        "collected_at": "2027-01-02T00:00:00Z",
        "match": "name",
        "timing": "current",
        "notice_group": "control",
        **over,
        "attributes": {**values, **over.get("attributes", {})},
    }


# ── 통제 ──────────────────────────────────────────────────────────────────────


def test_controls_are_sorted_by_when_and_never_claim_to_be_in_force() -> None:
    section = control_section(
        [
            _control(attributes={"reason": "낙석 위험"}),
            _control(timing="unknown", attributes={"period_text": None}),
            _control(timing="planned"),
            _control(timing="past"),
            _control("개방 안내", notice_group="other", timing="current"),
        ],
        TODAY,
        on_trail=True,
    )
    assert section is not None
    assert (section.title, section.tone) == ("탐방로 통제 공지 3건", "warn")
    assert section.summary == "끝나지 않았을 수 있음 1 · 날짜 모름 1 · 계획 1"
    assert [block.head for block in section.blocks if block.head] == [
        "아직 끝나지 않았을 수 있음 1",
        "날짜를 알 수 없음 1",
        "앞으로의 계획 1",
    ]
    assert section.blocks[1].rows[0].title == "낙석 위험"
    assert section.blocks[1].rows[0].line == "12월 1일 ~ 2월 28일"
    assert section.blocks[2].rows[0].line == "기간은 적혀 있지 않음"
    folds = [block.fold for block in section.blocks if block.fold]
    assert [fold.title for fold in folds] == ["지난 이력 1건"]
    assert "개방 안내" not in section.model_dump_json()
    assert "통제 중" not in section.model_dump_json()
    assert section.blocks[0].link is not None


def test_only_past_controls_are_not_a_warning() -> None:
    section = control_section([_control(timing="past")] * 30, TODAY, on_trail=True)
    assert section is not None
    assert (section.title, section.tone) == ("탐방로 통제 이력", "plain")
    fold = next(block.fold for block in section.blocks if block.fold)
    assert (fold.title, len(fold.rows)) == ("지난 이력 30건, 최근 20건", 20)
    cut = control_section([_control(timing="past")], TODAY, on_trail=True, truncated=True)
    assert cut is not None
    assert cut.summary == "지난 이력 1건 이상"


def test_a_timing_we_do_not_know_is_not_hidden_as_past() -> None:
    section = control_section([_control(timing="someday")], TODAY, on_trail=True)
    assert section is not None
    assert section.summary == "날짜 모름 1"


def test_only_what_forest_calls_something_else_is_not_a_control() -> None:
    notice = {"record_type": "공지", "period_text": "2026-12-20 · 적용 시작 2026-12-21"}
    opening = _control("개방", notice_group="other", attributes={**notice, "category": "개방"})
    partly = _control("부분개방", notice_group=None, attributes={**notice, "category": "개방"})
    section = control_section([opening, partly], TODAY, on_trail=False)
    assert section is not None
    assert section.title == "탐방로 통제 공지 1건"
    lines = {row.title: row.line for block in section.blocks for row in block.rows}
    assert lines == {
        "부분개방": "공지 · 12월 20일 올림 · 12월 21일부터 · 끝나는 날은 적혀 있지 않음"
    }
    # 개방 공지는 어디에도 보이지 않는다. 접은 이력에도, 공원에만 붙은 공지에도 없다.
    assert not any(block.fold for block in section.blocks)
    old = {**opening, "timing": "past"}
    assert control_section([opening, old], TODAY, on_trail=False) is None
    assert (
        park_section("북한산국립공원", [{**opening, "match": "park"}], TODAY, on_trail=True) is None
    )


def test_controls_of_unknown_trails_do_not_read_as_a_closed_park() -> None:
    parts = [_control(f"구간 {i}", match="trail_unknown") for i in range(3)]
    section = control_section([*parts, _control("공지", match="park")], TODAY, on_trail=False)
    assert section is not None
    assert section.title == "탐방로 통제 공지 4건"
    assert section.summary == "구간 확인 필요 · 끝나지 않았을 수 있음 4"
    assert "공원 전체를 통제한다는 뜻이 아닙니다" in (section.blocks[0].note or "")
    assert [row.tag for row in section.blocks[1].rows] == ["어느 탐방로인지 확인하지 못함"] * 3 + [
        None
    ]
    around = park_section("북한산국립공원", parts, TODAY, on_trail=True)
    assert around is not None
    assert "공원 전체를 통제한다는 뜻이 아닙니다" in (around.blocks[1].note or "")
    # 구간을 모르는 것이 없으면 적지 않는다.
    whole = control_section([_control("공지", match="park")], TODAY, on_trail=False)
    assert whole is not None
    assert "공원 전체" not in whole.model_dump_json()


async def test_a_park_on_the_trip_says_some_sections_have_notices() -> None:
    async def sign_of(**over: Any) -> Any:
        answer = _listed_answer(**{"place_id": PARK, "match": "trail_unknown", **over})
        safety = _safety(lambda _: httpx.Response(200, json=answer))
        await safety.refresh_controls()
        return safety.control_sign(
            _visit("공원", place=_place(contract_row("ExportPlace", **_park())))
        )

    sign = await sign_of()
    assert (sign.text, sign.tone) == ("탐방로 통제 공지 있음 · 구간 확인 필요", "warn")
    # 공원 안의 탐방로에 붙은 것도 같은 말이다.
    assert (await sign_of(place_id=TRAIL, match="name")).text == sign.text
    plan = await sign_of(timing="planned", starts_on=TODAY.isoformat())
    assert plan.text == "1월 3일 탐방로 통제 계획 · 구간 확인 필요"
    assert await sign_of(match="park", notice_group="other") is None


def test_park_notices_say_the_trail_is_not_known() -> None:
    rows = [_control("둘레길 통제", match="trail_unknown"), _control(match="name")]
    section = park_section("북한산국립공원", rows, TODAY, on_trail=True)
    assert section is not None
    assert section.title == "북한산국립공원 공지 1건"
    assert section.summary == "어느 탐방로인지 확인하지 못함"
    past = [_control(match="trail_unknown", timing="past")]
    assert park_section("북한산국립공원", past, TODAY, on_trail=True) is None
    assert control_section([], TODAY, on_trail=True) is None


def _listed(**over: Any) -> TrailControl:
    row = {"place_id": TRAIL, "park_place_id": PARK, "match": "name", "timing": "current"}
    return TrailControl.model_validate({"notice_group": "control", **row, **over})


def test_signs_follow_the_day_of_the_visit() -> None:
    visit = date(2027, 1, 10)
    assert control_sign([_listed()], visit, TODAY) is not None
    assert control_sign([_listed()], None, TODAY) is not None
    assert control_sign([_listed(ends_on="2027-01-09")], visit, TODAY) is None
    assert control_sign([_listed()], TODAY - timedelta(days=1), TODAY) is None
    assert control_sign([], visit, TODAY) is None
    planned = _listed(timing="planned", starts_on="2027-01-08")
    sign = control_sign([planned], visit, TODAY)
    assert sign is not None
    assert sign.text == "1월 10일 통제 계획 · 출발 전 확인"
    assert control_sign([planned], date(2027, 1, 7), TODAY) is None
    assert control_sign([planned], None, TODAY) is None


def test_a_notice_without_a_trail_is_only_on_the_park() -> None:
    controls = OpenControls(
        TrailControls(
            items=[
                _listed(),
                _listed(place_id=PARK, park_place_id=None, match="trail_unknown"),
                _listed(notice_group="other"),
                _listed(timing="past"),
            ],
            collected_at=NOW,
        )
    )
    assert len(controls.of(UUID(TRAIL), is_park=False)) == 1
    assert len(controls.of(UUID(PARK), is_park=True)) == 2
    assert controls.of(UUID(PARK), is_park=False) == ()


# ── 산불위험예보 ──────────────────────────────────────────────────────────────


def _percent(**over: float) -> dict[str, float]:
    return {"low": 0, "somewhat_high": 0, "high": 0, "very_high": 0, **over}


@pytest.mark.parametrize(
    ("percent", "leading", "level", "part"),
    [
        # 가장 넓은 등급은 낮음이지만 절반이 넘는 곳이 높음 이상이다.
        ({"low": 40, "somewhat_high": 5, "high": 25, "very_high": 30}, "low", "high", "very_high"),
        ({"low": 30, "somewhat_high": 30, "very_high": 40}, "very_high", "very_high", None),
        # 단계는 낮아도 높음 이상인 곳이 20% 이상이면 일부 지역으로 알린다.
        ({"low": 60, "high": 40}, "low", "low", "high"),
        ({"low": 51, "very_high": 49}, "low", "low", "very_high"),
        ({"low": 60, "high": 20, "very_high": 20}, "low", "low", "very_high"),
        (
            {"somewhat_high": 80, "high": 1, "very_high": 19},
            "somewhat_high",
            "somewhat_high",
            "high",
        ),
        ({"low": 80.1, "high": 0.9, "very_high": 19}, "low", "low", None),
        # 정확히 20%면 알린다. 높음과 매우높음을 합쳐야 20%면 높음이다.
        ({"low": 80, "high": 20}, "low", "low", "high"),
        ({"low": 80, "very_high": 20}, "low", "low", "very_high"),
        ({"low": 80, "high": 10, "very_high": 10}, "low", "low", "high"),
        # 단계가 높음이면 매우높음만 따로 본다. 둘을 합친 것은 더 높은 단계가 아니다.
        ({"high": 80, "very_high": 20}, "high", "high", "very_high"),
        ({"high": 80.1, "very_high": 19.9}, "high", "high", None),
        # 다소높음은 아무리 넓어도 알리지 않는다.
        ({"low": 55, "somewhat_high": 45}, "low", "low", None),
    ],
)
def test_a_split_region_is_not_shown_as_its_lowest_part(
    percent: dict[str, float], leading: Any, level: Any, part: Any
) -> None:
    current = {
        "target_at": NOW.isoformat(),
        "leading_class": leading,
        "class_percent": _percent(**percent),
    }
    outlook = outlook_of(_risk(current=current, forecast=[]))
    assert outlook is not None
    assert list(outlook.days.values()) == [DayRisk(level, part)]


def _risk(analysis: datetime = NOW - timedelta(hours=3), **over: Any) -> WildfireRisk:
    def entry(hours: int, level: str) -> dict[str, Any]:
        at = (NOW + timedelta(hours=hours)).isoformat()
        return {"target_at": at, "leading_class": level, "class_percent": _percent(**{level: 100})}

    return WildfireRisk.model_validate(
        {
            "status": "known",
            "region": {"name": "고성군", "sido_name": "강원특별자치도"},
            "analysis_at": analysis.isoformat(),
            "collected_at": NOW.isoformat(),
            "current": entry(0, "somewhat_high"),
            "forecast": [entry(3, "high"), entry(24, "very_high"), entry(48, "low")],
            "source": {"provider": "산림청 국립산림과학원"},
            **over,
        }
    )


class _Weather:
    def __init__(self, answer: Any) -> None:
        self.answer, self.asked = answer, []

    async def wildfire_risk(self, *, sigungu_code: str, **_: Any) -> WildfireRisk:
        self.asked.append(sigungu_code)
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


def _outlooks(weather: _Weather, clock: list[float] | None = None) -> WildfireOutlooks:
    at = clock or [0.0]
    return WildfireOutlooks(weather, clock=lambda: at[0], now=lambda: NOW)  # type: ignore[arg-type]


def test_the_outlook_is_the_highest_class_of_each_day() -> None:
    outlook = outlook_of(_risk())
    assert outlook is not None
    section = wildfire_section(outlook, TODAY)
    assert section is not None
    assert (section.title, section.tone) == ("산불위험예보 높음", "plain")
    assert section.summary == "강원특별자치도 고성군 · 1월 3일 06:00 분석"
    days = section.blocks[0].days
    assert [(day.label, day.value, day.strong) for day in days] == [
        ("내일 1월 4일", "매우높음", True),
        ("1월 5일", "낮음", False),
    ]


def test_only_high_days_get_a_sign_on_the_trip() -> None:
    outlook = outlook_of(_risk())
    assert outlook is not None
    signs = [wildfire_sign(outlook, TODAY + timedelta(days=i)) for i in range(4)]
    assert [(sign.text, sign.tone) if sign else None for sign in signs] == [
        ("산불위험예보 높음", "plain"),
        ("산불위험예보 매우높음", "warn"),
        None,
        None,
    ]


def test_a_wide_dangerous_part_is_told_even_when_the_level_is_low() -> None:
    def entry(hours: int, **percent: float) -> dict[str, Any]:
        at = (NOW + timedelta(hours=hours)).isoformat()
        return {"target_at": at, "leading_class": "low", "class_percent": _percent(**percent)}

    outlook = outlook_of(
        _risk(
            current=entry(0, low=100),
            forecast=[
                entry(3, low=70, high=30),
                entry(24, low=75, very_high=25),
                entry(48, low=85, high=15),
            ],
        )
    )
    assert outlook is not None
    section = wildfire_section(outlook, TODAY)
    assert section is not None
    assert (section.title, section.tone) == ("일부 지역 산불위험 높음", "plain")
    assert section.summary == ("산불위험예보 낮음 · 강원특별자치도 고성군 · 1월 3일 06:00 분석")
    assert [(day.value, day.strong) for day in section.blocks[0].days] == [
        ("낮음 · 일부 매우높음", True),
        ("낮음", False),
    ]
    assert "20% 이상" in (section.blocks[1].note or "")
    signs = [wildfire_sign(outlook, TODAY + timedelta(days=i)) for i in range(3)]
    assert [(sign.text, sign.tone) if sign else None for sign in signs] == [
        ("산불위험예보 · 일부 지역 높음", "plain"),
        ("산불위험예보 · 일부 지역 매우높음", "warn"),
        None,
    ]


def test_a_very_dangerous_part_is_told_beside_a_high_level() -> None:
    def entry(hours: int, leading: str, **percent: float) -> dict[str, Any]:
        at = (NOW + timedelta(hours=hours)).isoformat()
        return {"target_at": at, "leading_class": leading, "class_percent": _percent(**percent)}

    outlook = outlook_of(
        _risk(
            # 오후에 단계가 높음이 된다. 아침의 "일부 높음"은 그보다 높지 않아 따로 알리지 않는다.
            current=entry(0, "low", low=75, high=25),
            forecast=[
                entry(3, "high", high=100),
                entry(24, "high", high=75, very_high=25),
            ],
        )
    )
    assert outlook is not None
    assert list(outlook.days.values()) == [DayRisk("high"), DayRisk("high", "very_high")]
    section = wildfire_section(outlook, TODAY + timedelta(days=1))
    assert section is not None
    assert section.title == "일부 지역 산불위험 매우높음"
    assert section.summary.startswith("산불위험예보 높음 · ")
    assert section.tone == "warn"
    sign = wildfire_sign(outlook, TODAY + timedelta(days=1))
    assert sign is not None
    assert (sign.text, sign.tone) == ("산불위험예보 높음 · 일부 지역 매우높음", "warn")


@pytest.mark.parametrize("over", [{"status": "unknown"}, {"region": None}, {"analysis_at": None}])
def test_an_unknown_risk_has_no_outlook(over: dict[str, Any]) -> None:
    assert outlook_of(_risk(**over)) is None


async def test_outlooks_are_kept_and_old_ones_hidden() -> None:
    weather = _Weather(_risk())
    outlooks = _outlooks(weather)
    first, second = await asyncio.gather(outlooks.of("51820"), outlooks.of("51820"))
    assert first not in (None, UNREAD)
    assert first == second == await outlooks.of("51820")
    assert weather.asked == ["51820"]
    old = _Weather(_risk(NOW - timedelta(hours=18, minutes=1)))
    assert await _outlooks(old).of("51820") is None
    edge = _Weather(_risk(NOW - timedelta(hours=18)))
    assert await _outlooks(edge).of("51820") is not None


async def test_a_failure_keeps_the_earlier_outlook_and_an_old_weather_is_left_alone() -> None:
    clock = [0.0]
    weather = _Weather(_risk())
    outlooks = _outlooks(weather, clock)
    await outlooks.of("51820")
    earlier = await outlooks.of("51820")
    clock[0], weather.answer = 2000.0, KorTravelWeatherError("느림")
    assert await outlooks.of("51820") == earlier
    # 이어 쓰던 예보가 오래되면 없는 것이 아니라 읽지 못한 것이다.
    outlooks._now = lambda: NOW + timedelta(hours=16)
    assert await outlooks.of("51820") is UNREAD
    down = _Weather(KorTravelWeatherError("느림"))
    outlooks = _outlooks(down, clock)
    assert [await outlooks.of("51820") for _ in range(2)] == [UNREAD, UNREAD]
    assert down.asked == ["51820"]
    clock[0] += 15.0
    down.answer = _risk()
    assert await outlooks.of("51820") == earlier
    absent = _Weather(KorTravelWeatherNotFound("없음", status_code=404))
    outlooks = _outlooks(absent)
    assert [await outlooks.of(code) for code in ("51820", "51830")] == [None, None]
    assert absent.asked == ["51820"]


# ── 시군구와 대상 ─────────────────────────────────────────────────────────────


class _Geo:
    def __init__(self, *rows: dict[str, Any] | Exception) -> None:
        self.rows, self.asked = list(rows), 0

    async def regions_within_radius(self, **_: Any) -> dict[str, Any]:
        self.asked += 1
        if self.rows and isinstance(self.rows[0], Exception):
            raise self.rows[0]
        return {"sigungu": self.rows}


async def test_near_points_share_one_region_answer() -> None:
    geo = _Geo({"code": "51820", "relation": "contains"})
    codes = SigunguCodes(geo)  # type: ignore[arg-type]
    points = [(128.46001, 38.38001), (128.46002, 38.38002)]
    assert [await codes.at(point) for point in points] == ["51820", "51820"]
    assert geo.asked == 1


def test_the_region_holding_the_point_comes_first() -> None:
    near, holding = {"code": "51830"}, {"code": "5182000000", "relation": "contains"}
    assert code_of({"sigungu": [near, holding]}) == "51820"
    assert code_of({"sigungu": [near]}) == "51830"
    for body in ({}, {"sigungu": None}, {"sigungu": [{"code": "x"}]}):
        assert code_of(body) is None


def test_targets_are_woods_and_mountains() -> None:
    assert is_safety_target({}, _place(_trail()))
    assert not is_safety_target({}, _place(_raw(dataset="knps_restrooms")))
    assert is_safety_target({"kind": "place", "category": "01020101"}, None)
    assert not is_safety_target({"kind": "place", "category": "02010000"}, None)
    assert not is_safety_target({"kind": "place", "category": None}, None)


# ── 상세와 일정 ───────────────────────────────────────────────────────────────


def _safety(handler: Any, *, weather: Any = None, geo: Any = None) -> PlaceSafety:
    safety = PlaceSafety(
        forest=ForestPlaces(_client(handler)), weather=weather, geo=geo, today=lambda: TODAY
    )
    if safety._wildfire:
        safety._wildfire._now = lambda: NOW
    return safety


def _details(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    if path.endswith("/trail-controls"):
        return httpx.Response(200, json=_listed_answer())
    if path.endswith("/containing"):
        area = contract_row("ExportPlace", **_park())
        return httpx.Response(200, json=contract_row("ExportPlaceList", items=[area]))
    place, control = (
        (_park(), _control(match="trail_unknown"))
        if path.endswith(PARK)
        else (_trail(park_manager="knps"), _control())
    )
    attached = [contract_row("ExportPlaceSupplement", **control)]
    return httpx.Response(
        200, json=contract_row("ExportPlaceDetail", **place, supplements=attached)
    )


def _park(**over: Any) -> dict[str, Any]:
    area = {"dataset": "knps_protected_areas", "kind": "area", "name": "북한산국립공원"}
    attributes = {"area_kind": "national_park"}
    return _raw(PARK, **{**area, "park_manager": "knps", "attributes": attributes, **over})


def _listed_answer(**over: Any) -> dict[str, Any]:
    """forest `trail-controls`의 답 하나. 칸은 계약 사본에서 만든다."""
    row = {"place_id": TRAIL, "park_place_id": PARK, "match": "name", "timing": "current"}
    item = contract_row("ExportTrailControl", **{"notice_group": "control", **row, **over})
    return contract_row("ExportTrailControls", items=[item], collected_at=NOW.isoformat())


async def test_a_trail_shows_its_own_controls_then_the_park_then_the_forecast() -> None:
    safety = _safety(
        _details, weather=_Weather(_risk()), geo=_Geo({"code": "51820", "relation": "contains"})
    )
    found = await safety.sections(place=_place(_trail()), point=(127.0, 37.6))
    assert [section.id for section in found.sections] == [
        "trail-controls",
        "park-controls",
        "wildfire",
    ]
    assert not found.wildfire_unread
    await safety.aclose()


async def test_a_map_mountain_shows_only_the_forecast() -> None:
    safety = _safety(
        _details, weather=_Weather(_risk()), geo=_Geo({"code": "51820", "relation": "contains"})
    )
    found = await safety.sections(place=None, point=(127.0, 37.6))
    assert [section.id for section in found.sections] == ["wildfire"]
    nowhere = await safety.sections(place=None, point=None)
    assert (nowhere.sections, nowhere.wildfire_unread) == ([], False)


@pytest.mark.parametrize(
    ("weather", "geo", "unread"),
    [
        (_Weather(KorTravelWeatherError("느림")), _Geo({"code": "51820"}), True),
        (_Weather(_risk()), _Geo(KorTravelGeoError("느림")), True),
        # 이 조회가 아직 없거나, 이어지지 않았거나, 시군구 밖이거나, 값이 오래됐으면 말하지 않는다.
        (
            _Weather(KorTravelWeatherNotFound("없음", status_code=404)),
            _Geo({"code": "51820"}),
            False,
        ),
        (None, _Geo({"code": "51820"}), False),
        (_Weather(_risk()), None, False),
        (_Weather(_risk()), _Geo(), False),
        (_Weather(_risk(NOW - timedelta(hours=19))), _Geo({"code": "51820"}), False),
    ],
)
async def test_an_unread_forecast_is_told_apart_from_none(
    weather: Any, geo: Any, unread: bool
) -> None:
    safety = _safety(_details, weather=weather, geo=geo)
    found = await safety.sections(place=None, point=(127.0, 37.6))
    assert (found.sections, found.wildfire_unread) == ([], unread)


async def test_unread_controls_are_an_error_not_an_empty_list() -> None:
    safety = _safety(lambda _: httpx.Response(502))
    with pytest.raises(KorTravelForestUnavailable):
        await safety.sections(place=_place(_trail()), point=(127.0, 37.6))


def _visit(key: str, **over: Any) -> Visit:
    values = {"place": _place(_trail()), "category": None, "point": (127.0, 37.6), "day": TODAY}
    return Visit(key=key, **{**values, **over})


async def test_trip_signs_read_each_region_once() -> None:
    weather = _Weather(_risk())
    geo = _Geo({"code": "51820", "relation": "contains"})
    safety = _safety(_details, weather=weather, geo=geo)
    visits = [
        *(_visit(f"trail-{i}") for i in range(20)),
        _visit("식당", place=None, category="02010000"),
        _visit("지난 날", day=TODAY - timedelta(days=1)),
        _visit("먼 날", day=TODAY + timedelta(days=30)),
        _visit("날짜 없음", day=None),
        _visit("좌표 없음", point=None),
    ]
    found: dict[str, Any] = {}
    await safety.fire_signs(visits, found)
    assert set(found) == {f"trail-{i}" for i in range(20)}
    assert (weather.asked, geo.asked) == (["51820"], 1)


async def test_trip_control_signs_come_from_the_list_read_in_the_background() -> None:
    safety = _safety(_details)
    assert safety.control_sign(_visit("a")) is None
    assert await safety.refresh_controls() == 300.0
    assert safety.control_sign(_visit("a")) is not None
    assert safety.control_sign(_visit("a", place=_place(_raw(FOREST)))) is None
    assert safety.control_sign(_visit("a", place=None)) is None


async def test_an_old_forest_without_the_control_list_is_asked_rarely() -> None:
    # 없는 경로에 forest가 실제로 주는 답이다.
    missing = httpx.Response(404, json={"status": 404, "code": "ROUTE_NOT_FOUND"})
    answers = [missing, httpx.Response(502), missing]
    safety = _safety(lambda _: answers.pop(0))
    assert await safety.refresh_controls() == 600.0
    assert safety.control_sign(_visit("a")) is None
    # 없다고 답한 forest가 잠깐 멈춰도 일정마다 "확인하지 못함"을 붙이지 않는다.
    assert await safety.refresh_controls() == 60.0
    assert safety.control_sign(_visit("a")) is None
    assert await safety.refresh_controls() == 600.0
    assert safety.control_sign(_visit("a")) is None


async def test_only_a_404_of_its_own_means_the_list_does_not_exist() -> None:
    # 403은 권한 장애다. 처음 답이 403이어도 "목록이 없는 forest"로 기억하지 않는다.
    refused = _safety(lambda _: httpx.Response(403))
    assert await refused.refresh_controls() == 60.0
    assert refused.control_sign(_visit("a")) is not None
    # 다른 조회의 404로 잠시 묻지 않는 동안에도 마찬가지다.
    latched = _safety(lambda _: httpx.Response(404))
    assert latched._forest is not None
    await latched._forest.search("백운대", limit=5)
    assert await latched.refresh_controls() == 60.0
    assert latched.control_sign(_visit("a")) is not None


async def test_a_list_forest_never_collected_is_not_read_as_no_controls() -> None:
    empty = _safety(lambda _: httpx.Response(200, json={"items": [], "collected_at": None}))
    assert await empty.refresh_controls() == 60.0
    sign = empty.control_sign(_visit("a"))
    assert sign is not None
    assert sign.text == "통제 공지를 확인하지 못함 · 출발 전 확인"


async def test_a_control_list_that_stops_answering_is_not_shown_as_no_controls() -> None:
    down = _safety(lambda _: httpx.Response(502))
    assert await down.refresh_controls() == 60.0
    # 읽지 못한 것을 "통제 없음"으로 보이지 않는다.
    sign = down.control_sign(_visit("a"))
    assert sign is not None
    assert sign.text == "통제 공지를 확인하지 못함 · 출발 전 확인"
    assert down.control_sign(_visit("a", day=TODAY - timedelta(days=1))) is None
    assert down.control_sign(_visit("a", place=_place(_raw(FOREST)))) is None
    # 읽어 본 적이 있는 목록이 404가 되면 장애다. 받아 둔 목록이 너무 오래되면 그렇다고 적는다.
    now = [0.0]
    safety = _safety(_details)
    safety._clock = lambda: now[0]
    await safety.refresh_controls()
    assert safety._forest is not None
    gone = _safety(lambda _: httpx.Response(404))
    safety._forest = gone._forest
    await safety.refresh_controls()
    kept = safety.control_sign(_visit("a"))
    assert kept is not None
    assert kept.text == "통제 공지 있음 · 출발 전 확인"
    now[0] = 86_401.0
    assert safety.control_sign(_visit("a")) == sign


async def test_a_park_wide_notice_marks_its_trails_without_claiming_them() -> None:
    async def listed(**over: Any) -> PlaceSafety:
        answer = _listed_answer(place_id=PARK, match="park", **over)
        safety = _safety(lambda _: httpx.Response(200, json=answer))
        assert await safety.refresh_controls() == 300.0
        return safety

    # forest가 주는 모양 그대로다. 공원의 번호가 놓인 칸이 바뀌면 이 표시가 사라진다.
    trail = contract_row("ExportPlace", **_trail(park_place_id=PARK, park_manager="knps"))
    visit = _visit("a", place=_place(trail))
    sign = (await listed()).control_sign(visit)
    assert sign is not None
    assert (sign.text, sign.tone) == ("국립공원 공지 있음 · 이 길인지 확인 필요", "plain")
    # 때를 모르는 것까지 붙이면 모든 길에 늘 표시가 붙는다.
    assert (await listed(timing="unknown")).control_sign(visit) is None
    ended = (TODAY - timedelta(days=1)).isoformat()
    assert (await listed(ends_on=ended)).control_sign(visit) is None
    assert (await listed()).control_sign(_visit("b")) is None


async def test_hallasan_is_checked_at_its_own_office() -> None:
    hallasan = "https://www.jeju.go.kr/hallasan/info/info/realtime.htm"

    def answer(request: httpx.Request) -> httpx.Response:
        place = _park() if request.url.path.endswith(PARK) else _trail(park_place_id=PARK)
        rows = [contract_row("ExportPlaceSupplement", **_control(match="trail_unknown"))]
        shown = {**place, "park_manager": "jeju", "supplements": rows}
        return httpx.Response(200, json=contract_row("ExportPlaceDetail", **shown))

    place = _place(contract_row("ExportPlace", **_trail(park_place_id=PARK, park_manager="jeju")))
    found = await _safety(answer).sections(place=place, point=None)
    assert [section.id for section in found.sections] == ["trail-controls", "park-controls"]
    links = [block.link.url for s in found.sections for block in s.blocks if block.link]
    assert links == [hallasan, hallasan]
    assert "국립공원공단 공지" not in "".join(s.model_dump_json() for s in found.sections)
    knps = await _safety(_details).sections(place=_place(_trail()), point=None)
    links = [block.link.url for s in knps.sections for block in s.blocks if block.link]
    assert links == ["https://www.knps.or.kr/"] * 2


async def test_slow_forecasts_do_not_hide_controls(monkeypatch: pytest.MonkeyPatch) -> None:
    class Stuck(_Geo):
        async def regions_within_radius(self, **_: Any) -> dict[str, Any]:
            await asyncio.sleep(60)
            return {}

    monkeypatch.setattr(place_safety, "FIRE_SECONDS", 0.05)
    safety = _safety(_details, weather=_Weather(_risk()), geo=Stuck())
    found = await safety.sections(place=_place(_trail()), point=(127.0, 37.6))
    assert [section.id for section in found.sections] == ["trail-controls", "park-controls"]
    assert found.wildfire_unread
    await safety.aclose()


async def test_abandoned_trips_do_not_pile_up_region_questions() -> None:
    gate = asyncio.Event()

    class Waiting(_Geo):
        async def regions_within_radius(self, **_: Any) -> dict[str, Any]:
            await gate.wait()
            return {"sigungu": [{"code": "51820"}]}

    codes = SigunguCodes(Waiting())  # type: ignore[arg-type]
    asked = [asyncio.create_task(codes.at((127.0, 37.0 + i / 10))) for i in range(40)]
    await asyncio.sleep(0)
    for task in asked:
        task.cancel()
    await asyncio.gather(*asked, return_exceptions=True)
    assert len(codes._tasks) == 30
    assert await codes.at((128.0, 38.0)) is UNREAD
    await codes.aclose()


# ── 기상특보 확인 안 됨 ───────────────────────────────────────────────────────

CARD = FeatureWeatherCard.model_validate(
    {
        "feature_id": "f",
        "asof": None,
        "source_styles": ["observed", "advisory"],
        "metrics": [
            {"metric_key": "T1H", "metric_name": "기온", "forecast_style": "observed"},
            {
                "metric_key": "alert",
                "metric_name": "특보",
                "forecast_style": "advisory",
                "value_text": "한파주의보",
            },
        ],
    }
)


class _Alerts:
    def __init__(self, last: datetime | None) -> None:
        self.last, self.fails, self.since = last, False, None

    async def alert_events(self, *, since: datetime, **_: Any) -> Any:
        self.since = since
        if self.fails:
            raise KorTravelWeatherError("느림")
        return type("Page", (), {"last_success_at": self.last})()


def _freshness(last: datetime | None) -> tuple[AlertFreshness, _Alerts]:
    alerts = _Alerts(last)
    return AlertFreshness(alerts, now=lambda: NOW), alerts  # type: ignore[arg-type]


async def test_a_broken_alert_feed_hides_alerts_and_names_the_last_ones() -> None:
    last = NOW - timedelta(minutes=30)
    freshness, alerts = _freshness(last)
    assert freshness.broken_since() is None  # 아직 읽지 않았다.
    assert await freshness.refresh()
    # 원천은 자기 시계보다 뒤의 시각을 거절한다.
    assert alerts.since is not None
    assert alerts.since < NOW
    card = check_card(CARD, freshness)
    assert card.alert_check is not None
    assert card.alert_check.last_success_at == last
    assert card.alert_check.last_alerts == ["한파주의보"]
    assert [metric.forecast_style for metric in card.metrics] == ["observed"]
    other_day = check_card(CARD, freshness, shows_alerts=False)
    assert other_day.alert_check is None
    assert len(other_day.metrics) == 1


async def test_a_running_feed_leaves_the_card_alone() -> None:
    freshness, alerts = _freshness(NOW - timedelta(minutes=29))
    await freshness.refresh()
    assert check_card(CARD, freshness) is CARD
    assert check_card(CARD, None) is CARD
    # 읽지 못하면 앞서 읽은 시각으로 판단한다.
    alerts.fails = True
    assert not await freshness.refresh()
    assert freshness.broken_since() is None
    assert alert_freshness.alert_names([]) == []


# ── 조회 경로 ─────────────────────────────────────────────────────────────────


async def _ask(safety: PlaceSafety | None, handler: Any, feature: Any = None) -> Any:
    answer = await features_api.get_feature_safety(
        TRAIL,
        "user",
        _Map(feature),  # type: ignore[arg-type]
        DirectPlaces(ForestPlaces(_client(handler))),
        safety,
    )
    assert answer.data is not None
    return answer.data


async def test_the_route_reads_the_forest_place_then_the_sections() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/batch"):
            return _Forest(_trail())(request)
        return _details(request)

    found = await _ask(_safety(handler), handler)
    assert [section.id for section in found.sections] == ["trail-controls", "park-controls"]
    assert (await _ask(None, handler)).sections == []


async def test_the_route_says_it_could_not_read_instead_of_nothing_to_check() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/batch"):
            return _Forest(_trail())(request)
        return httpx.Response(502)

    with pytest.raises(HTTPException) as info:
        await _ask(_safety(handler), handler)
    assert info.value.status_code == 503
    assert info.value.detail["code"] == "SAFETY_UNAVAILABLE"  # type: ignore[index]


async def test_the_route_knows_a_place_that_does_not_exist() -> None:
    with pytest.raises(HTTPException) as info:
        await _ask(_safety(_Forest()), _Forest())
    assert info.value.status_code == 404
    down = _Forest(status=502)
    with pytest.raises(HTTPException) as info:
        await _ask(_safety(down), down)
    assert info.value.status_code == 503


async def _card(handler: Any, feature: Any, safety: PlaceSafety | None) -> dict[str, Any]:
    with patch.object(
        features_api,
        "get_category_labels",
        AsyncMock(return_value=CategoryLabels({"01020000": "산"})),
    ):
        answer = await features_api.get_feature_detail_card(
            TRAIL,
            "user",
            _Map(feature),  # type: ignore[arg-type]
            None,
            None,
            None,
            DirectPlaces(ForestPlaces(_client(handler))),
            UnobservedFuelStations(),
            None,
            safety,
        )
    assert answer.data is not None
    return answer.data.model_dump(mode="json")


async def test_the_card_carries_what_forest_attached() -> None:
    course = {
        "dataset": "knps_visit_courses",
        "name": "백운대코스",
        "attribution": "국립공원공단",
        "attributes": {"distance_km": 3.4},
    }

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/batch"):
            return _Forest(_trail())(request)
        return httpx.Response(200, json={**_trail(), "supplements": [course]})

    card = await _card(handler, None, _safety(handler))
    assert card["safety_available"] is True
    assert [section["id"] for section in card["info_sections"]] == ["courses"]
    assert card["degraded_providers"] == []


async def test_a_card_whose_extras_could_not_be_read_opens_and_says_so() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/batch"):
            return _Forest(_trail())(request)
        return httpx.Response(502)

    card = await _card(handler, None, _safety(handler))
    assert card["name"] == "백운대코스"
    assert card["degraded_providers"] == ["place_info"]
    assert "info_sections" not in card


async def test_an_ordinary_place_has_no_new_keys() -> None:
    cafe = _map_feature(feature_id=TRAIL, category="02010000", name="식당")
    card = await _card(_Forest(), cafe, _safety(_Forest()))
    new = {"safety_available", "picks", "info_sections", "article", "heritage_zones_available"}
    assert new.isdisjoint(card)


async def test_heritage_zones_come_from_map() -> None:
    shape = {"type": "MultiPolygon", "coordinates": [[[[127.0, 37.0], [127.1, 37.0]]]]}
    sent: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(request.url.path)
        row = {"title": "경복궁", "details": {"is_buffer": True}, "geometry": shape}
        return httpx.Response(200, json={"data": {"items": [row, None]}, "meta": {}})

    http = httpx.AsyncClient(base_url="http://map.test", transport=httpx.MockTransport(handler))
    client = KorTravelMapClient(http, service_token="fixture")
    answer = await features_api.get_feature_heritage_zones(TRAIL, "user", client)
    assert answer.data is not None
    assert [(zone.title, zone.zone) for zone in answer.data.zones] == [("경복궁", "buffer")]
    assert sent == [f"/v1/features/{TRAIL}/boundaries"]
