"""Map 2차 원천의 장소 안내 표시(ADR-085) — 관광사진·고캠핑·해양수산부 해수욕장.

Map PR #1583·#1584·#1585가 머지 전이라 vendored Map OpenAPI 스냅샷에는 새 `source` 값·`beach` 묶음이 없다. PinVi는
`visitor_info` dict를 관용 있게 읽는다 — 이 시험은 Map 브랜치의 모양(`dto/visitor_info.py`·provider 변환)을 그대로 쓴다.
"""

from __future__ import annotations

from datetime import date
from typing import Any

import pytest

from app.core.config import settings
from app.schemas.feature import EventDetailCard, PlaceDetailCard
from app.services.feature_detail import build_detail_card
from app.services.poi_place_details import extract_place_details
from app.services.source_introduction import (
    SOURCE_ATTRIBUTION,
    beach_guide,
    external_link_url,
    is_placeholder_text,
    kto_image_credit,
    map_recorded_on,
    place_operating_status,
    source_image_url,
    strip_temporarily_closed,
    tourapi_introduction,
    unverified_image_url,
    visit_guide,
    visitor_introduction,
)

_GALLERY = "https://tong.visitkorea.or.kr/cms2/website/63/2541463.jpg"
_TOURAPI = "http://tong.visitkorea.or.kr/cms/resource/01/1_image2_1.jpg"


def _license(kogl: int, attribution: str | None = "한국관광공사") -> dict[str, Any]:
    out: dict[str, Any] = {
        "kogl_type": kogl,
        "label": f"공공누리 제{kogl}유형",
        "derivatives_allowed": kogl in (0, 1, 2),
        "commercial_allowed": kogl in (0, 1, 3),
    }
    if attribution is not None:
        out["attribution"] = attribution
    return out


def _gallery_image(
    url: str = _GALLERY, *, photographer: str = "김지호", caption: str = "근정전"
) -> dict[str, Any]:
    """Map `gallery_place_image` 모양 — 공공누리 제1유형, 출처 "한국관광공사 (촬영자)", 썸네일 없음."""
    return {
        "url": url,
        "thumbnail_url": None,
        "caption": caption,
        "license": _license(1, f"한국관광공사 ({photographer})"),
    }


def _tourapi_image(n: int) -> dict[str, Any]:
    return {
        "url": f"http://tong.visitkorea.or.kr/cms/resource/{n:02d}/{n}_image2_1.jpg",
        "license": _license(3),
    }


def _dto(info: dict[str, Any] | None, **over: Any) -> dict[str, Any]:
    dto: dict[str, Any] = {
        "feature_id": "01a1c43c-f414-77d4-8e4e-addb3b650f56",
        "kind": "place",
        "name": "경복궁",
        "category": "01070100",
        "lon": 126.977,
        "lat": 37.579,
        "address": {"road": "서울 종로구 사직로 161"},
        "urls": {},
        "detail": {"facility_info": {}},
        "updated_at": "2026-11-20T15:30:00+00:00",
        "visitor_info": info,
    }
    dto.update(over)
    return dto


def _place(dto: dict[str, Any]) -> PlaceDetailCard:
    card = build_detail_card(dto)
    assert isinstance(card, PlaceDetailCard)
    return card


# ── 관광사진(Map #1584, ADR-130 결정 8) ──────────────────────────────────────


def test_gallery_only_place_is_shown_with_kogl_credit() -> None:
    """원천 안내가 없는 place — Map이 `source="tourapi_photo_gallery"`로 이미지만 담는다. 공공누리 제1유형 출처표시
    (저작물명·작성자·기관)를 이미지마다 싣는다."""
    card = _place(
        _dto(
            {
                "source": "tourapi_photo_gallery",
                "attribution": "한국관광공사 관광사진 갤러리",
                "images": [_gallery_image()],
            }
        )
    )
    intro = card.introduction
    assert intro is not None
    assert intro.provider == "tourapi_photo_gallery"
    assert intro.attribution == "한국관광공사 관광사진 갤러리"
    assert intro.overview is None
    assert intro.images_omitted == 0
    (image,) = intro.images
    assert image.url == _GALLERY
    assert image.alt == "근정전"
    # 저작물명(갤러리 제목)·작성자(촬영자)·기관명 — 예전처럼 "한국관광공사" 한 줄로 뭉개지 않는다.
    assert (image.title, image.author, image.attribution) == ("근정전", "김지호", "한국관광공사")
    assert (image.kogl_type, image.no_derivatives) == (1, False)
    assert image.license_url == "https://www.kogl.or.kr/info/licenseType1.do"
    # 이용 안내 문장이 없으므로 이용 안내 블록은 없다.
    assert card.visit_guide is None


@pytest.mark.parametrize(
    ("source", "overview_attribution"),
    [
        ("krheritage", "국가유산청, www.khs.go.kr"),
        ("datagokr_museum", "공공데이터포털 전국박물관미술관정보표준데이터"),
        ("krforest_recreation_forest", "공공데이터포털 전국휴양림표준데이터"),
    ],
)
def test_gallery_images_after_other_sources_keep_their_own_credit(
    source: str, overview_attribution: str
) -> None:
    """Map이 국가유산·박물관·휴양림 place의 원천 안내 뒤에 관광사진을 붙인다 — 예전에는 그 원천의 이미지 허용
    호스트가 없어 빠졌다. 소개문 출처와 이미지 출처는 따로다."""
    intro = visitor_introduction(
        {
            "source": source,
            "attribution": "Map 값",
            "description": "설명문이다.",
            "images": [_gallery_image(), _gallery_image(f"{_GALLERY}?b", photographer="이영희")],
        },
        name="경복궁",
    )
    assert intro is not None
    assert intro.attribution == overview_attribution
    assert [(image.attribution, image.author) for image in intro.images] == [
        ("한국관광공사", "김지호"),
        ("한국관광공사", "이영희"),
    ]
    # deprecated 최상위 공공누리 표시도 첫 이미지 값이다(#809 클라이언트 호환).
    assert intro.kogl_type == 1


def test_heritage_place_keeps_unverified_images_after_gallery(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "pinvi_unverified_heritage_images_enabled", True)
    intro = visitor_introduction(
        {
            "source": "krheritage",
            "attribution": "국가유산청, www.khs.go.kr",
            "description": "설명",
            "images": [_gallery_image()],
            "unverified_images": [
                {
                    "url": "http://www.khs.go.kr/a.jpg",
                    "attribution": "국가유산청, www.khs.go.kr",
                    "derivatives_allowed": False,
                    "commercial_allowed": False,
                }
            ],
        },
        name="경복궁",
    )
    assert intro is not None
    assert [image.url for image in intro.images] == [_GALLERY]
    assert [image.url for image in intro.unverified_images] == ["https://www.khs.go.kr/a.jpg"]
    # 대체 텍스트 번호는 유형 확인 이미지 뒤에 이어 센다.
    assert intro.unverified_images[0].alt == "경복궁 사진 2"


def test_tourapi_place_with_gallery_keeps_each_credit() -> None:
    intro = visitor_introduction(
        {
            "source": "tourapi",
            "attribution": "한국관광공사",
            "description": "궁궐이다.",
            "images": [
                {"url": _TOURAPI, "caption": "근정전 전경", "license": _license(3)},
                _gallery_image(),
            ],
        },
        name="경복궁",
    )
    assert intro is not None
    first, second = intro.images
    # TourAPI http → 같은 주소 https(기존 정책). 갤러리 https는 그대로.
    assert first.url == _TOURAPI.replace("http://", "https://")
    assert (first.title, first.author, first.attribution) == ("근정전 전경", None, "한국관광공사")
    assert second.url == _GALLERY
    assert (second.title, second.author) == ("근정전", "김지호")


def test_image_without_source_caption_has_no_title() -> None:
    """원천이 이미지 이름을 주지 않으면 저작물명을 지어내지 않는다(대체 텍스트만 장소명으로)."""
    intro = visitor_introduction(
        {"source": "tourapi", "attribution": "한국관광공사", "images": [_tourapi_image(1)]},
        name="경복궁",
    )
    assert intro is not None
    (image,) = intro.images
    assert (image.title, image.alt) == (None, "경복궁 대표 사진")


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("한국관광공사", ("한국관광공사", None)),
        ("한국관광공사 (김지호)", ("한국관광공사", "김지호")),
        ("  한국관광공사   (라이브스튜디오) ", ("한국관광공사", "라이브스튜디오")),
        ("한국관광공사(김지호)", ("한국관광공사", "김지호")),  # 공백 없는 꼴도 같은 표시로
        ("한국관광공사 (홍길동(프리랜서))", ("한국관광공사", "홍길동(프리랜서)")),
        ("한국관광공사 (김" + chr(0x200B) + "지호)", ("한국관광공사", "김지호")),  # 서식 문자 제거
        ("한국관광공사 (한국관광공사)", ("한국관광공사", None)),
        ("한국관광공사 ( )", ("한국관광공사", None)),
        # 스키마 상한(200)까지는 받는다 — 짧은 상한으로 정상 사진을 빼지 않는다(리뷰 L-2).
        ("한국관광공사 (" + "가" * 150 + ")", ("한국관광공사", "가" * 150)),
        # 한국관광공사 꼴이 아니면 그 이미지를 뺀다(fail-closed).
        ("국가유산청", None),
        ("한국관광공사 관광사진 갤러리", None),
        ("한국관광공사 ()", None),
        ("한국관광공사 (김지호", None),
        ("Korea Tourism Organization", None),
        ("한국관광공사 (" + "가" * 200 + ")", None),
        ("", None),
        (None, None),
        (42, None),
    ],
)
def test_kto_image_credit(raw: Any, expected: tuple[str, str | None] | None) -> None:
    license_value = _license(1, None)
    if raw is not None:
        license_value["attribution"] = raw
    assert kto_image_credit(license_value) == expected


def test_image_without_kto_attribution_is_dropped() -> None:
    intro = visitor_introduction(
        {
            "source": "krheritage",
            "attribution": "국가유산청, www.khs.go.kr",
            "description": "설명",
            "images": [
                {"url": _GALLERY, "license": _license(1, "국가유산청")},
                {"url": f"{_GALLERY}?2", "license": _license(1, None)},
                _gallery_image(f"{_GALLERY}?3"),
            ],
        },
        name="x",
    )
    assert intro is not None
    assert [image.url for image in intro.images] == [f"{_GALLERY}?3"]


# 리뷰 B1 재현(`revPV2/probe_url.py`) — 파이썬 `urlsplit`이 호스트를 달리 읽던 입력을 모두 거부한다. 클라이언트
# (`@pinvi/domain` `isTourapiImageUrl`)도 같은 표로 시험한다.
_IMAGE_URL_CASES: list[tuple[Any, str | None]] = [
    (_GALLERY, _GALLERY),
    ("HTTPS://TONG.VISITKOREA.OR.KR/x.jpg", "https://tong.visitkorea.or.kr/x.jpg"),
    ("http://tong.visitkorea.or.kr:80/x.jpg", "https://tong.visitkorea.or.kr/x.jpg"),
    ("https://tong.visitkorea.or.kr:443/x.jpg", "https://tong.visitkorea.or.kr/x.jpg"),
    (
        "http://tong.visitkorea.or.kr/cms/resource/01/1_image2_1.jpg?ver=2#frag",
        "https://tong.visitkorea.or.kr/cms/resource/01/1_image2_1.jpg?ver=2",
    ),
    ("https://evil.visitkorea.or.kr.attacker.com/x.jpg", None),
    ("https://visitkorea.or.kr@evil.com/x.jpg", None),
    ("https://tong.visitkorea.or.kr@evil.com/x.jpg", None),
    ("https://evil.com@tong.visitkorea.or.kr/x.jpg", None),
    ("https://evilvisitkorea.or.kr/x.jpg", None),
    ("https://evil.com\\.visitkorea.or.kr/x.jpg", None),
    ("https://evil.com\\@tong.visitkorea.or.kr/x.jpg", None),
    ("https://tong.visitkorea.or.kr\\@evil.com/x.jpg", None),
    ("https://tong.visitkorea.or.kr\\x.jpg", None),
    ("https://evil.com%5c.visitkorea.or.kr/x.jpg", None),
    ("https://evil.com%2f.visitkorea.or.kr/x.jpg", None),
    ("https://tong%2evisitkorea.or.kr/x.jpg", None),
    ("https://evil.com" + chr(0xFF0F) + ".visitkorea.or.kr/x.jpg", None),
    ("https://evil.com" + chr(0x3002) + "visitkorea.or.kr/x.jpg", None),
    ("https://xn--80ak6aa92e.visitkorea.or.kr/x.jpg", None),
    ("https://" + chr(0x0442) + "ong.visitkorea.or.kr/x.jpg", None),
    ("https://tong.visitkorea.or.kr:8443/x.jpg", None),
    ("https://tong.visitkorea.or.kr:80/x.jpg", None),  # https에 http 기본 포트 — 모순
    ("https://.visitkorea.or.kr/x.jpg", None),
    ("https://tong.visitkorea.or.kr./x.jpg", None),
    ("//tong.visitkorea.or.kr/x.jpg", None),
    ("javascript://tong.visitkorea.or.kr/%0aalert(1)", None),
    ("https://evil.com\x00.visitkorea.or.kr/x.jpg", None),
    ("https://evil.com" + chr(0x200B) + ".visitkorea.or.kr/x.jpg", None),
    ("https://tong.visitkorea.or.kr" + chr(0x200B) + "/x.jpg", None),
    ("https://[::1].visitkorea.or.kr/x.jpg", None),
    ("https://evil.com?.visitkorea.or.kr", None),
    ("https://evil.com#.visitkorea.or.kr", None),
    ("https://korean.visitkorea.or.kr/x.jpg", None),  # 실측 이미지 호스트가 아니다(정확 일치)
    ("https://tong.visitkorea.or.kr", None),  # 경로 없음
    ("https://tong.visitkorea.or.kr/a b.jpg", None),
    ("https://tong.visitkorea.or.kr/a\tb.jpg", None),
    ("https://u:p@tong.visitkorea.or.kr/a.jpg", None),
    ("ftp://tong.visitkorea.or.kr/a.jpg", None),
    ("https://www.khs.go.kr/a.jpg", None),
    (None, None),
    (42, None),
]


@pytest.mark.parametrize(("url", "expected"), _IMAGE_URL_CASES)
def test_image_host_is_kto_image_server_only(url: Any, expected: str | None) -> None:
    assert source_image_url(url) == expected


@pytest.mark.parametrize(
    "url",
    [
        "https://www.khs.go.kr\\@evil.com/a.jpg",
        "https://evil.com\\.www.khs.go.kr/a.jpg",
        "https://www.khs.go.kr%2f@evil.com/a.jpg",
        "https://www.khs.go.kr:8443/a.jpg",
        "https://img.khs.go.kr/a.jpg",
    ],
)
def test_unverified_image_url_uses_the_same_strict_parser(url: str) -> None:
    assert unverified_image_url("krheritage", url) is None
    assert unverified_image_url("krheritage", "http://www.khs.go.kr/a.jpg") == (
        "https://www.khs.go.kr/a.jpg"
    )


def test_ten_image_cap_reserves_room_for_gallery_photos() -> None:
    """TourAPI 사진이 많은 장소 — 앞에서 10장을 자르면 관광사진이 한 장도 남지 않았다(리뷰). 관광사진 몫 3장을 보장하고,
    싣지 못한 수를 `images_omitted`로 알린다."""
    gallery = [
        _gallery_image(
            f"https://tong.visitkorea.or.kr/cms2/website/{n}/{n}.jpg", caption=f"갤러리 {n}"
        )
        for n in range(1, 6)
    ]
    info = {
        "source": "tourapi",
        "attribution": "한국관광공사",
        "images": [_tourapi_image(n) for n in range(1, 21)] + gallery,
    }
    intro = visitor_introduction(info, name="경복궁")
    assert intro is not None
    assert len(intro.images) == 10
    paths = [image.url.split("tong.visitkorea.or.kr")[1] for image in intro.images]
    # 원천 사진 7장(원천 순서) 뒤에 관광사진 3장 — 대표 사진은 맨 앞.
    assert paths[:7] == [f"/cms/resource/{n:02d}/{n}_image2_1.jpg" for n in range(1, 8)]
    assert paths[7:] == [f"/cms2/website/{n}/{n}.jpg" for n in range(1, 4)]
    assert intro.images_omitted == 25 - 10
    # 대체 텍스트 번호는 실린 순서로 센다.
    assert intro.images[0].alt == "경복궁 대표 사진"
    assert intro.images[7].alt == "갤러리 1"


@pytest.mark.parametrize(
    ("tourapi", "gallery", "expected_tourapi", "expected_gallery"),
    [
        (2, 5, 2, 5),  # 원천 사진이 적으면 관광사진이 남는 자리를 쓴다
        (12, 1, 9, 1),  # 관광사진이 1장이면 1장만 떼어 둔다
        (12, 0, 10, 0),
        (0, 5, 0, 5),
    ],
)
def test_image_cap_allocation(
    tourapi: int, gallery: int, expected_tourapi: int, expected_gallery: int
) -> None:
    images = [_tourapi_image(n) for n in range(1, tourapi + 1)] + [
        _gallery_image(f"https://tong.visitkorea.or.kr/cms2/website/{n}/{n}.jpg")
        for n in range(1, gallery + 1)
    ]
    intro = visitor_introduction(
        {"source": "tourapi", "attribution": "한국관광공사", "images": images}, name="x"
    )
    assert intro is not None
    kinds = ["gallery" if "/cms2/" in image.url else "tourapi" for image in intro.images]
    assert kinds.count("tourapi") == expected_tourapi
    assert kinds.count("gallery") == expected_gallery
    assert intro.images_omitted == tourapi + gallery - len(intro.images)


def test_kogl_switch_keeps_type1_gallery_and_hides_type2(monkeypatch: pytest.MonkeyPatch) -> None:
    """`PINVI_KOGL_NONCOMMERCIAL_IMAGES_ENABLED`는 제2·4유형만 거른다 — 관광사진(제1유형)은 늘 보인다."""
    info = {
        "source": "tourapi",
        "attribution": "한국관광공사",
        "images": [
            {"url": _TOURAPI, "license": _license(2)},
            _gallery_image(),
        ],
    }
    monkeypatch.setattr(settings, "pinvi_kogl_noncommercial_images_enabled", False)
    intro = visitor_introduction(info, name="x")
    assert intro is not None
    assert [(image.url, image.kogl_type) for image in intro.images] == [(_GALLERY, 1)]
    monkeypatch.setattr(settings, "pinvi_kogl_noncommercial_images_enabled", True)
    intro = visitor_introduction(info, name="x")
    assert intro is not None
    assert [image.kogl_type for image in intro.images] == [2, 1]


def test_flat_tourapi_path_attributes_each_image() -> None:
    intro = tourapi_introduction(
        {
            "facility_info": {
                "tourapi_content_id": "1",
                "overview": "소개",
                "image_url": _TOURAPI,
                "license": "Type1",
            }
        },
        name="x",
    )
    assert intro is not None
    assert (intro.images[0].attribution, intro.images[0].author) == ("한국관광공사", None)


def test_unknown_source_is_still_dropped() -> None:
    """두루누비 등 아직 모르는 원천은 출처 표시 조건을 몰라 통째로 싣지 않는다."""
    info = {"source": "durunubi", "attribution": "한국관광공사 두루누비", "description": "코스"}
    card = _place(_dto(info))
    assert card.introduction is None
    assert card.visit_guide is None


# ── 고캠핑(Map #1585, ADR-130 결정 10·11) ────────────────────────────────────


def _gocamping_info(**over: Any) -> dict[str, Any]:
    info: dict[str, Any] = {
        "source": "gocamping",
        "attribution": "한국관광공사 고캠핑",
        "reference_date": "2026-11-20",
        "description": "계곡 옆 캠핑장이다.",
        "usage_hours": "운영기간: 봄,여름,가을 · 운영일: 평일+주말",
        "rest_days": "현재 휴장 · 휴장기간 2026-12-01 ~ 2027-02-28",
        "facilities": "부대시설: 전기,무선인터넷",
        "capacity": "일반야영장 20면 · 자동차야영장 10면",
        "reservation": "온라인실시간예약 · https://camp.example/reserve",
        "inquiry": "033-123-4567",
        "pet_note": "애완동물 출입: 불가능",
        "accommodation_available": True,
        "images": [],
    }
    info.update(over)
    return {key: value for key, value in info.items() if value is not None}


def test_gocamping_guide_and_closed_status() -> None:
    card = _place(
        _dto(
            _gocamping_info(),
            name="솔바람 캠핑장",
            category="03060000",
            detail={
                "facility_info": {
                    "manage_status": "휴장",
                    "homepage_url": "https://camp.example",
                }
            },
        )
    )
    assert card.operating_status == "temporarily_closed"
    # 기준일 = Map이 이 feature를 기록한 날(KST) — `updated_at` 2026-11-20T15:30Z는 KST 11-21.
    assert card.operating_status_as_of == date(2026, 11, 21)
    assert card.homepage_url == "https://camp.example"
    intro = card.introduction
    assert intro is not None
    assert (intro.provider, intro.attribution) == ("gocamping", "한국관광공사 고캠핑")
    assert intro.overview == "계곡 옆 캠핑장이다."
    assert intro.images == []  # Map이 싣지 않는다(이용 조건 미확인)
    guide = card.visit_guide
    assert guide is not None
    assert guide.attribution == "한국관광공사 고캠핑"
    assert guide.rest_days == "현재 휴장 · 휴장기간 2026-12-01 ~ 2027-02-28"
    assert guide.accommodation_available is True
    assert guide.beach is None


@pytest.mark.parametrize(
    ("manage_status", "rest_days", "expected"),
    [
        ("휴장", None, "temporarily_closed"),
        (" 휴장 ", None, "temporarily_closed"),
        ("운영", None, "operating"),
        # 운영 상태 칸이 정본 — 휴무 줄은 칸이 없을 때만 본다.
        ("운영", "현재 휴장 · 휴장기간 …", "operating"),
        (None, "현재 휴장 · 휴장기간 2026-12-01 ~ 2027-02-28", "temporarily_closed"),
        (None, "현재 휴장", "temporarily_closed"),
        (None, "휴장기간 2026-12-01 ~ 2027-02-28", None),  # 기간만 있으면 지금 휴장인지 모른다
        ("폐업", None, None),  # 모르는 값은 해석하지 않는다
        (7, None, None),
        (None, None, None),
    ],
)
def test_operating_status(manage_status: Any, rest_days: str | None, expected: str | None) -> None:
    facility = {} if manage_status is None else {"manage_status": manage_status}
    dto = _dto(_gocamping_info(rest_days=rest_days), detail={"facility_info": facility})
    assert place_operating_status(dto) == expected
    assert _place(dto).operating_status == expected


def test_closed_status_only_counts_for_gocamping() -> None:
    """다른 원천이 같은 키(`manage_status`)를 쓰거나 휴무 원문이 우연히 "현재 휴장"으로 시작해도 해석하지 않는다
    (그 규칙은 고캠핑 Map 변환의 것 — 리뷰 B5)."""
    dto = _dto({"source": "tourapi", "attribution": "한국관광공사", "rest_days": "현재 휴장"})
    assert place_operating_status(dto) is None
    assert place_operating_status(_dto(None)) is None
    other = _dto(None, detail={"facility_info": {"manage_status": "휴장"}})
    assert place_operating_status(other) is None
    card = _place(other)
    assert (card.operating_status, card.operating_status_as_of) == (None, None)
    # 고캠핑 행이면(방문 안내가 비어 Map이 싣지 않았어도) 운영 상태 칸을 읽는다.
    gocamping_row = _dto(
        None,
        detail={"facility_info": {"gocamping_content_id": "100", "manage_status": "휴장"}},
    )
    assert place_operating_status(gocamping_row) == "temporarily_closed"


@pytest.mark.parametrize(
    ("updated_at", "expected"),
    [
        ("2026-11-20T15:30:00+00:00", date(2026, 11, 21)),
        ("2026-11-20T10:00:00+09:00", date(2026, 11, 20)),
        ("2026-11-20T10:00:00", None),  # 시간대 없는 값은 날을 단정하지 않는다
        ("어제", None),
        (None, None),
    ],
)
def test_map_recorded_on(updated_at: Any, expected: date | None) -> None:
    assert map_recorded_on(_dto(None, updated_at=updated_at)) == expected


def test_gocamping_hours_record_gocamping_origin_without_stale_status() -> None:
    """장소 영업 정보도 고캠핑을 출처로 적는다(화면 출처 라벨 "한국관광공사 고캠핑"). 다만 저장값에는 "현재 휴장"
    시점 문장을 두지 않는다 — 만료 없이 남아 다시 문을 연 뒤에도 "현재 휴장"으로 읽힌다(리뷰 M-3)."""
    extracted = extract_place_details(
        _dto(_gocamping_info(), detail={"facility_info": {}}), today=date(2026, 12, 1)
    )
    assert extracted.sources().get("closed_days") == "gocamping"
    assert extracted.closed_days == "휴장기간 2026-12-01 ~ 2027-02-28"
    only_status = extract_place_details(
        _dto(_gocamping_info(rest_days="현재 휴장"), detail={"facility_info": {}}),
        today=date(2026, 12, 1),
    )
    assert only_status.closed_days is None
    # 다른 원천의 휴무 원문은 건드리지 않는다.
    other = extract_place_details(
        _dto({"source": "tourapi", "attribution": "한국관광공사", "rest_days": "현재 휴장 중"}),
        today=date(2026, 12, 1),
    )
    assert other.closed_days == "현재 휴장 중"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("현재 휴장 · 휴장기간 2026-12-01 ~ 2027-02-28", "휴장기간 2026-12-01 ~ 2027-02-28"),
        ("현재 휴장", None),
        ("휴장기간 2026-12-01 ~ 2027-02-28", "휴장기간 2026-12-01 ~ 2027-02-28"),
        (None, None),
    ],
)
def test_strip_temporarily_closed(raw: str | None, expected: str | None) -> None:
    assert strip_temporarily_closed(raw) == expected


def test_new_sources_have_fixed_attribution() -> None:
    assert SOURCE_ATTRIBUTION["tourapi_photo_gallery"] == "한국관광공사 관광사진 갤러리"
    assert SOURCE_ATTRIBUTION["gocamping"] == "한국관광공사 고캠핑"
    assert SOURCE_ATTRIBUTION["mof_beach"] == "해양수산부"


def test_event_card_has_no_operating_status() -> None:
    card = build_detail_card(_dto(_gocamping_info(), kind="event"))
    assert isinstance(card, EventDetailCard)
    assert not hasattr(card, "operating_status")


# ── 해양수산부 해수욕장(Map #1583, ADR-129) ───────────────────────────────────


def _beach_info(**beach_over: Any) -> dict[str, Any]:
    beach: dict[str, Any] = {
        "characteristics": "모래",
        "width_m": 60.0,
        "length_m": 1800.0,
        "related_site_name": "강릉 관광",
        "related_site_url": "http://www.gn.go.kr/tour",
        "emergency_contact": "경포보건지소(033-640-4531)",
    }
    beach.update(beach_over)
    return {"source": "mof_beach", "attribution": "해양수산부", "beach": beach}


def test_beach_section_is_projected() -> None:
    card = _place(_dto(_beach_info(), name="경포해수욕장", category="01050100"))
    assert card.introduction is None  # 소개문·이미지가 없다
    guide = card.visit_guide
    assert guide is not None
    assert (guide.provider, guide.attribution) == ("mof_beach", "해양수산부")
    assert guide.beach is not None
    assert guide.beach.model_dump() == {
        "characteristics": "모래",
        "width_m": 60.0,
        "length_m": 1800.0,
        "related_site_name": "강릉 관광",
        # 링크는 https로 올리지 않는다(원천 사이트 상당수가 http).
        "related_site_url": "http://www.gn.go.kr/tour",
        "emergency_contact": "경포보건지소(033-640-4531)",
    }


@pytest.mark.parametrize(
    "placeholder",
    [
        "없음",
        "미상",
        "해당없음",
        "해당 없음",
        "해당사항 없음",
        "해당사항없음",
        "정보 없음",
        "자료없음",
        "미정",
        "확인 불가",
        "없음(문의 바람)",
        "-",
        "--",
        "...",
        "N/A",
        "na",
        "NULL",
        " 없음 ",
    ],
)
def test_beach_placeholders_are_not_values(placeholder: str) -> None:
    beach = beach_guide(
        _beach_info(
            characteristics=placeholder,
            related_site_name=placeholder,
            emergency_contact=placeholder,
        )
    )
    assert beach is not None
    assert beach.characteristics is None
    assert beach.emergency_contact is None
    assert beach.related_site_name is None
    assert beach.related_site_url == "http://www.gn.go.kr/tour"


@pytest.mark.parametrize(
    "value", [0, 0.0, -5, 100_001, float("inf"), float("nan"), True, "60", None]
)
def test_beach_bad_lengths_are_unknown(value: Any) -> None:
    beach = beach_guide(_beach_info(width_m=value, length_m=value))
    assert beach is not None
    assert (beach.width_m, beach.length_m) == (None, None)


@pytest.mark.parametrize(
    "text", ["모래", "모래·자갈", "없음표 해변", "경포보건지소(033-640-4531)", "N"]
)
def test_real_values_are_not_placeholders(text: str) -> None:
    assert is_placeholder_text(text) is False


def test_beach_integer_meters_are_kept() -> None:
    beach = beach_guide(_beach_info(width_m=20, length_m=1100))
    assert beach is not None
    assert (beach.width_m, beach.length_m) == (20.0, 1100.0)
    assert beach_guide(_beach_info(width_m=12.5)) is not None


@pytest.mark.parametrize(
    "url",
    [
        "없음",
        "www.gn.go.kr",  # scheme 없음
        "javascript:alert(1)",
        "ftp://www.gn.go.kr/a",
        "https://user:pw@www.gn.go.kr/",
        "https://www.gn.go.kr/a b",
        "https://www.gn.go.kr:99999/",
        "https:///nohost",
        "https://www.gn.go.kr/" + chr(0x202E) + "txt",
        "http://" + "a" * 2050 + ".kr",
        "http:\\\\evil.com",
        "https:evil.com",
        "http://evil.com\\@good.kr/",
        "http:/evil.com",
    ],
)
def test_beach_related_site_link_is_validated(url: str) -> None:
    assert external_link_url(url) is None
    beach = beach_guide(_beach_info(related_site_url=url))
    assert beach is not None
    # 링크가 없으면 사이트 이름도 뜻이 없다 — 연결이 아니다.
    assert (beach.related_site_url, beach.related_site_name) == (None, None)
    assert beach.characteristics == "모래"


def test_beach_link_without_name_and_unknown_keys() -> None:
    beach = beach_guide(_beach_info(related_site_name=None, opening_period="7~8월"))
    assert beach is not None
    assert beach.related_site_name is None
    assert beach.related_site_url == "http://www.gn.go.kr/tour"


def test_beach_only_from_mof_beach_source() -> None:
    """`beach`는 해양수산부 원천의 것이다 — 다른 원천이 실어도 출처가 틀리므로 읽지 않는다(Map 모델 검증과 같다)."""
    info = {**_beach_info(), "source": "tourapi", "attribution": "한국관광공사"}
    assert beach_guide(info) is None
    assert visit_guide(info) is None


def test_beach_empty_or_malformed_means_no_guide() -> None:
    empty = _beach_info(
        characteristics="없음",
        width_m=0,
        length_m=0,
        related_site_name="없음",
        related_site_url="없음",
        emergency_contact="없음",
    )
    assert beach_guide(empty) is None
    assert visit_guide(empty) is None
    assert visit_guide({**_beach_info(), "beach": "모래"}) is None
    assert visit_guide({"source": "mof_beach", "attribution": "해양수산부"}) is None
