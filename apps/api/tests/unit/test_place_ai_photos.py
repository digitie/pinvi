import asyncio
from copy import deepcopy
from datetime import UTC, datetime
from unittest.mock import AsyncMock

import pytest

from app.services import place_ai_photos as media
from app.services.place_ai_provider import validate_result

AT = datetime(2026, 12, 27, tzinfo=UTC)
IMAGE = dict(
    url="https://tong.visitkorea.or.kr/cms/resource/tea.jpg",
    caption="유자차",
    license=dict(
        kogl_type=1,
        derivatives_allowed=True,
        commercial_allowed=True,
        attribution="한국관광공사 (김작가)",
    ),
)
DTO = dict(
    feature_uuid="branch",
    kind="place",
    name="다원",
    address={"road": "서울"},
    visitor_info=dict(source="tourapi", images=[IMAGE]),
)
BASE = validate_result(
    dict(
        category="cafe",
        checked_at=AT.isoformat(),
        sources=[dict(id="s1", title="다원", url="https://example.org")],
        menus=[dict(id="tea", name="유자차", featured=True, source_ids=["s1"])],
    )
)


def test_ingestion():
    dto = deepcopy(DTO)
    dto["visitor_info"]["images"].extend(
        [
            {**IMAGE, "caption": "메뉴판", "url": IMAGE["url"] + "?board=1"},
            {**IMAGE, "caption": "건물", "url": IMAGE["url"] + "?outside=1"},
        ]
    )
    data = media.attach_photos(BASE, dto, "branch", AT)
    assert validate_result(data) == data
    assert [p["kind"] for p in data["photos"]] == ["dish", "menu_board"]
    assert data["menus"][0]["photo_ids"] == [data["photos"][0]["id"]]
    assert "김작가" in data["sources"][1]["title"]
    assert BASE["photos"] == []
    assert media.attach_photos(data, dto, "other", AT) == BASE
    assert media.attach_photos(data, dto, "branch", AT) == data


def test_poster():
    data = validate_result(
        dict(
            category="museum",
            checked_at=AT.isoformat(),
            sources=BASE["sources"],
            exhibitions=[
                dict(id="art", title="봄", description="기획전", permanent=False, source_ids=["s1"])
            ],
        )
    )
    dto = deepcopy(DTO)
    dto["visitor_info"]["images"][0]["caption"] = "봄 포스터"
    result = media.attach_photos(data, dto, "branch", AT)
    assert result["photos"][0]["kind"] == "poster"
    assert result["exhibitions"][0]["photo_ids"] == [result["photos"][0]["id"]]


@pytest.mark.parametrize(
    "change",
    ["expired", "revoked", "bad_host", "unlicensed", "removed", "other_branch", "offline", "valid"],
)
def test_live_grants(monkeypatch, change):
    saved = media.attach_photos(BASE, DTO, "branch", AT)
    dto = deepcopy(DTO)
    image = dto["visitor_info"]["images"][0]
    if change == "expired":
        image["license"]["expires_at"] = "2000-01-01T00:00:00Z"
    if change == "revoked":
        image["revoked"] = True
    if change == "bad_host":
        image["url"] = "https://example.org/photo"
    if change == "unlicensed":
        image.pop("license")
    if change == "removed":
        dto["visitor_info"]["images"] = []
    if change == "other_branch":
        dto["address"]["road"] = "부산"
    client = AsyncMock()
    client.get_feature.return_value = dto
    if change == "offline":
        client.get_feature.side_effect = TimeoutError
    monkeypatch.setattr(media, "create_kor_travel_map_client", lambda settings: client)
    checked = asyncio.run(media.recheck_photos(saved, "branch", name="다원", address="서울"))
    assert checked == (saved if change == "valid" else BASE)
    assert saved["photos"]
    client.aclose.assert_awaited_once()


async def test_restore_cannot_revive_expired_media(monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import Mock

    from app.models.place_ai import PlaceAI
    from app.services import place_ai

    saved = media.attach_photos(BASE, DTO, "branch", AT)
    place = PlaceAI(
        feature_id="branch",
        name="다원",
        address="서울",
        revision=2,
        policy={},
        hidden=False,
        data=deepcopy(saved),
    )
    client = AsyncMock()
    dto = deepcopy(DTO)
    dto["visitor_info"]["images"][0]["license"]["expires_at"] = "2000-01-01T00:00:00Z"
    client.get_feature.return_value = dto
    monkeypatch.setattr(media, "create_kor_travel_map_client", lambda settings: client)
    assert (await place_ai._info(place))["data"]["photos"] == []
    assert place.data == saved
    db = AsyncMock()
    db.add = Mock()
    db.get.side_effect = [place, SimpleNamespace(snapshot={"data": saved, "policy": {}})]
    monkeypatch.setattr(place_ai, "_row", AsyncMock(return_value={}))
    await place_ai.admin_action(
        db,
        "branch",
        "admin",
        action="restore",
        reason="restore text",
        revision=2,
        restore_revision=1,
    )
    assert place.data == BASE
    assert db.add.call_args.args[0].snapshot["data"] == BASE
    assert saved["photos"]
