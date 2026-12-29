"""Only a saved trip member can see research; a read never starts a search."""

from typing import Any

import pytest

from app.core.config import settings
from tests.integration.test_poi_place_details_api import _add_poi
from tests.integration.test_pois_reorder import _make_trip


@pytest.mark.asyncio
async def test_poi_research_route(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "place_ai_enabled", True)
    cookies = auth_cookies(verified_user[0])
    trip = await _make_trip(client, cookies)
    poi = await _add_poi(client, cookies, trip, feature_id="01912345-6789-7abc-8def-0123456789ab")
    url = f"/trips/{trip}/pois/{poi['attachment_id']}/ai-info"
    for _ in range(2):
        result = await client.get(url, cookies=cookies)
        assert result.status_code == 200, result.text
        assert result.json()["data"] == {
            "status": "pending",
            "notice": None,
            "data": None,
            "refreshable": [],
            "refreshing": False,
            "deferred_until": None,
            "can_start": False,
            "needs_consent": False,
        }
    # 공개 장소의 기존 작업에도 잘못된 동의를 재사용하지 않는다.
    refresh = url + "/refresh?consent=true"
    assert (await client.post(refresh, cookies=cookies)).status_code == 409
    assert (await client.post(refresh + "&poi_version=0", cookies=cookies)).status_code == 409
    assert (await client.post(url + "/refresh", cookies=cookies)).status_code == 200
    assert (await client.get("/admin/ai-places", cookies=cookies)).status_code in {403, 404, 401}


@pytest.mark.asyncio
async def test_publish_once_report_and_budget(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: Any,
) -> None:
    from unittest.mock import AsyncMock

    from pydantic import SecretStr

    from app.models.place_ai import PlaceAIBudget
    from app.services import place_ai as ai
    from app.services import place_ai_provider

    monkeypatch.setattr(settings, "place_ai_enabled", True)
    monkeypatch.setattr(settings, "place_ai_api_key", SecretStr("test-only"))
    monkeypatch.setattr(settings, "place_ai_monthly_limit", 1)
    cookies = auth_cookies(verified_user[0])
    trip = await _make_trip(client, cookies)
    fid = "01912345-6789-7abc-8def-0123456789ab"
    poi = await _add_poi(client, cookies, trip, feature_id=fid)
    url = f"/trips/{trip}/pois/{poi['attachment_id']}/ai-info"
    site = "https://museum.go.kr/"
    source = AsyncMock()
    source.get_feature.return_value = dict(
        feature_uuid=fid,
        name="Museum",
        kind="place",
        category="01040103",
        address=dict(road="Road"),
        urls=dict(homepage=site),
        detail={},
    )
    search = AsyncMock(
        return_value=ai._validate(
            dict(
                category="museum",
                checked_at=ai.now().isoformat(),
                sources=[dict(id="s", title="Museum", url=site)],
                notices=[dict(text="closed", source_ids=["s"])],
            )
        )
    )
    monkeypatch.setattr(place_ai_provider, "research_place", search)
    assert await ai.run_once(session_factory, source)
    assert not await ai.run_once(session_factory, source)
    result = (await client.get(url, cookies=cookies)).json()["data"]
    assert result["status"] == "ready", result
    for _ in range(2):
        report = await client.post(
            url + "/report",
            cookies=cookies,
            json=dict(field="notices", checked_at=result["data"]["checked_at"]),
        )
        assert report.status_code == 200, report.text
    assert not await ai.run_once(session_factory, source)
    async with session_factory.begin() as db:
        assert not await ai._reserve(db, ai.now())
        assert (await db.get(PlaceAIBudget, ai.now().strftime("%Y-%m"))).calls == 1
    search.assert_awaited_once()
    from tests.integration.test_admin_feature_requests_api import _create_user

    operator = auth_cookies(
        str(
            await _create_user(
                session_factory, email="reviewer@example.com", roles=["user", "operator"]
            )
        )
    )
    admin = auth_cookies(
        str(
            await _create_user(
                session_factory, email="publisher@example.com", roles=["user", "admin"]
            )
        )
    )
    review = "/admin/ai-places"
    listed = await client.get(review, cookies=operator)
    assert listed.status_code == 200, listed.text
    row = listed.json()["data"]["items"][0]
    assert "publish" not in row["allowed_actions"]
    assert row["error"] == "reported"
    action = review + "/" + fid + "/action"
    body = dict(action="refresh", revision=row["revision"], reason="운영자 재검토")
    assert (await client.post(action, cookies=operator, json=body)).status_code == 403
    body["action"] = "hide"
    hidden = await client.post(action, cookies=admin, json=body)
    assert hidden.status_code == 200, hidden.text
    assert (await client.get(url, cookies=cookies)).json()["data"]["status"] == "empty"
    assert (await client.post(action, cookies=admin, json=body)).status_code == 409


@pytest.mark.asyncio
async def test_backfill_preview_and_submit(
    client, verified_user, auth_cookies, monkeypatch, session_factory
):
    from pydantic import SecretStr
    from sqlalchemy import delete

    from app.services import place_ai as ai

    monkeypatch.setattr(settings, "place_ai_enabled", True)
    monkeypatch.setattr(settings, "place_ai_api_key", SecretStr("test-only"))
    cookies = auth_cookies(verified_user[0])
    trip = await _make_trip(client, cookies)
    key = "01912345-6789-7abc-8def-0123456789ab"
    await _add_poi(client, cookies, trip, feature_id=key)
    async with session_factory.begin() as db:
        await db.execute(delete(ai.P).where(ai.P.feature_id == key))
    url = f"/trips/{trip}/pois/ai-backfill"
    for body, count in [({}, 1), ({}, 1), ({"maximum": 1}, 1), ({"maximum": 1}, 0)]:
        response = await client.post(url, cookies=cookies, json=body)
        assert response.status_code == 200, response.text
        assert response.json()["data"]["count"] == count


@pytest.mark.asyncio
async def test_inferred_place_retries_only_once(
    client, verified_user, auth_cookies, monkeypatch, session_factory
):
    from unittest.mock import AsyncMock

    from pydantic import SecretStr

    from app.services import place_ai as ai
    from app.services import place_ai_provider

    monkeypatch.setattr(settings, "place_ai_enabled", True)
    monkeypatch.setattr(settings, "place_ai_api_key", SecretStr("test-only"))
    monkeypatch.setattr(settings, "place_ai_monthly_limit", 5)
    cookies = auth_cookies(verified_user[0])
    trip = await _make_trip(client, cookies)
    fid = "01912345-6789-7abc-8def-0123456789ab"
    await _add_poi(client, cookies, trip, feature_id=fid)
    source = AsyncMock()
    source.get_feature.return_value = dict(
        feature_uuid=fid,
        name="Museum",
        kind="place",
        category="01040000",
        address=dict(road="Road"),
    )
    search = AsyncMock(side_effect=ValueError("Unknown citation"))
    monkeypatch.setattr(place_ai_provider, "research_place", search)
    assert await ai.run_once(session_factory, source)
    assert search.await_args.args[2] == "infer"
    async with session_factory.begin() as db:
        place = await db.get(ai.P, fid)
        assert place.job["retried"]
        place.due = ai.now()
    assert await ai.run_once(session_factory, source)
    assert not await ai.run_once(session_factory, source)
    assert search.await_count == 2
    async with session_factory.begin() as db:
        assert (await db.get(ai.P, fid)).error == "unverified_citation"
