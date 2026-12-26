"""한국민족문화대백과사전 원본은 시작할 때 한 번만 읽는다."""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import TYPE_CHECKING

from app.schemas.feature import EncyclopediaReference, PlaceDetailCard

if TYPE_CHECKING:
    from enckc import ReferenceIndex


def load_index() -> ReferenceIndex | None:
    root = os.getenv("PINVI_ENCKC_DIR")
    if not root:
        return None
    try:
        from enckc import ReferenceIndex

        return ReferenceIndex.from_csv(Path(root) / "3059498.csv", Path(root) / "3059514.csv")
    except Exception as exc:
        logging.getLogger(__name__).warning("enckc.unavailable %s", type(exc).__name__)
        return None


# Map 잎 분류를 백과사전이 지원하는 단서로 바꾼다. 미지원 분류는 무시하지 않는다.
_CATEGORY = {
    "전통사찰": "사찰",
    "궁궐·왕릉": "궁궐",
    "사적·기념물": "문화유산",
    "국가유산": "문화유산",
    "한옥·민속마을": "민속마을",
    "산·계곡": "자연경관",
    "강·호수": "자연경관",
    "해안·섬": "자연경관",
    "폭포·동굴": "자연경관",
    "국공립 박물관": "박물관",
    "사립 박물관": "박물관",
    "테마 박물관": "박물관",
}


def attach_reference(card: PlaceDetailCard, index: ReferenceIndex | None) -> None:
    if index is None or not card.name or not card.category_label:
        return
    region = " ".join((card.address_line or "").split()[:2])
    hit = index.match(
        card.name,
        region=region or None,
        category=_CATEGORY.get(card.category_label, card.category_label),
    )
    if hit:
        card.enckc = EncyclopediaReference.model_validate(hit.model_dump(mode="json"))
