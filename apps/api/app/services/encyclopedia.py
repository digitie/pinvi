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


def attach_reference(card: PlaceDetailCard, index: ReferenceIndex | None) -> None:
    if index is None or not card.name or not card.category_label:
        return
    region = " ".join((card.address_line or "").split()[:2])
    hit = index.match(card.name, region=region or None, category=card.category_label)
    if hit:
        card.enckc = EncyclopediaReference.model_validate(hit.model_dump(mode="json"))
