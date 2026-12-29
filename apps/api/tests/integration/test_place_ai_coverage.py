"""The consent gate and paid worker are tested together, with no external calls."""

from unittest.mock import AsyncMock
from uuid import UUID

import pytest
from pydantic import SecretStr

from app.core.config import settings
from app.services import place_ai as ai
from app.services import place_ai_provider as provider
from tests.integration.test_poi_place_details_api import _add_poi
from tests.integration.test_pois_reorder import _make_trip


@pytest.fixture
def search(monkeypatch):
    monkeypatch.setattr(settings, "place_ai_enabled", True)
    monkeypatch.setattr(settings, "place_ai_api_key", SecretStr("test-only"))
    result = ai._validate(
        dict(
            category="general",
            checked_at=ai.now().isoformat(),
            sources=[dict(id="s", title="전시관 운영처", url="https://museum.go.kr/")],
            tips=[dict(text="입구는 동문", source_ids=["s"])],
            classification=dict(
                code="01040103",
                label="untrusted",
                confidence=3,
                official=True,
                identity_match=True,
                reason="지점 확인",
                source_ids=["s"],
            ),
        )
    )
    mock = AsyncMock(return_value=result)
    monkeypatch.setattr(provider, "research_place", mock)
    return mock


@pytest.mark.asyncio
@pytest.mark.parametrize("private", [False, True, None])
async def test_pin_search_scope(
    client, verified_user, auth_cookies, session_factory, search, private
):
    cookies = auth_cookies(verified_user[0])
    trip = await _make_trip(client, cookies)
    pin = await _add_poi(
        client,
        cookies,
        trip,
        source="manual",
        is_private=private,
        feature_snapshot={
            "title": "전시관",
            "address": {"memo": "unused"},
            "coord": {"lon": 127.0, "lat": 37.5},
            "category": "01040000",
            "extra": "unused",
        },
        user_note="주차 입구",
        user_url="https://never.example.org/",
    )
    assert pin["is_private"] is private
    url = f"/trips/{trip}/pois/{pin['attachment_id']}/ai-info"
    state = (await client.get(url, cookies=cookies)).json()["data"]
    client_mock = AsyncMock()
    if private is not False:
        assert state["can_start"] and state["needs_consent"]
        assert not await ai.run_once(session_factory, client_mock)
        assert (await client.post(url + "/refresh", cookies=cookies)).status_code == 403
        refresh = url + "/refresh?consent=true"
        assert (await client.post(refresh, cookies=cookies)).status_code == 409
        response = await client.post(f"{refresh}&poi_version={pin['version']}", cookies=cookies)
        assert response.status_code == 200
    else:
        assert state["status"] == "pending"
    assert await ai.run_once(session_factory, client_mock)
    search.assert_awaited_once()
    client_mock.get_feature.assert_not_awaited()
    args = search.await_args
    assert args.args[:3] == ("전시관", "37.50000, 127.00000", "infer")
    assert args.kwargs["note"] == ("주차 입구" if private is False else None)
    assert args.kwargs["category_code"] == ("01040000" if private is False else None)
    assert "unused" not in str(args) and "never.example" not in str(args)
    data = (await client.get(url, cookies=cookies)).json()["data"]["data"]
    assert data["tips"][0]["text"] == "입구는 동문"
    assert "classification" not in data
    async with session_factory.begin() as db:
        poi = await db.get(ai.Poi, UUID(pin["attachment_id"]))
        assert await ai.trip_classifications(db, [poi]) == {poi.attachment_id: "01040103"}
        assert poi.feature_snapshot["category"] == "01040000"
        p = await db.get(ai.P, ai.pin_key(poi))
        assert p.data["classification"]["applied"]
        assert p.data["classification"]["label"] != "untrusted"
        ai._validate(p.data)
        assert "주차 입구" not in str(p.policy)
        if private is not False:
            with pytest.raises(ai.HTTPException) as exc:
                await ai.admin_action(
                    db, p.feature_id, "admin", revision=p.revision, action="refresh", reason="점검"
                )
            assert exc.value.status_code == 403
        for action, code, target in [
            ("lock_classification", "02000000", "02000000"),
            ("unlock_classification", None, "01040103"),
            ("undo_classification", None, None),
        ]:
            await ai.admin_action(
                db,
                p.feature_id,
                "admin",
                revision=p.revision,
                action=action,
                reason="점검",
                code=code,
            )
            assert (await ai.trip_classifications(db, [poi])).get(poi.attachment_id) == target


async def test_consent_requires_displayed_version_after_editor_change(
    client, verified_user, auth_cookies, session_factory, search
):
    from app.models.companion import TripCompanion
    from tests.integration.test_trips_api import _create_verified_user

    owner = auth_cookies(verified_user[0])
    trip = await _make_trip(client, owner)
    editor = await _create_verified_user(session_factory, "editor@pinvi.test")
    async with session_factory.begin() as db:
        db.add(
            TripCompanion(
                trip_id=UUID(trip),
                user_id=UUID(editor),
                role="editor",
                invited_at=ai.now(),
                joined_at=ai.now(),
            )
        )
    pin = await _add_poi(
        client,
        owner,
        trip,
        source="manual",
        is_private=True,
        feature_snapshot={"title": "전시관", "address": "어느 도로"},
    )
    url = f"/trips/{trip}/pois/{pin['attachment_id']}"
    assert (await client.get(url + "/ai-info", cookies=owner)).json()["data"]["needs_consent"]
    edited = await client.patch(
        url,
        cookies=auth_cookies(editor),
        headers={"If-Match": str(pin["version"])},
        json={"feature_snapshot": {"title": "새 장소", "address": "새 도로"}},
    )
    assert edited.status_code == 200, edited.text
    refresh = url + "/ai-info/refresh?consent=true"
    for version in (pin["version"], "invalid", "2.0"):
        result = await client.post(f"{refresh}&poi_version={version}", cookies=owner)
        assert result.status_code == 409, result.text
    source = AsyncMock()
    assert not await ai.run_once(session_factory, source)
    search.assert_not_awaited()
    source.get_feature.assert_not_awaited()

    detail = (await client.get(f"/trips/{trip}", cookies=owner)).json()["data"]
    version = detail["days"][0]["pois"][0]["version"]
    assert version > pin["version"]
    current = f"{refresh}&poi_version={version}"
    assert (await client.post(current, cookies=auth_cookies(editor))).status_code == 403
    assert (await client.post(current, cookies=owner)).status_code == 200
    assert await ai.run_once(session_factory, source)
    search.assert_awaited_once()
    assert search.await_args.args[:2] == ("새 장소", "새 도로")


@pytest.mark.asyncio
async def test_backfill_recovers_old_category_once(
    client, verified_user, auth_cookies, session_factory, search
):
    cookies = auth_cookies(verified_user[0])
    trip = await _make_trip(client, cookies)
    key = "01912345-6789-7abc-8def-0123456789ab"
    pin = await _add_poi(
        client, cookies, trip, feature_id=key, feature_snapshot={"category": "04010000"}
    )
    url = f"/trips/{trip}/pois/{pin['attachment_id']}/ai-info"
    async with session_factory.begin() as db:
        p = await db.get(ai.P, key)
        ai._stop(db, p, "unsupported")
    assert (await client.get(url, cookies=cookies)).json()["data"]["can_start"]
    async with session_factory.begin() as db:
        assert await ai.backfill(db, UUID(trip), None) == 1
        assert await ai.backfill(db, UUID(trip), 1) == 1
    source = AsyncMock()
    source.get_feature.return_value = dict(
        feature_uuid=key, kind="place", name="시설", address=dict(road="도로"), category="04010000"
    )
    search.side_effect = ValueError("Unknown citation")
    assert await ai.run_once(session_factory, source)
    assert search.await_args.kwargs["category_code"] == "04010000"
    assert search.await_args.kwargs["questions"]
    assert not await ai.run_once(session_factory, source)
    async with session_factory.begin() as db:
        assert await ai.backfill(db, UUID(trip), None) == 0
    assert (await client.post(url + "/refresh", cookies=cookies)).status_code == 409
