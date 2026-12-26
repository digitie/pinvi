from typing import Any

import pytest

from app.services.place_ai_identity import stabilize


def test_reused_id_does_not_reassign_notes() -> None:
    old = {"menus": [{"id": "m1", "name": "라떼"}]}
    new: dict[str, Any] = {
        "menus": [{"id": "m1", "name": "케이크"}, {"id": "m2", "name": " 라떼 "}],
        "family": [{"menu_id": "m1"}],
    }
    stabilize(old, new)
    assert new["menus"][0]["id"] != "m1"
    assert new["menus"][1]["id"] == "m1"
    assert new["family"][0]["menu_id"] == new["menus"][0]["id"]


def test_ambiguous_items_fail_closed() -> None:
    with pytest.raises(ValueError, match="Ambiguous"):
        stabilize({}, {"menus": [{"id": "a", "name": "cake"}, {"id": "b", "name": "CAKE"}]})
