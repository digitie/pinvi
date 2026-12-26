"""Map `visitor_info`(ADR-126) → 상세 카드 `introduction`·`visit_guide` 투영과 장소 영업 정보 추출."""

from __future__ import annotations

import json
import os
from datetime import date
from pathlib import Path
from typing import Any

import pytest

from app.core.config import Settings, settings
from app.schemas.feature import EventDetailCard, PlaceDetailCard
from app.services.feature_detail import apply_transport_availability, build_detail_card
from app.services.poi_place_details import extract_place_details
from app.services.source_introduction import (
    guide_text,
    image_license_type,
    source_image_url,
    visit_guide,
    visitor_introduction,
)

_IMG1 = "https://tong.visitkorea.or.kr/cms/resource/01/1_image2_1.jpg"
_IMG2 = "http://tong.visitkorea.or.kr/cms/resource/02/2_image2_1.jpg"


def _license(kogl: int, *, attribution: str = "한국관광공사") -> dict[str, Any]:
    return {
        "attribution": attribution,
        "kogl_type": kogl,
        "label": f"공공누리 제{kogl}유형",
        "derivatives_allowed": kogl in (0, 1, 2),
        "commercial_allowed": kogl in (0, 1, 3),
    }


def _tourapi_info(**over: Any) -> dict[str, Any]:
    info: dict[str, Any] = {
        "source": "tourapi",
        "attribution": "한국관광공사",
        "description": "괴산호를 따라 이어진 옛길이다.\n산막이마을까지 걷는다.",
        "usage_hours": "09:00~18:00<br>(입장마감 17:00)",
        "rest_days": "연중무휴",
        "parking": "가능(대형 20대)",
        "parking_fee": "소형 3,000원",
        "fee_text": "무료",
        "inquiry": "043-830-3114",
        "pet_note": "불가",
        "images": [
            {"url": _IMG1, "thumbnail_url": _IMG1, "license": _license(3)},
            {"url": _IMG2, "caption": "산막이옛길 출렁다리", "license": _license(1)},
        ],
        "accessibility": [
            {
                "group": "physical",
                "facility": "parking",
                "label": "주차",
                "text": "장애인 주차 2면",
            },
            {"group": "visual", "facility": "braile_block", "label": "점자블록", "text": "입구"},
        ],
        # Map은 2026-11-30부터 반려동물 상세(pet_policy)를 내지 않는다(ADR-126 개정). 옛 Map 응답에 남아 있어도
        # 이용 안내는 그 키를 읽지 않는다.
        "pet_policy": {"companion_type": "일부구역 동반가능", "allowed_pets": "소형견"},
    }
    info.update(over)
    return {key: value for key, value in info.items() if value is not None}


def _dto(info: dict[str, Any] | None, *, kind: str = "place", **over: Any) -> dict[str, Any]:
    dto: dict[str, Any] = {
        "feature_id": "01a1c43c-f414-77d4-8e4e-addb3b650f56",
        "kind": kind,
        "name": "산막이옛길",
        "category": "01080500",
        "lon": 127.87,
        "lat": 36.76,
        "address": {"road": "충북 괴산군 칠성면 산막이옛길 88"},
        "urls": {},
        "detail": {"facility_info": {}},
        "visitor_info": info,
    }
    dto.update(over)
    return dto


# ── 출처 소개(introduction) ───────────────────────────────────────────────


def test_tourapi_gallery_keeps_per_image_license_and_https_upgrade() -> None:
    intro = visitor_introduction(_tourapi_info(), name="산막이옛길")
    assert intro is not None
    assert intro.provider == "tourapi"
    assert intro.attribution == "한국관광공사"
    assert intro.overview == "괴산호를 따라 이어진 옛길이다.\n산막이마을까지 걷는다."
    first, second = intro.images
    assert (first.url, first.alt, first.kogl_type, first.no_derivatives) == (
        _IMG1,
        "산막이옛길 대표 사진",
        3,
        True,
    )
    assert first.license_label == "공공누리 제3유형: 출처표시 + 변경금지"
    assert first.license_url == "https://www.kogl.or.kr/info/licenseType3.do"
    # 갤러리 이미지는 다른 유형일 수 있다 — 이미지마다 따로 붙는다. http는 같은 주소 https로.
    assert second.url == _IMG2.replace("http://", "https://")
    assert second.alt == "산막이옛길 출렁다리"
    assert (second.kogl_type, second.no_derivatives) == (1, False)
    assert second.license_url == "https://www.kogl.or.kr/info/licenseType1.do"


def test_gallery_is_capped_at_ten_and_deduplicated() -> None:
    images = [
        {"url": f"https://tong.visitkorea.or.kr/cms/{i}.jpg", "license": _license(1)}
        for i in range(14)
    ]
    images.insert(1, dict(images[0]))
    intro = visitor_introduction(_tourapi_info(images=images), name="x")
    assert intro is not None
    assert len(intro.images) == 10
    assert len({image.url for image in intro.images}) == 10
    assert intro.images[1].alt == "x 사진 2"


@pytest.mark.parametrize(
    "license_value",
    [
        None,
        {},
        {**_license(3), "derivatives_allowed": True},  # 유형과 모순
        {**_license(1), "commercial_allowed": False},
        {**_license(1), "kogl_type": 5},
        {**_license(1), "kogl_type": True},
        {**_license(1), "kogl_type": "1"},
    ],
)
def test_image_license_fails_closed(license_value: Any) -> None:
    assert image_license_type(license_value) is None
    intro = visitor_introduction(
        _tourapi_info(images=[{"url": _IMG1, "license": license_value}]), name="x"
    )
    assert intro is not None
    assert intro.images == []
    assert intro.overview is not None


def test_kogl_type0_free_use_is_shown() -> None:
    """제0유형(자유이용, 2026-01-28 신설)은 소유자 결정(2026-11-29, ADR-080)으로 싣는다."""
    assert image_license_type(_license(0)) == 0
    intro = visitor_introduction(
        _tourapi_info(images=[{"url": _IMG1, "license": _license(0)}]), name="x"
    )
    assert intro is not None
    (image,) = intro.images
    assert (image.kogl_type, image.no_derivatives) == (0, False)
    assert image.license_label == "공공누리 제0유형: 자유이용"
    assert image.license_url == "https://www.kogl.or.kr/info/licenseType0.do"


@pytest.mark.parametrize(("kogl", "no_derivatives"), [(2, False), (4, True)])
def test_noncommercial_only_images_follow_the_setting(
    monkeypatch: pytest.MonkeyPatch, kogl: int, no_derivatives: bool
) -> None:
    """제2·4유형(상업적 이용금지)은 PinVi가 상업 서비스가 아닌 동안(기본 true) 싣고, 상용화로 설정을
    끄면 코드 수정 없이 빠진다(ADR-080). 제0·1·3유형은 설정과 상관없이 싣는다."""
    info = _tourapi_info(
        images=[
            {"url": _IMG1, "license": _license(kogl)},
            {"url": "https://tong.visitkorea.or.kr/cms/0.jpg", "license": _license(0)},
            {"url": "https://tong.visitkorea.or.kr/cms/1.jpg", "license": _license(1)},
            {"url": "https://tong.visitkorea.or.kr/cms/3.jpg", "license": _license(3)},
        ]
    )
    monkeypatch.setattr(settings, "pinvi_kogl_noncommercial_images_enabled", True)
    intro = visitor_introduction(info, name="x")
    assert intro is not None
    assert [image.kogl_type for image in intro.images] == [kogl, 0, 1, 3]
    assert intro.images[0].no_derivatives is no_derivatives
    assert intro.images[0].license_url == f"https://www.kogl.or.kr/info/licenseType{kogl}.do"

    monkeypatch.setattr(settings, "pinvi_kogl_noncommercial_images_enabled", False)
    assert image_license_type(_license(kogl)) is None
    intro = visitor_introduction(info, name="x")
    assert intro is not None
    assert [image.kogl_type for image in intro.images] == [0, 1, 3]


def test_noncommercial_images_default_on() -> None:
    """기본값이 소유자 결정값(true)이다 — env를 주지 않은 배포도 제2·4유형을 보인다."""
    assert Settings.model_fields["pinvi_kogl_noncommercial_images_enabled"].default is True


def test_deprecated_top_level_license_mirrors_first_image() -> None:
    """#809 클라이언트 호환 — 최상위 공공누리 표시는 첫 이미지 값이다(이미지가 없으면 null)."""
    intro = visitor_introduction(_tourapi_info(), name="x")
    assert intro is not None
    assert intro.kogl_type == 3
    assert intro.license_label == intro.images[0].license_label
    assert intro.license_url == "https://www.kogl.or.kr/info/licenseType3.do"
    text_only = visitor_introduction(_tourapi_info(images=None), name="x")
    assert text_only is not None
    assert (text_only.kogl_type, text_only.license_label, text_only.license_url) == (
        None,
        None,
        None,
    )


def test_disallowed_image_host_dropped() -> None:
    intro = visitor_introduction(
        _tourapi_info(images=[{"url": "https://evil.example/a.jpg", "license": _license(1)}]),
        name="x",
    )
    assert intro is not None
    assert intro.images == []


def test_heritage_description_only_never_images() -> None:
    """국가유산 이미지는 라이선스 코드 미확인 — Map이 실어도 PinVi는 허용 호스트가 없어 싣지 않는다."""
    info = {
        "source": "krheritage",
        "attribution": "다른 문구",
        "description": "<삼국유사>에 전하는 절터이다.",
        "images": [{"url": "https://www.khs.go.kr/a.jpg", "license": _license(1)}],
    }
    intro = visitor_introduction(info, name="황룡사지")
    assert intro is not None
    assert intro.provider == "krheritage"
    # 출처는 원천별 고정 문구 — Map 값으로 바꾸지 않는다.
    assert intro.attribution == "국가유산청, www.khs.go.kr"
    assert intro.overview == "<삼국유사>에 전하는 절터이다."
    assert intro.images == []
    # 유형 확인 이미지는 한국관광공사 이미지 서버만 받는다(원천과 상관없이 — ADR-085).
    assert source_image_url("https://www.khs.go.kr/a.jpg") is None


def test_heritage_flat_image_url_is_ignored_when_visitor_info_present() -> None:
    dto = _dto(
        {"source": "krheritage", "attribution": "국가유산청", "description": "설명"},
        detail={"facility_info": {"image_url": "https://www.khs.go.kr/a.jpg"}},
    )
    card = build_detail_card(dto)
    assert isinstance(card, PlaceDetailCard)
    assert card.introduction is not None
    assert card.introduction.images == []


# ── 공공누리 유형 미확인 국가유산 이미지(Map ADR-126 개정 2026-11-29, 내부 테스트 단계) ──────────

_KHS = "http://www.khs.go.kr/unisearch/images/national_treasure/"


def _heritage_info(**over: Any) -> dict[str, Any]:
    """Map `PlaceVisitorInfo.unverified_images` 모양(`UnverifiedPlaceImage`)."""
    info: dict[str, Any] = {
        "source": "krheritage",
        "attribution": "국가유산청, www.khs.go.kr",
        "description": "조선시대 한양도성의 정문이다.",
        "unverified_images": [
            {
                "url": f"{_KHS}2685609.jpg",
                "caption": "봄 숭례문(2015)",
                "attribution": "국가유산청, www.khs.go.kr",
                "source_license_code": "B/F",
                "derivatives_allowed": False,
                "commercial_allowed": False,
            },
            {
                "url": f"{_KHS}2685654.jpg",
                "attribution": "다른 문구",
                "source_license_code": "D/F",
                "derivatives_allowed": False,
                "commercial_allowed": False,
            },
        ],
    }
    info.update(over)
    return info


def test_unverified_heritage_images_are_shown_with_attribution_and_notice(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "pinvi_unverified_heritage_images_enabled", True)
    intro = visitor_introduction(_heritage_info(), name="서울 숭례문")
    assert intro is not None
    assert intro.images == []  # 유형 확인 목록과 섞지 않는다 — 옛 화면은 그리지 않는다
    assert intro.kogl_type is None
    first, second = intro.unverified_images
    # 원천 URL은 http — 같은 경로 https로 올린다(호스트는 *.khs.go.kr만).
    assert first.url == f"{_KHS.replace('http://', 'https://')}2685609.jpg"
    assert first.alt == "봄 숭례문(2015)"
    assert first.source_license_code == "B/F"
    assert first.no_derivatives is True
    assert first.notice == "공공누리 유형 확인 중(내부 테스트용)"
    # 출처는 원천별 PinVi 고정 문구 — Map 값으로 바꾸지 않는다.
    assert first.attribution == second.attribution == "국가유산청, www.khs.go.kr"
    assert second.alt == "서울 숭례문 사진 2"


def test_unverified_heritage_images_follow_the_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "pinvi_unverified_heritage_images_enabled", False)
    intro = visitor_introduction(_heritage_info(), name="x")
    assert intro is not None
    assert intro.unverified_images == []
    assert intro.overview == "조선시대 한양도성의 정문이다."
    # 이미지뿐이던 안내는 끄면 통째로 없다.
    assert visitor_introduction(_heritage_info(description=None), name="x") is None


def test_unverified_images_default_on() -> None:
    """기본값이 소유자 결정값(true)이다 — env를 주지 않은 배포도 국가유산 이미지를 보인다(내부 테스트 단계)."""
    assert Settings.model_fields["pinvi_unverified_heritage_images_enabled"].default is True


@pytest.mark.parametrize(
    "image",
    [
        {"url": "https://evil.example/a.jpg"},  # 허용 호스트 밖
        {"url": "https://www.khs.go.kr.evil.example/a.jpg"},
        {"url": "https://img.khs.go.kr/a.jpg"},  # 실측 호스트(www.khs.go.kr) 정확 일치만
        {"url": "https://www.khs.go.kr:8443/a.jpg"},
        {"url": "javascript:alert(1)"},
        {"url": f"{_KHS}a.jpg", "derivatives_allowed": True},  # 유형을 모른다면서 변경 허용 — 모순
        {"url": f"{_KHS}a.jpg", "commercial_allowed": True},
        "not-a-dict",
    ],
)
def test_unverified_images_fail_closed(monkeypatch: pytest.MonkeyPatch, image: Any) -> None:
    monkeypatch.setattr(settings, "pinvi_unverified_heritage_images_enabled", True)
    intro = visitor_introduction(_heritage_info(unverified_images=[image]), name="x")
    assert intro is not None
    assert intro.unverified_images == []


def test_unverified_images_only_for_known_sources(monkeypatch: pytest.MonkeyPatch) -> None:
    """미확인 이미지를 받는 원천은 국가유산뿐이다 — TourAPI 응답에 같은 키가 와도 무시한다."""
    monkeypatch.setattr(settings, "pinvi_unverified_heritage_images_enabled", True)
    info = _tourapi_info(
        unverified_images=[{"url": "https://tong.visitkorea.or.kr/cms/u.jpg", "attribution": "x"}]
    )
    intro = visitor_introduction(info, name="x")
    assert intro is not None
    assert intro.unverified_images == []


def test_unverified_images_are_capped_and_deduplicated(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "pinvi_unverified_heritage_images_enabled", True)
    images = [{"url": f"{_KHS}{i}.jpg", "attribution": "x"} for i in range(14)]
    images.insert(1, dict(images[0]))
    intro = visitor_introduction(_heritage_info(unverified_images=images), name="x")
    assert intro is not None
    assert len(intro.unverified_images) == 10
    assert len({image.url for image in intro.unverified_images}) == 10


def test_museum_and_forest_sources() -> None:
    museum = visitor_introduction(
        {
            "source": "datagokr_museum",
            "attribution": "x",
            "description": "근현대 미술 소장품",
            "reference_date": "2026-05-31",
        },
        name="미술관",
    )
    assert museum is not None
    assert museum.attribution == "공공데이터포털 전국박물관미술관정보표준데이터"
    assert museum.reference_date == date(2026, 5, 31)
    guide = visit_guide(
        {
            "source": "krforest_recreation_forest",
            "attribution": "x",
            "fee_text": "어른 1,000원",
            "facilities": "숲속의집\n산책로",
            "capacity": "300명",
            "accommodation_available": True,
        }
    )
    assert guide is not None
    assert guide.attribution == "공공데이터포털 전국휴양림표준데이터"
    assert guide.facilities == "숲속의집\n산책로"
    assert guide.accommodation_available is True


def test_unknown_source_is_not_projected() -> None:
    info = {"source": "new_source", "attribution": "x", "description": "소개", "fee_text": "무료"}
    assert visitor_introduction(info, name="x") is None
    assert visit_guide(info) is None


def test_nothing_to_show_is_none() -> None:
    info = {"source": "tourapi", "attribution": "한국관광공사"}
    assert visitor_introduction(info, name="x") is None
    assert visit_guide(info) is None


# ── 이용 안내(visit_guide) ───────────────────────────────────────────────


@pytest.mark.parametrize(
    ("source", "shown"),
    [
        (
            "[하절기]- 09:00~18:00 (입장 마감 17:00)[동절기]- 09:00~17:00",
            "[하절기]\n- 09:00~18:00 (입장 마감 17:00)\n[동절기]\n- 09:00~17:00",
        ),
        ("[숙박시설]- 입실 15:00- 퇴실 11:00", "[숙박시설]\n- 입실 15:00\n- 퇴실 11:00"),
        ("- 평일 09:00- 18:00- 주말 휴관", "- 평일 09:00- 18:00\n- 주말 휴관"),
        ("[평일]- 월- 금 09:00", "[평일]\n- 월- 금 09:00"),
        ("월- 금 09:00- 18:00", "월- 금 09:00- 18:00"),
        ("주차[유료] 가능", "주차[유료] 가능"),
        ("[하절기]- 09:00<br>[동절기]- 10:00", "[하절기]- 09:00\n[동절기]- 10:00"),
    ],
)
def test_a_list_glued_by_the_source_is_split_into_lines(source: str, shown: str) -> None:
    text = guide_text(source)
    assert text == shown
    assert text.replace("\n", "") == source.replace("<br>", "")


def test_visit_guide_fields_badges_and_text_cleanup() -> None:
    guide = visit_guide(_tourapi_info())
    assert guide is not None
    assert guide.provider == "tourapi"
    assert guide.attribution == "한국관광공사"
    assert guide.usage_hours == "09:00~18:00\n(입장마감 17:00)"
    assert guide.rest_days == "연중무휴"
    assert guide.parking_fee == "소형 3,000원"
    assert guide.pet_note == "불가"
    assert [(a.group, a.facility, a.label) for a in guide.accessibility] == [
        ("physical", "parking", "주차"),
        ("visual", "braile_block", "점자블록"),
    ]
    assert "pet_policy" not in guide.model_dump()


def test_visit_guide_fees_ignore_unknown_and_invalid() -> None:
    guide = visit_guide(
        {
            "source": "datagokr_museum",
            "attribution": "x",
            "fees": [
                {"audience": "adult", "amount_krw": 2000},
                {"audience": "senior", "amount_krw": 500},
                {"audience": "youth", "amount_krw": True},
                {"audience": "youth", "amount_krw": 1000},
                {"audience": "adult", "amount_krw": 3000},
                {"audience": "child", "amount_krw": 0},
            ],
        }
    )
    assert guide is not None
    assert [(fee.audience, fee.amount_krw) for fee in guide.fees] == [
        ("adult", 2000),
        ("youth", 1000),
        ("child", 0),
    ]


def test_visit_guide_drops_unknown_accessibility_and_ignores_pet_policy() -> None:
    guide = visit_guide(
        {
            "source": "tourapi",
            "attribution": "x",
            "accessibility": [
                {"group": "elderly", "facility": "x", "label": "x", "text": "x"},
                {"group": "hearing", "facility": "Bad-Code", "label": "x", "text": "x"},
                {"group": "hearing", "facility": "guide", "label": " ", "text": "x"},
                {
                    "group": "infant_family",
                    "facility": "stroller",
                    "label": "유모차",
                    "text": "대여",
                },
            ],
            "pet_policy": {"notes": "실내 불가"},
        }
    )
    assert guide is not None
    assert [a.facility for a in guide.accessibility] == ["stroller"]
    assert "pet_policy" not in guide.model_dump()


def test_visit_guide_with_only_pet_policy_is_none() -> None:
    """옛 Map 응답의 반려동물 상세만 있으면 보여 줄 이용 안내가 없다(Map ADR-126 개정 2026-11-30)."""
    assert (
        visit_guide(
            {
                "source": "tourapi",
                "attribution": "x",
                "pet_policy": {"companion_type": "동반가능"},
            }
        )
        is None
    )


def test_visit_guide_overlong_text_omitted_not_truncated() -> None:
    guide = visit_guide(
        {"source": "tourapi", "attribution": "x", "parking": "가" * 2001, "inquiry": "문의"}
    )
    assert guide is not None
    assert guide.parking is None
    assert guide.inquiry == "문의"


# ── 상세 카드 ──────────────────────────────────────────────────────────


def test_place_card_prefers_visitor_info_over_flat_keys() -> None:
    dto = _dto(
        _tourapi_info(),
        detail={
            "facility_info": {
                "tourapi_content_id": "1",
                "overview": "옛 평면 소개",
                "image_url": "https://tong.visitkorea.or.kr/old.jpg",
                "license": "Type1",
            }
        },
    )
    card = build_detail_card(dto)
    assert isinstance(card, PlaceDetailCard)
    assert card.introduction is not None
    assert card.introduction.overview == "괴산호를 따라 이어진 옛길이다.\n산막이마을까지 걷는다."
    assert card.introduction.images[0].url == _IMG1
    assert card.visit_guide is not None
    dumped = card.model_dump(mode="json")
    assert dumped["visit_guide"]["accessibility"][0]["label"] == "주차"
    assert dumped["introduction"]["images"][0]["license_label"].startswith("공공누리 제3유형")


def test_place_card_falls_back_to_flat_keys_without_visitor_info() -> None:
    dto = _dto(
        None,
        detail={
            "facility_info": {
                "tourapi_content_id": "1",
                "overview": "옛 평면 소개",
                "image_url": "http://tong.visitkorea.or.kr/old.jpg",
                "license": "Type3",
            }
        },
    )
    del dto["visitor_info"]
    card = build_detail_card(dto)
    assert isinstance(card, PlaceDetailCard)
    assert card.introduction is not None
    assert card.introduction.overview == "옛 평면 소개"
    assert card.introduction.images[0].url == "https://tong.visitkorea.or.kr/old.jpg"
    assert card.introduction.images[0].no_derivatives is True
    assert card.visit_guide is None


def test_festival_event_card_gets_introduction() -> None:
    info = {
        "source": "tourapi",
        "attribution": "한국관광공사",
        "description": "벚꽃이 피는 봄 축제",
        "images": [{"url": _IMG1, "license": _license(1)}],
    }
    card = build_detail_card(_dto(info, kind="event", name="진해군항제"))
    assert isinstance(card, EventDetailCard)
    assert card.introduction is not None
    assert card.introduction.overview == "벚꽃이 피는 봄 축제"
    assert card.introduction.images[0].alt == "진해군항제 대표 사진"
    assert card.visit_guide is None


def test_event_without_visitor_info_has_no_introduction() -> None:
    card = build_detail_card(_dto(None, kind="event"))
    assert isinstance(card, EventDetailCard)
    assert card.introduction is None
    assert card.visit_guide is None


# ── 여행 장소 영업 정보(trip_poi_place_details) ─────────────────────────────


_TODAY = date(2026, 11, 27)


def test_place_details_read_hours_and_rest_days_from_visitor_info() -> None:
    dto = _dto(
        _tourapi_info(),
        detail={"facility_info": {"usetime": "옛 평면 시간", "restdate": "옛 평면 휴무"}},
    )
    extracted = extract_place_details(dto, today=_TODAY)
    assert extracted.opening_hours == ["09:00~18:00\n(입장마감 17:00)"]
    assert extracted.closed_days == "연중무휴"
    # visitor_info에서 온 값은 실제 원천을 출처로 남긴다(화면 "출처: 한국관광공사").
    assert extracted.sources() == {"opening_hours": "tourapi", "closed_days": "tourapi"}


def test_place_details_museum_source_recorded() -> None:
    dto = _dto(
        {"source": "datagokr_museum", "attribution": "x", "usage_hours": "09:00~18:00"},
        detail={"facility_info": {"rstde_info": "매주 월요일"}},
    )
    extracted = extract_place_details(dto, today=_TODAY)
    assert extracted.sources()["opening_hours"] == "datagokr_museum"
    # 휴무는 옛 평면 키에서 왔으므로 Map 출처 그대로다.
    assert extracted.closed_days == "매주 월요일"
    assert extracted.sources()["closed_days"] == "kor_travel_map"


def test_place_details_ignore_unknown_visitor_source() -> None:
    dto = _dto(
        {"source": "new_source", "attribution": "x", "usage_hours": "모름", "rest_days": "모름"},
        detail={"facility_info": {"usetime": "10:00~17:00"}},
    )
    extracted = extract_place_details(dto, today=_TODAY)
    assert extracted.opening_hours == ["10:00~17:00"]
    assert extracted.closed_days is None
    assert extracted.sources()["opening_hours"] == "kor_travel_map"


def test_place_details_structured_hours_still_win() -> None:
    dto = _dto(
        _tourapi_info(rest_days=None),
        detail={
            "business_hours": {"weekday_text": ["월요일: 09:00~18:00"]},
            "facility_info": {},
        },
    )
    extracted = extract_place_details(dto, today=_TODAY)
    assert extracted.opening_hours == ["월요일: 09:00~18:00"]
    assert extracted.sources()["opening_hours"] == "kor_travel_map"


def test_legacy_fuel_keeps_both_visitor_hours_and_rest_days() -> None:
    dto = _dto(
        _tourapi_info(usage_hours="06:00~22:00", rest_days="매주 일요일"),
        category="06020000",
    )
    extracted = extract_place_details(dto, today=_TODAY)
    assert extracted.opening_hours == ["06:00~22:00"]
    assert extracted.closed_days == "매주 일요일"
    assert extracted.sources()["opening_hours"] == "tourapi"
    assert extracted.sources()["closed_days"] == "tourapi"


def test_place_details_tourapi_hours_note_keeps_separate_rest_days() -> None:
    dto = _dto(
        _tourapi_info(usage_hours="상시 이용", rest_days="매월 둘째 화요일"),
        detail={"business_hours": {"source_text": "상시 이용", "partial": True}},
    )
    extracted = extract_place_details(dto, today=_TODAY)
    assert extracted.opening_hours == ["상시 이용"]
    assert extracted.closed_days == "매월 둘째 화요일"
    assert extracted.sources()["opening_hours"] == "kor_travel_map"
    assert extracted.sources()["closed_days"] == "tourapi"


def test_place_details_structured_closed_days_beat_visitor_rest_text() -> None:
    """구조화 영업시간을 썼으면 휴무도 구조화 값(쉬는 요일)을 원문 문장보다 앞세운다(출처 일관)."""
    periods = [
        {"open": {"day": day, "time": "0900"}, "close": {"day": day, "time": "1800"}}
        for day in range(2, 7)
    ]
    dto = _dto(
        _tourapi_info(),
        detail={"business_hours": {"periods": periods}, "facility_info": {}},
    )
    extracted = extract_place_details(dto, today=_TODAY)
    assert extracted.closed_days is not None
    assert extracted.closed_days.startswith("매주")
    assert "연중무휴" not in extracted.closed_days
    assert extracted.sources()["closed_days"] == "kor_travel_map"


def test_place_details_legacy_tourapi_keys_record_tourapi_origin() -> None:
    """visitor_info 없는 옛 Map 응답이라도 TourAPI 행의 평면 키 값은 한국관광공사가 원천이다."""
    dto = _dto(
        None,
        detail={
            "facility_info": {
                "tourapi_content_id": "1",
                "usetime": "09:00~18:00",
                "restdate": "연중무휴",
            }
        },
    )
    del dto["visitor_info"]
    extracted = extract_place_details(dto, today=_TODAY)
    assert extracted.sources() == {"opening_hours": "tourapi", "closed_days": "tourapi"}


def test_place_details_fall_back_to_flat_keys_without_visitor_info() -> None:
    dto = _dto(None, detail={"facility_info": {"usetime": "10:00~17:00", "restdate": "월요일"}})
    extracted = extract_place_details(dto, today=_TODAY)
    assert extracted.opening_hours == ["10:00~17:00"]
    assert extracted.closed_days == "월요일"


# ── 클라이언트 스키마 정합(golden) ───────────────────────────────────────────

_GOLDEN = Path(__file__).resolve().parents[4] / "apps/web/tests/fixtures/detail-card-golden.json"


def _golden_cards() -> list[dict[str, Any]]:
    full = _tourapi_info(
        reference_date="2026-11-01",
        discount="경로 무료",
        reservation="불필요",
        transport="괴산터미널에서 버스",
        facilities="화장실\n전망대",
        capacity="300명",
        accommodation_available=False,
        fees=[{"audience": "adult", "amount_krw": 2000}, {"audience": "child", "amount_krw": 0}],
    )
    wikipedia = {
        "source": "wikipedia",
        "language": "ko",
        "title": "산막이옛길",
        "source_url": "https://ko.wikipedia.org/wiki/%EC%82%B0%EB%A7%89%EC%9D%B4%EC%98%9B%EA%B8%B8",
        "revision_id": 123,
        "revision_url": "https://ko.wikipedia.org/w/index.php?oldid=123",
        "revision_timestamp": "2026-10-02T11:20:00+00:00",
        "wikidata_id": "Q12345",
        "attribution": "위키백과 '산막이옛길' 문서 도입부 발췌(평문) · CC BY-SA 4.0",
        "license": {
            "kind": "cc_by_sa_4_0",
            "name": "CC BY-SA 4.0",
            "url": "https://creativecommons.org/licenses/by-sa/4.0/deed.ko",
            "attribution_required": True,
            "share_alike": True,
            "derivatives_allowed": True,
            "commercial_allowed": True,
        },
        "description": "산막이옛길은 충청북도 괴산군에 있는 산책로이다.",
        "truncated_fields": [],
        "retrieved_at": "2026-11-29T03:10:00+09:00",
    }
    # Map ADR-133 판별 union — provider 항목은 아직 건너뛰고(golden에 나오지 않는다) 위키백과만 싣는다.
    provider = {"source": "provider", "visitor_info": {"source": "tourapi", "description": "보조"}}
    place = build_detail_card(
        _dto(
            full,
            urls={"homepage": "https://example.com"},
            visitor_info_supplements=[provider, wikipedia],
        )
    )
    festival = build_detail_card(
        _dto(
            {
                "source": "tourapi",
                "attribution": "한국관광공사",
                "description": "벚꽃이 피는 봄 축제",
                "images": [{"url": _IMG1, "license": _license(1)}],
            },
            kind="event",
            name="진해군항제",
            detail={"starts_on": "2026-04-01", "ends_on": "2026-04-10"},
        )
    )
    # 공공누리 유형 미확인 국가유산 이미지(내부 테스트 단계) — 클라이언트가 같은 블록에서 읽는지 본다.
    heritage = build_detail_card(_dto(_heritage_info(), name="서울 숭례문", category="01070300"))
    # 2차 원천(ADR-085): 관광사진만 있는 장소(이미지마다 촬영자 출처)·고캠핑 휴장·해양수산부 해수욕장.
    gallery = build_detail_card(
        _dto(
            {
                "source": "tourapi_photo_gallery",
                "attribution": "한국관광공사 관광사진 갤러리",
                "images": [
                    {
                        "url": "https://tong.visitkorea.or.kr/cms2/website/63/2541463.jpg",
                        "thumbnail_url": None,
                        "caption": "경복궁 근정전",
                        "license": _license(1, attribution="한국관광공사 (김지호)"),
                    }
                ],
            },
            name="경복궁",
        )
    )
    gocamping = build_detail_card(
        _dto(
            {
                "source": "gocamping",
                "attribution": "한국관광공사 고캠핑",
                "rest_days": "현재 휴장 · 휴장기간 2026-12-01 ~ 2027-02-28",
                "images": [],
            },
            name="솔바람 캠핑장",
            category="03060000",
            detail={"facility_info": {"gocamping_content_id": "100", "manage_status": "휴장"}},
            updated_at="2026-11-20T15:30:00+00:00",
        )
    )
    beach = build_detail_card(
        _dto(
            {
                "source": "mof_beach",
                "attribution": "해양수산부",
                "beach": {
                    "characteristics": "모래",
                    "width_m": 60.0,
                    "length_m": 1800.0,
                    "related_site_name": "강릉 관광",
                    "related_site_url": "http://www.gn.go.kr/tour",
                    "emergency_contact": "경포보건지소(033-640-4531)",
                },
            },
            name="경포해수욕장",
            category="01050100",
        )
    )
    # transport 기준정보 place(ADR-086) — 공항·지하철역 카드의 조회 키와 원천 직결 상세 가능 여부.
    airport = build_detail_card(
        _dto(
            None,
            name="김포국제공항",
            category="06050000",
            transport_ref={"kind": "airport", "iata_code": "GMP", "icao_code": "RKSS"},
        )
    )
    apply_transport_availability(airport, exports_enabled=True)
    station = build_detail_card(
        _dto(
            None,
            name="서울역",
            category="06030300",
            transport_ref={
                "kind": "rail_station",
                "anchor_identity_key": "서울교통공사|1호선|133|서울역",
                "lines": [
                    {
                        "identity_key": "kric_general_portal:NAT010000",
                        "source": "kric_general_portal",
                    },
                    {
                        "identity_key": "서울교통공사|1호선|133|서울역",
                        "source": "kric_public_file",
                        "operator_name": "서울교통공사",
                        "line_name": "1호선",
                        "station_number": "133",
                    },
                ],
            },
        )
    )
    apply_transport_availability(station, exports_enabled=True)
    return [
        place.model_dump(mode="json"),
        festival.model_dump(mode="json"),
        heritage.model_dump(mode="json"),
        gallery.model_dump(mode="json"),
        gocamping.model_dump(mode="json"),
        beach.model_dump(mode="json"),
        airport.model_dump(mode="json"),
        station.model_dump(mode="json"),
    ]


def test_detail_card_golden_matches_server_projection(monkeypatch: pytest.MonkeyPatch) -> None:
    """웹 vitest(`detailCardGolden.test.ts`)가 이 파일을 `FeatureDetailCardSchema`로 읽는다 — 서버 응답과 클라이언트
    스키마가 갈라지면 둘 중 한쪽이 빨갛게 된다. 재생성: `PINVI_WRITE_DETAIL_CARD_GOLDEN=1 pytest -k golden`."""
    monkeypatch.setattr(settings, "pinvi_unverified_heritage_images_enabled", True)
    cards = _golden_cards()
    if os.environ.get("PINVI_WRITE_DETAIL_CARD_GOLDEN") == "1":
        _GOLDEN.parent.mkdir(parents=True, exist_ok=True)
        _GOLDEN.write_text(json.dumps(cards, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    assert json.loads(_GOLDEN.read_text(encoding="utf-8")) == cards
