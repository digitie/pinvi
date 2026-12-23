"""`app.services.feature_detail` 단위 테스트 — kind별 투영 + match-confidence(ADR-056)."""

from __future__ import annotations

from typing import Any

import pytest

from app.schemas.feature import (
    Coord,
    EventDetailCard,
    GenericDetailCard,
    NoticeDetailCard,
    PlaceDetailCard,
    PriceDetailCard,
)
from app.services.category_labels import build_category_labels
from app.services.feature_detail import (
    address_line,
    best_match_enrichment,
    build_detail_card,
    is_confident_match,
)


def _place_dto(**over: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "feature_id": "place:1",
        "kind": "place",
        "name": "스타벅스 광안리",
        "category": "카페",
        "lon": 129.12,
        "lat": 35.15,
        "address": {"road": "부산 광안로 1", "jibun": "광안동 100"},
        "marker_color": "P-07",
        "marker_icon": "cafe",
        "urls": {"homepage": "https://sb.example"},
        "detail": {"phone": "051-000-0000", "business_hours": "09:00-22:00"},
        "updated_at": "2026-06-10T12:00:00+09:00",
    }
    base.update(over)
    return base


def test_build_place_card_projects_general_fields() -> None:
    card = build_detail_card(_place_dto())
    assert isinstance(card, PlaceDetailCard)
    assert card.kind == "place"
    assert card.name == "스타벅스 광안리"
    assert card.address_line == "부산 광안로 1"  # road 우선
    assert card.phone == "051-000-0000"
    assert card.business_hours == "09:00-22:00"
    assert card.homepage_url == "https://sb.example"
    assert card.coord is not None
    # Map 3축 cutover(`1f2bdc3a`)로 user 표면에 `status`가 없다 → 공개 계약에도 키가 없다(T-VN-42).
    assert "status" not in card.model_dump()


def test_build_card_never_leaks_upstream_status() -> None:
    """dto에 `status`가 남아 있어도 detail-card 계약으로 새어 나오면 안 된다.

    Map 3축 feature state cutover(`1f2bdc3a feat(api): complete feature state cutover`)로
    `FeatureDetailResponse`에서 `status`가 삭제됐고 **대체 필드가 없다**. T-VN-42에서 공개
    스키마의 필드까지 제거했다.

    이 테스트가 덮는 범위를 정확히 적어 둔다: 필드를 다시 선언하고 값까지 실어 보내는 조합을
    **wire 표현**에서 막는다(선언만 되돌리는 경우는 `test_feature_schemas.py`의 필드 집합 등호
    게이트가 먼저 red다). 반대로 투영만 되돌리는 경우(`"status": _clean(dto.get("status"))`)는
    여기서 잡히지 않는다 — 필드가 선언돼 있지 않으면 pydantic 기본 `extra="ignore"`가 값을
    버리므로 애초에 새어 나갈 값이 없다. upstream 오염을 계속 주입해 두는 이유는 두 조건이 함께
    되살아날 때 조용히 통과하지 않게 하기 위해서다.
    """
    for kind in ("place", "event", "notice", "price", "area"):
        card = build_detail_card(_place_dto(kind=kind, status="active"))
        assert "status" not in card.model_dump(), kind


def test_build_event_card() -> None:
    card = build_detail_card(
        {
            "feature_id": "event:1",
            "kind": "event",
            "name": "불꽃축제",
            "lon": 129.1,
            "lat": 35.1,
            "detail": {"start_date": "2026-10-01", "end_date": "2026-10-03", "venue": "광안리"},
        }
    )
    assert isinstance(card, EventDetailCard)
    assert card.start_date == "2026-10-01"
    assert card.end_date == "2026-10-03"
    assert card.venue == "광안리"


def test_build_notice_card() -> None:
    card = build_detail_card(
        {
            "feature_id": "notice:1",
            "kind": "notice",
            "name": "바다갈라짐 특보",
            "detail": {"content": "오후 2시 통제"},
        }
    )
    assert isinstance(card, NoticeDetailCard)
    assert card.body == "오후 2시 통제"


def test_build_price_card_projects_items() -> None:
    card = build_detail_card(
        {
            "feature_id": "price:1",
            "kind": "price",
            "name": "OO주유소",
            "detail": {"unit": "원/L", "items": [{"name": "휘발유", "price": "1650"}]},
        }
    )
    assert isinstance(card, PriceDetailCard)
    assert card.unit == "원/L"
    assert len(card.items) == 1
    assert card.items[0].name == "휘발유"
    assert card.items[0].price == "1650"


def test_weather_kind_falls_back_to_generic() -> None:
    card = build_detail_card({"feature_id": "w:1", "kind": "weather", "name": "관측소"})
    assert isinstance(card, GenericDetailCard)
    assert card.kind == "weather"


def test_unknown_kind_falls_back_to_area_generic() -> None:
    card = build_detail_card({"feature_id": "x:1", "kind": "mystery", "name": "미상"})
    assert isinstance(card, GenericDetailCard)
    assert card.kind == "area"


def test_address_line_prefers_road_then_full() -> None:
    assert address_line({"jibun": "지번", "road": "도로명"}) == "도로명"
    assert address_line({"jibun": "지번", "full": "전체"}) == "전체"
    assert address_line({"etc": "기타값"}) == "기타값"
    assert address_line(None) is None


def test_is_confident_match_name_and_distance() -> None:
    feature = Coord(lon=129.12, lat=35.15)
    near = Coord(lon=129.1201, lat=35.1501)  # ~수십 m
    far = Coord(lon=129.20, lat=35.20)  # 수 km
    assert is_confident_match("스타벅스 광안리", feature, "스타벅스 광안리점", near) is True
    assert is_confident_match("스타벅스 광안리", feature, "전혀 다른 이름", near) is False
    assert is_confident_match("스타벅스 광안리", feature, "스타벅스 광안리", far) is False


def test_short_generic_name_not_swallowed_by_longer_place() -> None:
    """리뷰 P2: 짧은 generic 이름('중앙시장')이 근처 다른 장소('중앙시장주차장')로 오귀속되지 않는다."""
    feature = Coord(lon=129.12, lat=35.15)
    near = Coord(lon=129.1215, lat=35.1512)  # ~150 m(거리 게이트는 통과)
    assert is_confident_match("중앙시장", feature, "중앙시장주차장", near) is False


def test_no_match_without_coord_anchor() -> None:
    """리뷰 P3: 좌표 앵커가 없으면 이름이 같아도 매칭하지 않는다(다른 지역 동명 장소 오귀속 차단)."""
    other = Coord(lon=126.98, lat=37.57)  # 서울
    assert is_confident_match("중앙식당", None, "중앙식당", other) is False
    assert is_confident_match("중앙식당", other, "중앙식당", None) is False


def test_best_match_enrichment_matched_and_unmatched() -> None:
    docs = [
        {
            "id": "k1",
            "place_name": "스타벅스 광안리점",
            "address_name": "부산 수영구",
            "x": "129.1201",
            "y": "35.1501",
            "phone": "051-111-2222",
            "place_url": "http://place.map.kakao.com/k1",
        }
    ]
    matched = best_match_enrichment(
        "kakao",
        feature_name="스타벅스 광안리",
        feature_coord=Coord(lon=129.12, lat=35.15),
        documents=docs,
    )
    assert matched.matched is True
    assert matched.phone == "051-111-2222"
    assert matched.provider_url == "http://place.map.kakao.com/k1"

    # 이름이 전혀 다르면 confident match 없음 → matched=False(오귀속 방지).
    no_match = best_match_enrichment(
        "kakao",
        feature_name="완전히 다른 장소",
        feature_coord=Coord(lon=129.12, lat=35.15),
        documents=docs,
    )
    assert no_match.matched is False
    assert no_match.phone is None


# ── 2026-11-02 prod e2e: Map place detail 실응답 키(`phones[]`·`facility_info`·`legal`) ──────────


def _map_place_dto(**over: Any) -> dict[str, Any]:
    """Map `/v1/features/{id}` 실응답 형태(영월 고씨굴 주차장·안동하회마을에서 발췌)."""
    base: dict[str, Any] = {
        "feature_id": "01a163b0-b587-7d4f-a8f5-489dee7e5699",
        "kind": "place",
        "name": "고씨굴",
        "category": "06010000",
        "lon": 128.5352623,
        "lat": 37.13117779,
        "address": {
            "road": None,
            "admin": "김삿갓면",
            "legal": "강원특별자치도 영월군 김삿갓면 진별리 506-1",
            "zipcode": "26245",
            "bjd_code": "5175032521",
            "sido_name": "강원특별자치도",
            "sigungu_name": "영월군",
        },
        "detail": {
            "phones": ["033-370-2486"],
            "place_kind": "parking",
            "facility_info": {"prkcmprt": 75},
            "business_hours": None,
        },
        "urls": {"homepage": None, "sns1": None},
        "marker_icon": "parking",
        "marker_color": "P-13",
    }
    base.update(over)
    return base


def test_place_card_reads_map_phones_list() -> None:
    card = build_detail_card(_map_place_dto())
    assert isinstance(card, PlaceDetailCard)
    assert card.phone == "033-370-2486"


def test_place_card_falls_back_to_facility_info_tel_and_url() -> None:
    card = build_detail_card(
        _map_place_dto(
            detail={
                "phones": [],
                "facility_info": {
                    "tel": "054-853-0109",
                    "url": "http://www.hahoe.or.kr/coding/main.asp",
                },
            }
        )
    )
    assert isinstance(card, PlaceDetailCard)
    assert card.phone == "054-853-0109"
    assert card.homepage_url == "http://www.hahoe.or.kr/coding/main.asp"


def test_homepage_rejects_non_http_values() -> None:
    card = build_detail_card(
        _map_place_dto(
            urls={"homepage": "javascript:alert(1)"}, detail={"facility_info": {"url": "ftp://x"}}
        )
    )
    assert card.homepage_url is None


def test_address_line_uses_legal_when_road_is_missing() -> None:
    # 예전에는 dict의 첫 문자열 값(admin="김삿갓면")만 보였다.
    card = build_detail_card(_map_place_dto())
    assert card.address_line == "강원특별자치도 영월군 김삿갓면 진별리 506-1"


def test_address_line_composes_region_when_road_and_legal_are_missing() -> None:
    assert (
        address_line(
            {
                "road": None,
                "admin": "풍천면",
                "legal": None,
                "zipcode": "36760",
                "bjd_code": "4717034033",
                "sido_name": "경상북도",
                "sigungu_name": "안동시",
            }
        )
        == "경상북도 안동시 풍천면"
    )


def test_address_line_never_shows_codes() -> None:
    assert address_line({"zipcode": "36760", "bjd_code": "4717034033"}) is None


def test_detail_card_carries_category_label_not_code() -> None:
    labels = build_category_labels(
        [{"code": "06010000", "label": "교통 > 주차장", "path": ["교통", "주차장"]}]
    )
    card = build_detail_card(_map_place_dto(), labels)
    assert card.category == "06010000"
    assert card.category_label == "주차장"


def test_address_line_does_not_repeat_region_already_in_admin() -> None:
    # KHOA 해수욕장 등은 역지오코딩이 없을 때 admin에 시도·시군구 전체 이름을 둔다.
    assert (
        address_line(
            {
                "road": None,
                "legal": None,
                "admin": "부산광역시 해운대구",
                "sido_name": "부산광역시",
                "sigungu_name": "해운대구",
            }
        )
        == "부산광역시 해운대구"
    )


def test_homepage_skips_invalid_key_and_uses_next_http_url() -> None:
    card = build_detail_card(
        _map_place_dto(urls={"homepage": "javascript:alert(1)", "website": "https://ok.example"})
    )
    assert card.homepage_url == "https://ok.example"


@pytest.mark.parametrize("legacy", [False, True])
def test_event_card_reads_canonical_map_period_and_venue_before_legacy_aliases(
    legacy: bool,
) -> None:
    detail = {"starts_on": "2026-11-01", "ends_on": "2026-11-03", "venue_name": "종묘"}
    if legacy:
        detail.update({"start_date": "2025-11-01", "end_date": "2025-11-03", "venue": "다른 장소"})
    labels = build_category_labels([{"code": "01090000", "path": ["관광", "축제·행사"]}])
    card = build_detail_card(_place_dto(kind="event", category="01090000", detail=detail), labels)
    assert isinstance(card, EventDetailCard)
    assert card.start_date == "2026-11-01"
    assert card.end_date == "2026-11-03"
    assert card.venue == "종묘"
    assert card.category_label == "축제·행사"


def test_event_card_never_invents_missing_canonical_period_or_venue() -> None:
    card = build_detail_card(
        _place_dto(
            kind="event",
            detail={"starts_on": None, "ends_on": "", "venue_name": " "},
        )
    )
    assert isinstance(card, EventDetailCard)
    assert (card.start_date, card.end_date, card.venue) == (None, None, None)


def test_place_card_renders_structured_business_hours() -> None:
    """Map은 영업시간을 Google 호환 구조(`FeatureOpeningHours`)로 준다 — 문자열만 읽던 카드가 이를 버렸다."""
    periods = [
        {"open": {"day": d, "time": "0900"}, "close": {"day": d, "time": "1800"}}
        for d in range(1, 7)
    ]
    card = build_detail_card(
        _place_dto(detail={"business_hours": {"timezone": "Asia/Seoul", "periods": periods}})
    )
    assert isinstance(card, PlaceDetailCard)
    assert card.business_hours is not None
    assert card.hours_summary is not None
    assert card.hours_summary.week == card.business_hours.splitlines()
    lines = card.business_hours.split("\n")
    assert lines[0] == "월요일: 09:00~18:00"
    assert lines[-1] == "일요일: 휴무"

    with_text = build_detail_card(
        _place_dto(detail={"business_hours": {"weekday_text": ["매일 10:00~20:00"], "periods": []}})
    )
    assert isinstance(with_text, PlaceDetailCard)
    assert with_text.business_hours == "매일 10:00~20:00"

    empty = build_detail_card(_place_dto(detail={"business_hours": {"periods": []}}))
    assert isinstance(empty, PlaceDetailCard)
    assert empty.business_hours is None


# ── kor-travel-transport 조회 키(ADR-086) ────────────────────────────────────


def _transport_dto(ref: Any) -> dict[str, Any]:
    return {"feature_id": "f-1", "kind": "place", "name": "김포국제공항", "transport_ref": ref}


def test_transport_ref_airport_and_availability_follows_exports() -> None:
    from app.schemas.feature import AirportTransportRef, PlaceDetailCard
    from app.services.feature_detail import apply_transport_availability

    card = build_detail_card(_transport_dto({"kind": "airport", "iata_code": "GMP"}))
    assert isinstance(card, PlaceDetailCard)
    assert isinstance(card.transport_ref, AirportTransportRef)
    assert card.transport_ref.icao_code is None
    apply_transport_availability(card, exports_enabled=False)
    assert card.airport_insights_available is False
    apply_transport_availability(card, exports_enabled=True)
    assert card.airport_insights_available is True
    assert card.station_timetable_available is False


def _rest_area_dto(**overrides: Any) -> dict[str, Any]:
    dto: dict[str, Any] = {
        "feature_id": "0b9f6c1e-0000-4000-8000-000000000001",
        "kind": "place",
        "name": "기흥휴게소",
        "category": "06040101",
        "lon": 127.1,
        "lat": 37.2,
    }
    dto.update(overrides)
    return dto


_REST_AREA_REF = {
    "kind": "rest_area",
    "natural_key": "평택(평택)::::",
    "state_feature_id": "f_global_p_0123456789abcdef",
    "std_rest_code": "000123",
}


@pytest.mark.parametrize(
    ("overrides", "state_enabled", "expected"),
    [
        # Map #1604 transport_ref가 있으면 켠다(상태 id로 바로 부른다) — 좌표와 무관하다.
        ({"transport_ref": _REST_AREA_REF}, True, True),
        ({"transport_ref": _REST_AREA_REF, "lon": None, "lat": None}, True, True),
        # T-REST-AREA-REF ②: 키가 없으면 이름·좌표가 있어도 칸이 없다(이름 매칭 폴백 없음 — 기본 카드만).
        ({}, True, False),
        # Transport를 부를 수 없는 배포(플래그 꺼짐 또는 service token 없는 client) — 칸도 요청도 없다.
        ({}, False, False),
        ({"transport_ref": _REST_AREA_REF}, False, False),
        # 고속도로 휴게소가 아닌 장소(음식점).
        ({"category": "02010000", "transport_ref": _REST_AREA_REF}, True, False),
        # 부모 코드(06040100)는 transport 휴게소 상태가 있는 분류가 아니다 — Map은 06040101만 적재한다.
        ({"category": "06040100", "transport_ref": _REST_AREA_REF}, True, False),
    ],
)
def test_rest_area_availability(
    overrides: dict[str, Any], state_enabled: bool, expected: bool
) -> None:
    from app.schemas.feature import PlaceDetailCard
    from app.services.feature_detail import apply_transport_availability

    card = build_detail_card(_rest_area_dto(**overrides))
    assert isinstance(card, PlaceDetailCard)
    apply_transport_availability(
        card,
        exports_enabled=True,
        state_enabled=state_enabled,
    )
    assert card.rest_area_insights_available is expected
    apply_transport_availability(card, exports_enabled=False, state_enabled=True)
    assert card.rest_area_insights_available is False
    assert card.airport_insights_available is False


def test_rest_area_transport_ref_is_typed_and_bad_keys_are_dropped() -> None:
    """Map #1604 `transport_ref.kind="rest_area"` — 아직 vendored 계약 밖이라 선택으로 받는다(#844 방식)."""
    from app.schemas.feature import PlaceDetailCard, RestAreaTransportRef

    card = build_detail_card(_rest_area_dto(transport_ref=_REST_AREA_REF))
    assert isinstance(card, PlaceDetailCard)
    assert isinstance(card.transport_ref, RestAreaTransportRef)
    assert card.transport_ref.state_feature_id == "f_global_p_0123456789abcdef"
    # 경로에 넣을 수 없는 상태 id는 키째 버린다(카드는 그대로 — 휴게소 칸은 없다).
    bad = build_detail_card(
        _rest_area_dto(transport_ref={**_REST_AREA_REF, "state_feature_id": "../status"})
    )
    assert isinstance(bad, PlaceDetailCard)
    assert bad.transport_ref is None


def _fuel_station_dto(**overrides: Any) -> dict[str, Any]:
    dto: dict[str, Any] = {
        "feature_id": "0b9f6c1e-0000-4000-8000-000000000002",
        "kind": "place",
        "name": "SK 세종대로주유소",
        "category": "06020000",
        "lon": 126.97,
        "lat": 37.57,
    }
    dto.update(overrides)
    return dto


#: Map #1639 `transport_ref.kind="fuel_station"` — 그 밖의 필드는 없다(Map 쪽 extra=forbid).
_FUEL_STATION_REF = {
    "kind": "fuel_station",
    "natural_key": "A0017055",
    "state_feature_id": "f_global_p_3c0c2820e96d28d3",
}


@pytest.mark.parametrize(
    ("overrides", "state_enabled", "expected"),
    [
        # 검색·PG 장소 카드로 연 주유소 — Map 주유소 상태 id로 유가 칸을 켠다(좌표와 무관).
        ({"transport_ref": _FUEL_STATION_REF}, True, True),
        ({"transport_ref": _FUEL_STATION_REF, "lon": None, "lat": None}, True, True),
        # 키가 없으면(Map #1639 전 배포) 칸이 없다 — PG place id(UUID)로는 부르지 않는다.
        ({}, True, False),
        # Transport를 부를 수 없는 배포(플래그 꺼짐 또는 service token 없는 client).
        ({"transport_ref": _FUEL_STATION_REF}, False, False),
        # 주유소가 아닌 장소에 주유소 키가 붙어 와도 켜지 않는다.
        ({"category": "02010000", "transport_ref": _FUEL_STATION_REF}, True, False),
        # 휴게소 분류에 주유소 키 — 휴게소 칸도 주유소 칸도 켜지 않는다(kind·분류가 함께 맞아야 한다).
        ({"category": "06040101", "transport_ref": _FUEL_STATION_REF}, True, False),
        # 주유소 분류에 휴게소 키.
        ({"transport_ref": _REST_AREA_REF}, True, False),
    ],
)
def test_fuel_station_availability(
    overrides: dict[str, Any], state_enabled: bool, expected: bool
) -> None:
    from app.schemas.feature import PlaceDetailCard
    from app.services.feature_detail import apply_transport_availability

    card = build_detail_card(_fuel_station_dto(**overrides))
    assert isinstance(card, PlaceDetailCard)
    apply_transport_availability(
        card,
        exports_enabled=True,
        state_enabled=state_enabled,
    )
    assert card.fuel_station_insights_available is expected
    apply_transport_availability(card, exports_enabled=False, state_enabled=True)
    assert card.fuel_station_insights_available is False
    assert card.rest_area_insights_available is False
    assert card.airport_insights_available is False


@pytest.mark.parametrize(
    "bad_ref",
    [
        # 경로에 넣을 수 없는 상태 id.
        {**_FUEL_STATION_REF, "state_feature_id": "../status"},
        {**_FUEL_STATION_REF, "state_feature_id": ""},
        {**_FUEL_STATION_REF, "state_feature_id": "f" * 129},
        # 필수 키 없음·빈 값.
        {"kind": "fuel_station", "natural_key": "A0017055"},
        {"kind": "fuel_station", "state_feature_id": "f_global_p_3c0c2820e96d28d3"},
        {**_FUEL_STATION_REF, "natural_key": ""},
        # 모르는 kind.
        {**_FUEL_STATION_REF, "kind": "ev_charger"},
    ],
)
def test_fuel_station_transport_ref_bad_keys_are_dropped(bad_ref: dict[str, Any]) -> None:
    """어긋난 키는 키째 null — 카드는 그대로이고 유가 칸만 없다."""
    from app.schemas.feature import PlaceDetailCard
    from app.services.feature_detail import apply_transport_availability

    card = build_detail_card(_fuel_station_dto(transport_ref=bad_ref))
    assert isinstance(card, PlaceDetailCard)
    assert card.transport_ref is None
    apply_transport_availability(card, exports_enabled=True, state_enabled=True)
    assert card.fuel_station_insights_available is False


def test_fuel_station_transport_ref_is_typed() -> None:
    """Map #1639 `transport_ref.kind="fuel_station"` — 아직 vendored 계약 밖이라 선택으로 받는다(#849 방식)."""
    from app.schemas.feature import FuelStationTransportRef, PlaceDetailCard

    card = build_detail_card(_fuel_station_dto(transport_ref=_FUEL_STATION_REF))
    assert isinstance(card, PlaceDetailCard)
    assert isinstance(card.transport_ref, FuelStationTransportRef)
    assert card.transport_ref.state_feature_id == "f_global_p_3c0c2820e96d28d3"
    assert card.transport_ref.natural_key == "A0017055"
    assert card.model_dump(mode="json")["transport_ref"] == _FUEL_STATION_REF


def test_transport_ref_digit_iata_is_kept_but_not_callable() -> None:
    """Map은 IATA를 `[A-Z0-9]{3}`으로 내지만 transport 경로는 영문 3자만 받는다 — 키는 싣고 칸은 켜지 않는다."""
    from app.schemas.feature import PlaceDetailCard
    from app.services.feature_detail import apply_transport_availability

    card = build_detail_card(_transport_dto({"kind": "airport", "iata_code": "A1B"}))
    assert isinstance(card, PlaceDetailCard)
    apply_transport_availability(card, exports_enabled=True)
    assert card.transport_ref is not None
    assert card.airport_insights_available is False


def test_transport_ref_ferry_port_opens_only_its_timetable() -> None:
    from app.schemas.feature import FerryPortTransportRef, PlaceDetailCard
    from app.services.feature_detail import apply_transport_availability

    ref = {"kind": "ferry_port", "port_key": "mof:P1", "source": "mof", "port_id": "P1"}
    card = build_detail_card(_transport_dto(ref))
    assert isinstance(card, PlaceDetailCard)
    assert isinstance(card.transport_ref, FerryPortTransportRef)
    for state_enabled in (False, True):
        apply_transport_availability(card, exports_enabled=True, state_enabled=state_enabled)
        assert card.ferry_timetable_available is state_enabled
    assert card.airport_insights_available is False
    assert card.station_timetable_available is False


def test_transport_ref_is_only_for_place_cards() -> None:
    card = build_detail_card(
        {
            "feature_id": "f-2",
            "kind": "event",
            "name": "축제",
            "transport_ref": {"kind": "airport", "iata_code": "GMP"},
        }
    )
    assert "transport_ref" not in card.model_dump()


def test_fuel_keeps_original_hours_without_new_projection() -> None:
    raw = {"periods": [{"open": {"day": 5, "time": "2000"}, "close": {"day": 6, "time": "0200"}}]}
    card = build_detail_card(_place_dto(category="06020000", detail={"business_hours": raw}))
    assert isinstance(card, PlaceDetailCard)
    assert "hours_summary" not in card.model_dump()
    assert card.business_hours and card.business_hours.splitlines()[4:6] == [
        "금요일: 20:00~02:00",
        "토요일: 휴무",
    ]


def test_venue_versus_record_and_video_time_links() -> None:
    from app.services.feature_detail import build_detail_card

    card = build_detail_card(
        {
            "feature_id": "sample",
            "name": "도서",
            "kind": "place",
            "detail": {
                "place_kind": "heritage_site",
                "videos": [
                    {
                        "video_id": "abcdefgh_12",
                        "starts": ["00:01:10", "01:10", "00:00", "not-a-time"],
                    },
                    {"video_id": "https://example.com"},
                ],
            },
            "curations": [
                {
                    "status": "included",
                    "title": "왕가의 길",
                    "collection_key": "heritage-visit-campaign:royal-family-route:current",
                    "provider": "korea-heritage-agency",
                    "source_name": "국가유산진흥원",
                    "source_url": "javascript:alert(1)",
                },
                {
                    "status": "included",
                    "title": "우리끼리 명단",
                    "collection_key": "private:1",
                    "provider": "someone",
                    "source_name": "개인",
                    "source_url": "https://example.test/",
                },
            ],
        }
    )
    assert card.kind == "place" and card.heritage_record
    assert card.official_collections == ["왕가의 길"]
    assert [(source.name, source.url) for source in card.collection_sources] == [
        ("국가유산진흥원", None)
    ]
    assert [video.starts for video in card.videos] == [[0, 70]]
