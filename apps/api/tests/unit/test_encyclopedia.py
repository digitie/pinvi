import os

import pytest

from app.schemas.feature import PlaceDetailCard
from app.services.encyclopedia import attach_reference, load_index
from app.services.feature_detail import build_detail_card


def test_no_snapshot(monkeypatch):
    monkeypatch.delenv("PINVI_ENCKC_DIR", raising=False)
    assert load_index() is None
    monkeypatch.setenv("PINVI_ENCKC_DIR", "/missing")
    assert load_index() is None


@pytest.mark.skipif(not os.getenv("PINVI_ENCKC_DIR"), reason="검증된 두 원본 필요")
def test_live_snapshot():
    index = load_index()
    assert index is not None
    assert (index.article_count, index.media_count) == (73587, 71418)
    for region, expected in [("경북 경주시", "E0024933"), ("서울특별시 종로구", None)]:
        card = build_detail_card(
            dict(
                kind="place",
                feature_id="1",
                name="불국사",
                address={"road": region + " 불국로 385"},
            )
        )
        assert isinstance(card, PlaceDetailCard)
        card.category_label = "전통사찰"
        attach_reference(card, index)
        assert (card.enckc.eid if card.enckc else None) == expected
