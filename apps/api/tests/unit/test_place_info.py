"""다른 기관의 자료를 상세 칸으로 바꾸기 — 없는 값으로 줄을 만들지 않고, 하나가 어긋나도 나머지는 보인다."""

from __future__ import annotations

from datetime import date
from typing import Any

import pytest

from app.services import place_info
from app.services.place_info import Item, build_place_info, heritage_zones
from tests.unit.test_forest_places import _place, _raw

TODAY = date(2027, 1, 3)


def _group(key: str, *items: dict[str, Any], source: str = "기관", **over: Any) -> dict[str, Any]:
    rows = [{"title": "이름", "reference_date": "2026-11-01", "url": None, **row} for row in items]
    return {
        "dataset_key": key,
        "source_name": source,
        "refreshed_at": "2027-01-01T00:00:00+09:00",
        "items": rows,
        **over,
    }


def _feature(*groups: dict[str, Any]) -> dict[str, Any]:
    return {"feature_id": "f", "supplements": list(groups)}


def _attached(dataset: str, name: str = "이름", **over: Any) -> dict[str, Any]:
    return {
        "dataset": dataset,
        "name": name,
        "attribution": "국립공원공단 국립공원 자료",
        "reference_date": None,
        "collected_at": "2027-01-01T23:30:00Z",
        "homepage_url": None,
        "match": "park",
        "timing": None,
        "attributes": {},
        **over,
    }


def _build(*features: dict[str, Any], **over: Any) -> place_info.PlaceInfo:
    return build_place_info(features, today=TODAY, **over)


def _texts(section: Any) -> dict[str, str]:
    return {fact.label: fact.value for block in section.blocks for fact in block.facts}


def test_a_place_without_supplements_has_nothing_to_show() -> None:
    for feature in ({}, {"supplements": None}, {"supplements": [None, "x", {"items": 3}]}):
        info = _build(feature)
        assert (info.picks, info.sections, info.article) == ([], [], None)
        assert not info.has_heritage_zones


def test_unknown_data_is_ignored() -> None:
    assert _build(_feature(_group("someone_else", {"details": {"a": 1}}))).sections == []


def test_good_price_lists_menus_and_says_prices_may_differ() -> None:
    menus = [{"name": "칼국수", "price_krw": 6000}, {"name": "만두", "price_krw": None}]
    (section,) = _build(
        _feature(_group("datagokr_good_price_stores", {"details": {"menus": menus}}))
    ).sections
    assert (section.title, section.summary) == ("착한가격업소", "칼국수 6,000원 외 1개")
    assert [(row.title, row.aside) for row in section.blocks[0].rows] == [
        ("칼국수", "6,000원"),
        ("만두", None),
    ]
    assert "다를 수 있습니다" in (section.blocks[1].note or "")
    assert section.blocks[-1].source == "출처: 기관 · 기준일 2026-11-01"


def test_a_source_without_a_reference_date_shows_when_it_was_received() -> None:
    group = _group(
        "datagokr_barrier_free_hotels",
        {"reference_date": None, "details": {"accessibility": "객실 2개"}},
    )
    (section,) = _build(_feature(group)).sections
    assert section.blocks[-1].source == "출처: 기관 · 받은 날 2027-01-01"


def test_crowding_is_a_forecast_from_today() -> None:
    forecast = [
        {"date": "2027-01-02", "rate": 99},
        {"date": "2027-01-03", "rate": 20},
        {"date": "2027-01-04", "rate": 80.5},
        {"date": "2027-01-30", "rate": 100},
        {"date": "모름", "rate": 50},
        {"date": "2027-01-05", "rate": None},
    ]
    (section,) = _build(
        _feature(_group("visitkorea_concentration", {"details": {"forecast": forecast}}))
    ).sections
    bars = section.blocks[0].bars
    assert [(bar.label, bar.value, bar.mark) for bar in bars] == [
        ("1월 3일 일", 20.0, "가장 한산"),
        ("1월 4일 월", 80.5, "가장 붐빔"),
    ]
    assert section.summary == "1월 3일~4일 중 4일 월요일이 가장 붐빔"
    assert "예측입니다" in (section.blocks[1].note or "")


def test_a_past_crowding_forecast_is_not_shown() -> None:
    forecast = [{"date": "2026-12-30", "rate": 10}, {"date": "2026-12-31", "rate": 30}]
    feature = _feature(_group("visitkorea_concentration", {"details": {"forecast": forecast}}))
    assert _build(feature).sections == []


def test_the_encyclopedia_article_keeps_its_citation() -> None:
    details = {
        "definition": "짧은 정의",
        "summary": "요약 글",
        "field": "건축",
        "type": "유적/건물",
        "era": "조선",
        "citation": "홍길동, 「경복궁」, 『한국민족문화대백과사전』",
    }
    group = _group(
        "enckc_articles",
        {"title": "경복궁", "url": "https://encykorea.example/E1", "details": details},
    )
    article = _build(_feature(group)).article
    assert article is not None
    assert (article.headword, article.meta, article.text) == (
        "경복궁",
        "건축 · 건물 · 조선",
        "요약 글",
    )
    assert article.citation == details["citation"]


def test_a_link_that_is_not_http_is_dropped() -> None:
    group = _group("enckc_articles", {"url": "javascript:alert(1)", "details": {"summary": "글"}})
    article = _build(_feature(group)).article
    assert article is not None
    assert article.url is None


def test_data_of_the_same_place_is_not_repeated() -> None:
    group = _group("datagokr_century_stores", {"details": {}}, source="소상공인시장진흥공단")
    info = _build(_feature(group), _feature(group))
    assert [(pick.title, pick.line) for pick in info.picks] == [
        ("백년가게", "소상공인시장진흥공단 선정 · 기준일 2026-11-01")
    ]


def test_heritage_zones_are_announced_and_drawn() -> None:
    group = _group(
        "krheritage_boundaries",
        {"details": {"is_buffer": False}},
        {"details": {"is_buffer": True}},
    )
    info = _build(_feature(group))
    assert info.has_heritage_zones
    (section,) = info.sections
    assert [row.title for row in section.blocks[0].rows] == ["지정구역", "보호구역"]
    # 지도에 그렸는지는 화면만 안다.
    assert "선" not in section.model_dump_json()

    shape = {"type": "MultiPolygon", "coordinates": [[[[127.0, 37.0], [127.1, 37.0]]]]}
    zones = heritage_zones(
        [
            {"title": "경복궁", "details": {"is_buffer": False}, "geometry": shape},
            {"title": "경복궁", "details": {"is_buffer": True}, "geometry": shape},
            {"title": "점", "details": {}, "geometry": {"type": "Point", "coordinates": [1, 2]}},
        ]
    ).zones
    assert [zone.zone for zone in zones] == ["designated", "buffer"]


def test_park_data_comes_from_forest() -> None:
    rows = [
        _attached(
            "knps_park_overviews",
            attributes={
                "park_id": "bukhansan",
                "area_km2": 76.9,
                "designated_on": "1983-04-02",
                "designation_order": 15,
                "peak_month": 10,
            },
        ),
        _attached(
            "knps_visit_courses", "백운대코스", attributes={"distance_km": 3.4, "difficulty": "상"}
        ),
    ]
    info = _build({}, supplements=rows)
    sections = {section.id: section for section in info.sections}
    assert info.park_id == "bukhansan"
    assert _texts(sections["park"]) == {
        "넓이": "76.9km²",
        "지정": "1983년 4월 2일, 15번째",
        "붐비는 달": "10월",
    }
    course = sections["courses"].blocks[0].rows[0]
    assert (course.title, course.aside, course.line) == ("백운대코스", "3.4km", "상")
    # 기준일이 없으면 한국 날짜로 받은 날을 적는다.
    assert sections["courses"].blocks[-1].source == "출처: 국립공원공단 · 받은 날 2027-01-02"


def test_rooms_of_the_same_size_and_fee_share_a_line() -> None:
    room = {"type": "숙박", "area": "23m2", "off_season_weekday_fee": 35000}
    rooms = [room, room, {**room, "area": "40m2", "off_season_weekday_fee": 60000}]
    rows = [
        _attached(
            "krforest_recreation_details",
            attributes={
                "detail_type": "facilities",
                "facilities": [*rooms, {"type": "부대시설", "area": "99m2"}],
            },
        )
    ]
    (section,) = _build({}, supplements=rows).sections
    assert [(row.title, row.aside, row.line) for row in section.blocks[0].rows] == [
        ("객실 23m²", "2곳", "비수기 주중 35,000원"),
        ("객실 40m²", "1곳", "비수기 주중 60,000원"),
    ]


def test_a_new_forest_place_shows_its_own_values() -> None:
    place = _place(
        _raw(
            dataset="knps_viewpoints",
            attribution="국립공원공단 국립공원 조망점",
            attributes={"elevation": 812, "view_azimuth": 90},
        )
    )
    (section,) = _build({}, place=place).sections
    assert section.id == "about"
    assert _texts(section) == {"높이": "812m", "보는 방향": "동쪽"}


def test_a_peak_is_one_of_the_hundred_mountains() -> None:
    place = _place(_raw(dataset="krmount_peaks", attributes={}, reference_date="2025-07-01"))
    assert [(pick.title, pick.line) for pick in _build({}, place=place).picks] == [
        ("100대 명산", "산림청 선정 · 기준일 2025-07-01")
    ]


def test_one_broken_source_does_not_hide_the_others(monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(_items: object, _today: date) -> None:
        raise ValueError("모르는 모양")

    monkeypatch.setattr(place_info, "_SECTIONS", (broken, *place_info._SECTIONS))
    group = _group("datagokr_barrier_free_hotels", {"details": {"accessibility": "객실 2개"}})
    assert [section.id for section in _build(_feature(group)).sections] == ["hotel"]


@pytest.mark.parametrize(
    "values",
    [
        {"menus": "글"},
        {"menus": [None, 3, {"name": 5}]},
        {"forecast": [{"date": 3, "rate": "x"}]},
        {"policies": [{"apply_from": 3}], "facilities": [{"type": []}]},
        {"uphill_grade_meters": [1], "regions": "글", "length_meters": "3"},
        {"seasonal_plants": 3, "open_days": 3, "closed_days": []},
    ],
)
def test_values_of_an_unexpected_shape_never_break_the_page(values: dict[str, Any]) -> None:
    datasets = ("datagokr_good_price_stores", "visitkorea_concentration", "datagokr_city_tours")
    woods = (
        "krforest_recreation_details",
        "krforest_trail_grades",
        "krforest_arboretum_details",
        "knps_park_overviews",
        "knps_reservation_units",
        "krforest_top_mountains",
    )
    _build(
        _feature(*(_group(key, {"details": values}) for key in datasets)),
        supplements=[_attached(key, attributes=values) for key in woods],
    )


def test_a_long_list_is_folded() -> None:
    rows = [_attached("knps_visitor_offices", f"안내소 {i}") for i in range(9)]
    (section,) = _build({}, supplements=rows).sections
    block = section.blocks[0]
    assert len(block.rows) == 6
    assert block.fold is not None
    assert block.fold.title == "3곳 더 보기"


def test_source_lines_name_the_agency_only() -> None:
    assert place_info.agency_of("산림청 국립자연휴양림관리소 시설") == "산림청 국립자연휴양림관리소"
    assert place_info.agency_of("모르는 곳") == "모르는 곳"
    assert Item("이름", {}, "").timing is None
