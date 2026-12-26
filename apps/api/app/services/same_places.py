"""숲·산 장소의 상세에 같은 곳의 다른 자료를 이어 붙인다(ADR-088).

지도와 검색에는 숲·산 장소 하나만 나온다. 대신 관광공사, 고캠핑, 무장애 여행지처럼 Map에 남은 자료가 가진 사진, 소개, 이용시간·휴무,
무장애 시설, 예약을 숲·산 장소의 상세에서 보여 준다. 출처는 자료마다 그대로 적는다. 양쪽에 있는 항목은 숲·산 장소의 값만 보인다.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from typing import Any, Final

from app.schemas.feature import PlaceDetailCard, SourceIntroduction, VisitGuide
from app.services.category_labels import CategoryLabels
from app.services.feature_detail import build_detail_card

#: 앞에 적은 원천의 값을 먼저 쓴다.
_SOURCE_ORDER: Final = ("tourapi", "gocamping")
_IMAGES_MAX: Final = 10
_MORE_GUIDES_MAX: Final = 3
_GUIDE_FIELDS: Final = (
    "usage_hours",
    "rest_days",
    "parking",
    "parking_fee",
    "fees",
    "fee_text",
    "discount",
    "reservation",
    "inquiry",
    "transport",
    "facilities",
    "capacity",
    "accommodation_available",
    "pet_note",
    "beach",
)
_FEES: Final = frozenset({"fees", "fee_text"})


def attach_same_places(
    card: PlaceDetailCard, features: Iterable[dict[str, Any]], labels: CategoryLabels
) -> None:
    others = [
        other
        for feature in features
        if isinstance(other := build_detail_card(feature, labels), PlaceDetailCard)
    ]
    others.sort(key=_rank)
    card.introduction = _introduction([card.introduction, *(o.introduction for o in others)])
    # 장소 전체의 안내를 앞에 둔다. 겹치는 항목은 앞의 것만 남는다.
    others.sort(key=lambda other: not _hours_apply(card, other))
    guides = _guides(
        [
            card.visit_guide,
            *(
                other.visit_guide
                and other.visit_guide.model_copy(update={"hours_apply": _hours_apply(card, other)})
                for other in others
            ),
        ]
    )
    card.visit_guide = guides[0] if guides else None
    card.more_visit_guides = guides[1 : _MORE_GUIDES_MAX + 1]
    for other in others:
        if card.operating_status is None and _hours_apply(card, other):
            card.operating_status = other.operating_status
            card.operating_status_as_of = other.operating_status_as_of
        card.introduction_supplements = (
            card.introduction_supplements or other.introduction_supplements
        )


def _hours_apply(card: PlaceDetailCard, other: PlaceDetailCard) -> bool:
    """휴양림 안 야영장이 쉰다고 휴양림이 쉬는 것은 아니다. 한쪽만 야영장이면 이용시간, 휴무, 운영 상태가 서로 다른 것이다."""
    return _is_campground(card) == _is_campground(other)


def _is_campground(card: PlaceDetailCard) -> bool:
    return (card.category or "").startswith("0306")


def _rank(card: PlaceDetailCard) -> int:
    source = card.visit_guide or card.introduction
    provider = source.provider if source else ""
    return _SOURCE_ORDER.index(provider) if provider in _SOURCE_ORDER else len(_SOURCE_ORDER)


def _introduction(parts: Sequence[SourceIntroduction | None]) -> SourceIntroduction | None:
    """소개문은 처음 것 하나, 사진은 주소가 다른 것을 차례로 모은다. 사진의 출처는 사진마다 붙어 있다."""
    found = [part for part in parts if part is not None]
    if not found:
        return None
    text = next((part for part in found if part.overview), found[0])
    images = list({image.url: image for part in found for image in part.images}.values())
    unverified = {image.url: image for part in found for image in part.unverified_images}
    first = images[0] if images else None
    return text.model_copy(
        update={
            "images": images[:_IMAGES_MAX],
            "images_omitted": sum(part.images_omitted for part in found)
            + max(0, len(images) - _IMAGES_MAX),
            "unverified_images": list(unverified.values())[:_IMAGES_MAX],
            "kogl_type": first.kogl_type if first else None,
            "license_label": first.license_label if first else None,
            "license_url": first.license_url if first else None,
        }
    )


def _guides(parts: Sequence[VisitGuide | None]) -> list[VisitGuide]:
    """원천마다 하나씩(같은 원천은 처음 것). 앞의 안내에 이미 있는 항목은 뺀다. 남는 것이 없으면 그 안내도 뺀다."""
    guides: list[VisitGuide] = []
    seen: set[str] = set()
    facilities: set[tuple[str, str]] = set()
    empty = {
        name: VisitGuide.model_fields[name].get_default(call_default_factory=True)
        for name in _GUIDE_FIELDS
    }
    for part in parts:
        if part is None or any(guide.provider == part.provider for guide in guides):
            continue
        given = {name for name in _GUIDE_FIELDS if getattr(part, name) not in (None, [])}
        accessibility = [
            item for item in part.accessibility if (item.group, item.facility) not in facilities
        ]
        fresh = given - seen
        if not fresh and not accessibility:
            continue
        guides.append(
            part.model_copy(
                update={
                    **{name: empty[name] for name in given & seen},
                    "accessibility": accessibility,
                }
            )
        )
        seen |= given | (_FEES if given & _FEES else frozenset())
        facilities |= {(item.group, item.facility) for item in accessibility}
    return guides
