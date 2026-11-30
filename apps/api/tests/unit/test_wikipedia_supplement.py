"""Map `visitor_info_supplements`(위키백과, Map ADR-131·133) → 상세 카드 `introduction_supplements` 투영(ADR-082)."""

from __future__ import annotations

from typing import Any

import pytest

from app.core.config import Settings, settings
from app.schemas.feature import EventDetailCard, PlaceDetailCard
from app.services.feature_detail import build_detail_card
from app.services.source_introduction import (
    CC_BY_SA_4_0_URL,
    introduction_supplements,
    wikipedia_revision_url,
    wikipedia_supplement,
    wikipedia_url,
)

_ARTICLE = "https://ko.wikipedia.org/wiki/%EC%88%AD%EB%A1%80%EB%AC%B8"
_REVISION = "https://ko.wikipedia.org/w/index.php?oldid=38000000"
_ATTRIBUTION = "위키백과 '숭례문' 문서 도입부 발췌(평문) · CC BY-SA 4.0"


def _license(**over: Any) -> dict[str, Any]:
    value: dict[str, Any] = {
        "kind": "cc_by_sa_4_0",
        "name": "CC BY-SA 4.0",
        "url": "https://creativecommons.org/licenses/by-sa/4.0/deed.ko",
        "attribution_required": True,
        "share_alike": True,
        "derivatives_allowed": True,
        "commercial_allowed": True,
    }
    value.update(over)
    return value


def _wiki(**over: Any) -> dict[str, Any]:
    """Map `WikipediaVisitorSupplement` 모양(Map ADR-133 뒤 판별 union의 `wikipedia` 갈래)."""
    value: dict[str, Any] = {
        "source": "wikipedia",
        "language": "ko",
        "title": "숭례문",
        "source_url": _ARTICLE,
        "revision_id": 38000000,
        "revision_url": _REVISION,
        "revision_timestamp": "2026-10-02T11:20:00+00:00",
        "wikidata_id": "Q465345",
        "attribution": _ATTRIBUTION,
        "license": _license(),
        "description": "숭례문은 서울의 성곽 남쪽 정문이다.\n\n대한민국 국보 제1호였다.",
        "truncated_fields": [],
        "retrieved_at": "2026-11-29T03:10:00+09:00",
    }
    value.update(over)
    return {key: item for key, item in value.items() if item is not None}


def _provider(**over: Any) -> dict[str, Any]:
    """Map `ProviderVisitorSupplement` 모양 — 대표가 아닌 provider(공공누리) 원천의 방문 안내(Map ADR-133 결정 3)."""
    value: dict[str, Any] = {
        "source": "provider",
        "visitor_info": {
            "source": "tourapi",
            "attribution": "한국관광공사",
            "description": "관광공사 보조 원천 소개문",
            "usage_hours": "09:00~18:00",
            "images": [],
        },
    }
    value.update(over)
    return value


def _dto(supplements: Any, *, kind: str = "place") -> dict[str, Any]:
    dto: dict[str, Any] = {
        "feature_id": "01a1c43c-f414-77d4-8e4e-addb3b650f56",
        "kind": kind,
        "name": "숭례문",
        "category": "01020100",
        "lon": 126.975,
        "lat": 37.56,
        "address": {"road": "서울 중구 세종대로 40"},
        "urls": {},
        "detail": {"facility_info": {}},
        "visitor_info": None,
    }
    if supplements is not ...:
        dto["visitor_info_supplements"] = supplements
    return dto


def test_wikipedia_supplement_projects_text_attribution_and_fixed_license() -> None:
    supplement = wikipedia_supplement(_wiki())
    assert supplement is not None
    assert supplement.source == "wikipedia"
    assert supplement.title == "숭례문"
    # 원문 그대로(줄바꿈·빈 줄 보존 — 요약·재작성 없음).
    assert (
        supplement.description == "숭례문은 서울의 성곽 남쪽 정문이다.\n\n대한민국 국보 제1호였다."
    )
    # 출처 문구는 Map 값 그대로 — 변경 표시("문서 도입부 발췌(평문)")가 들어 있다.
    assert supplement.attribution == _ATTRIBUTION
    # 출처 링크는 보여 준 판(`?oldid=`), "전체 읽기"는 문서 최신판.
    assert (supplement.source_url, supplement.revision_url) == (_ARTICLE, _REVISION)
    assert supplement.truncated is False
    # 라이선스 이름·링크는 PinVi가 고정한다(공공누리가 아니다).
    assert supplement.license_kind == "cc_by_sa_4_0"
    assert supplement.license_label == "CC BY-SA 4.0"
    assert supplement.license_url == CC_BY_SA_4_0_URL


def test_truncated_description_is_marked_for_source_link() -> None:
    supplement = wikipedia_supplement(_wiki(truncated_fields=["description"]))
    assert supplement is not None
    assert supplement.truncated is True


def test_description_limit_counts_code_points_like_map() -> None:
    """Map은 코드포인트(Python `len`)로 센다 — 보조 평면 문자 8,000자는 싣고 8,001자는 뺀다."""
    astral = "\U0001f3ef" * 8000  # 🏯 — UTF-16으로는 16,000 단위
    supplement = wikipedia_supplement(_wiki(description=astral))
    assert supplement is not None
    assert len(supplement.description) == 8000
    assert wikipedia_supplement(_wiki(description=astral + "\U0001f3ef")) is None


def test_detail_card_carries_supplement_for_place_only() -> None:
    card = build_detail_card(_dto([_wiki()]))
    assert isinstance(card, PlaceDetailCard)
    assert [item.title for item in card.introduction_supplements] == ["숭례문"]
    dumped = card.model_dump(mode="json")["introduction_supplements"][0]
    assert dumped["license_url"] == CC_BY_SA_4_0_URL
    assert dumped["revision_url"] == _REVISION
    # Map 쪽 식별·시각 필드는 화면에 필요 없어 싣지 않는다(판 식별은 `revision_url`).
    for key in ("revision_id", "revision_timestamp", "wikidata_id", "retrieved_at"):
        assert key not in dumped
    event = build_detail_card(_dto([_wiki()], kind="event"))
    assert isinstance(event, EventDetailCard)
    assert not hasattr(event, "introduction_supplements")


@pytest.mark.parametrize("supplements", [..., None, {}, "x", []])
def test_missing_or_malformed_field_is_empty(supplements: Any) -> None:
    """Map PR 머지 전(필드 없음)이나 모양이 다르면 빈 목록 — 카드는 그대로 만든다."""
    card = build_detail_card(_dto(supplements))
    assert isinstance(card, PlaceDetailCard)
    assert card.introduction_supplements == []


@pytest.mark.parametrize(
    "entry",
    [
        _wiki(source="namuwiki"),  # 모르는 원천(열린 enum) — 무시
        _wiki(language="en"),
        _wiki(license=_license(kind="cc_by_4_0")),  # 모르는 라이선스 종류 — 표시하지 않는다
        _wiki(license=_license(share_alike=False)),  # 종류와 조건 값이 모순
        _wiki(license=_license(commercial_allowed=None)),
        _wiki(license=None),
        _wiki(source_url="http://ko.wikipedia.org/wiki/x"),  # https만
        _wiki(source_url="https://ko.wikipedia.org.evil.example/wiki/x"),
        _wiki(source_url="https://en.wikipedia.org/wiki/x"),
        _wiki(source_url="https://user@ko.wikipedia.org/wiki/x"),
        _wiki(revision_url="javascript:alert(1)"),
        _wiki(revision_url=None),
        _wiki(revision_url=_ARTICLE),  # 판 영구 링크가 아니다(oldid 없음) — 출처가 될 수 없다
        _wiki(revision_url="https://ko.wikipedia.org/w/index.php?oldid=37999999"),  # 다른 판
        _wiki(revision_id="38000000"),  # 개정 번호가 정수가 아니다
        _wiki(description=""),
        _wiki(description="   "),
        _wiki(description="가" * 8001),  # 상한을 넘으면 PinVi는 자르지 않고 뺀다
        _wiki(attribution=""),
        _wiki(attribution=None),
        _wiki(title=None),
        "wikipedia",
    ],
)
def test_supplement_fails_closed(entry: Any) -> None:
    assert wikipedia_supplement(entry) is None
    assert introduction_supplements(_dto([entry])) == []


def test_revision_id_absent_still_requires_permalink() -> None:
    """`revision_id`가 없으면(관용 읽기) `oldid` 영구 링크만으로 판을 확인한다."""
    supplement = wikipedia_supplement(_wiki(revision_id=None))
    assert supplement is not None
    assert supplement.revision_url == _REVISION
    assert wikipedia_supplement(_wiki(revision_id=None, revision_url=_ARTICLE)) is None


def test_first_valid_wikipedia_entry_wins_and_unknown_sources_are_skipped() -> None:
    entries = [_wiki(source="other"), _wiki(license=None), _wiki(title="남대문"), _wiki()]
    result = introduction_supplements(_dto(entries))
    assert [item.title for item in result] == ["남대문"]


def test_provider_supplements_are_recognized_and_skipped_for_now() -> None:
    """Map ADR-133 `source="provider"` 항목은 아직 보이지 않는다(T-SECONDARY-VISITOR-INFO 뒤 설계)."""
    # provider만 있으면 빈 목록.
    assert introduction_supplements(_dto([_provider()])) == []
    # provider가 앞에 있어도 뒤의 위키백과는 그대로 보인다 — 항목마다 따로 판정한다.
    result = introduction_supplements(_dto([_provider(), _provider(visitor_info=None), _wiki()]))
    assert [item.source for item in result] == ["wikipedia"]
    # provider 항목의 visitor_info는 장소의 대표 소개·이용 안내로 새지 않는다.
    card = build_detail_card(_dto([_provider()]))
    assert isinstance(card, PlaceDetailCard)
    assert card.introduction is None
    assert card.visit_guide is None
    assert card.introduction_supplements == []
    # provider 모양을 위키백과 판정에 넣어도 싣지 않는다.
    assert wikipedia_supplement(_provider()) is None


def test_description_control_characters_and_tags_are_removed() -> None:
    supplement = wikipedia_supplement(
        _wiki(description="숭례문‮은 <b>정문</b>이다.\r\n<script>x()</script>끝")
    )
    assert supplement is not None
    assert supplement.description == "숭례문은 정문이다.\n끝"


def test_kill_switch_drops_supplements(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "pinvi_wikipedia_enabled", False)
    assert wikipedia_supplement(_wiki()) is None
    card = build_detail_card(_dto([_wiki()]))
    assert isinstance(card, PlaceDetailCard)
    assert card.introduction_supplements == []
    monkeypatch.setattr(settings, "pinvi_wikipedia_enabled", True)
    assert len(introduction_supplements(_dto([_wiki()]))) == 1


@pytest.mark.parametrize(("raw", "expected"), [("false", False), ("0", False), ("true", True)])
def test_kill_switch_env_var_is_read(
    monkeypatch: pytest.MonkeyPatch, raw: str, expected: bool
) -> None:
    """운영 env `PINVI_WIKIPEDIA_ENABLED`가 설정으로 읽히고, 그 값대로 상세 카드에서 빠진다(env 경로)."""
    monkeypatch.setenv("PINVI_WIKIPEDIA_ENABLED", raw)
    loaded = Settings(_env_file=None)
    assert loaded.pinvi_wikipedia_enabled is expected
    monkeypatch.setattr(settings, "pinvi_wikipedia_enabled", loaded.pinvi_wikipedia_enabled)
    card = build_detail_card(_dto([_wiki()]))
    assert isinstance(card, PlaceDetailCard)
    assert len(card.introduction_supplements) == (1 if expected else 0)


def test_wikipedia_enabled_by_default() -> None:
    """내부 테스트 단계 결정(2026-11-29) — env를 주지 않은 배포도 위키백과 소개를 보인다."""
    assert Settings.model_fields["pinvi_wikipedia_enabled"].default is True


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (_ARTICLE, _ARTICLE),
        ("https://ko.wikipedia.org:443/wiki/x", "https://ko.wikipedia.org:443/wiki/x"),
        ("https://ko.wikipedia.org", None),
        ("https://ko.wikipedia.org:8443/wiki/x", None),
        ("https://ko.wikipedia.org/wiki/a b", None),
        (None, None),
        (42, None),
    ],
)
def test_wikipedia_url(value: Any, expected: str | None) -> None:
    assert wikipedia_url(value) == expected


@pytest.mark.parametrize(
    ("value", "revision_id", "expected"),
    [
        (_REVISION, 38000000, _REVISION),
        (_REVISION, None, _REVISION),
        (
            "https://ko.wikipedia.org/w/index.php?title=%EC%88%AD&oldid=5",
            5,
            "https://ko.wikipedia.org/w/index.php?title=%EC%88%AD&oldid=5",
        ),
        (_ARTICLE, None, None),  # oldid 없음
        ("https://ko.wikipedia.org/w/index.php?oldid=0", None, None),
        ("https://ko.wikipedia.org/w/index.php?oldid=-1", None, None),
        ("https://ko.wikipedia.org/w/index.php?oldid=12a", None, None),
        ("https://ko.wikipedia.org/w/index.php?oldid=1&oldid=2", None, None),
        ("https://ko.wikipedia.org/w/index.php?oldid=%EF%BC%91", None, None),  # 전각 숫자
        ("https://en.wikipedia.org/w/index.php?oldid=1", None, None),
        (_REVISION, 1, None),  # 다른 판
        (_REVISION, True, None),  # bool은 개정 번호가 아니다
        (_REVISION, 38000000.0, None),
    ],
)
def test_wikipedia_revision_url(value: Any, revision_id: Any, expected: str | None) -> None:
    assert wikipedia_revision_url(value, revision_id) == expected
