# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 Youn-sok Choi (digitie)
"""실제 게시 트랜잭션과 Map 동기화 선점·복구를 검증한다."""

from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pytest

from app.services import place_ai as ai
from app.services import place_ai_map_sync as sync

FID = "01912345-6789-7abc-8def-0123456789ab"


def _data(parking="주차 가능"):
    return ai._validate(
        {
            "category": "general",
            "checked_at": ai.now().isoformat(),
            "confidence": 1,
            "sources": [{"id": "s", "title": "공식 안내", "url": "https://example.org/"}],
            "visit": {"source_ids": ["s"], "parking": parking, "admission": "영업시간 09:00~18:00"},
        }
    )


def _place(fid=FID, **kwargs):
    return ai.P(feature_id=fid, revision=1, updated_at=ai.now(), data=_data(), **kwargs)


async def _action(factory, action, **kwargs):
    async with factory.begin() as db:
        p = await db.get(ai.P, FID)
        await ai.admin_action(
            db, FID, "admin", revision=p.revision, action=action, reason="확인", **kwargs
        )


async def test_initial_public_catchup_once(session_factory):
    public = {str(uuid4()) for _ in range(4)}
    async with session_factory.begin() as db:
        db.add_all([_place(fid, policy={"locked_code": "00000000"}) for fid in public])
        db.add_all(
            [
                _place("pin:" + FID + ":memo"),
                _place("f_1168010100_p_3c0c2820e96d28d3"),
                _place(FID.upper()),
                _place(str(uuid4()), hidden=True),
                _place(str(uuid4()), policy={"private": True}),
                ai.P(feature_id=FID, revision=2, updated_at=ai.now(), candidate=_data()),
            ]
        )
    client = AsyncMock()
    client.put.return_value = True
    for _ in public:
        assert await sync.run_once(session_factory, client)
    assert not await sync.run_once(session_factory, client)
    assert {call.args[0] for call in client.put.await_args_list} == public
    for call in client.put.await_args_list:
        assert call.args[1:3] == (1, None)
        assert call.args[3]["visit"]["admission"] is None
        assert call.args[3]["confidence"] == 1


async def test_publication_rollback_and_retry(session_factory, monkeypatch):
    clock = 1000
    monkeypatch.setattr(sync, "time", lambda: clock)
    client = AsyncMock()
    client.put.side_effect = [httpx.ReadTimeout("지연"), False, True]
    async with session_factory() as db:
        p = _place(policy={"original_code": "01040000"})
        db.add(p)
        ai._audit(db, p, "published")
        await db.flush()
        assert not await sync.run_once(session_factory, client)
        await db.rollback()
    assert not await sync.run_once(session_factory, client)
    async with session_factory.begin() as db:
        p = _place(policy={"original_code": "01040000"})
        db.add(p)
        ai._audit(db, p, "published")
    for attempt, delay in [(1, 5), (2, 10)]:
        assert await sync.run_once(session_factory, client)
        assert not await sync.run_once(session_factory, client)
        async with session_factory.begin() as db:
            p = await db.get(ai.P, FID)
            assert p.data and p.revision == 2 and not p.error and not p.job
            assert p.policy["map_sync"]["attempts"] == attempt
            assert p.policy["map_sync"]["next_at"] == clock + delay
        clock += delay
    assert await sync.run_once(session_factory, client)
    assert not await sync.run_once(session_factory, client)
    assert [c.args[1:3] for c in client.put.await_args_list] == [(2, None)] * 3
    async with session_factory.begin() as db:
        p = await db.get(ai.P, FID)
        assert p.policy == {"map_sync": {"completed": 2}, "original_code": "01040000"}


async def test_edit_restore_and_confirmed_classification(session_factory):
    async with session_factory.begin() as db:
        p = _place(policy={"corrected_code": "04010000", "previous_code": None})
        db.add(p)
        ai._audit(db, p, "published")
    client = AsyncMock()
    client.put.return_value = True
    for revision, (action, args, code, parking) in enumerate(
        [
            ("edit", {"data": _data("주차 불가")}, "04010000", "주차 불가"),
            ("restore", {"restore_revision": 2}, "04010000", "주차 가능"),
            ("lock_classification", {"code": "02000000"}, "02000000", "주차 가능"),
            ("hide", {}, None, None),
            ("show", {}, "02000000", "주차 가능"),
            ("unlock_classification", {}, "04010000", "주차 가능"),
            ("undo_classification", {}, None, "주차 가능"),
        ],
        start=3,
    ):
        await _action(session_factory, action, **args)
        assert await sync.run_once(session_factory, client)
        fid, rev, category, data = client.put.await_args.args
        assert (fid, rev, category) == (FID, revision, code)
        assert (data["visit"]["parking"] if data else None) == parking
        assert not await sync.run_once(session_factory, client)


@pytest.mark.parametrize("outcome", [True, False])
async def test_hide_supersedes_inflight_result(session_factory, outcome):
    async with session_factory.begin() as db:
        db.add(_place(policy={"locked_code": "02000000"}))

    async def hide_during_request(*args):
        assert not await sync.run_once(session_factory, other)
        await _action(session_factory, "hide")
        return outcome

    first, other = AsyncMock(), AsyncMock()
    first.put.side_effect = hide_during_request
    other.put.return_value = True
    assert await sync.run_once(session_factory, first)
    assert await sync.run_once(session_factory, other)
    other.put.assert_awaited_once_with(FID, 2, None, None)
    assert not await sync.run_once(session_factory, first)


async def test_abandoned_lease_recovered(session_factory, monkeypatch):
    async with session_factory.begin() as db:
        db.add(_place(policy={"map_sync": {"pending": 1, "lease": "old", "next_at": 42}}))
    client = AsyncMock()
    client.put.return_value = True
    monkeypatch.setattr(sync, "time", lambda: 41)
    assert not await sync.run_once(session_factory, client)
    monkeypatch.setattr(sync, "time", lambda: 42)
    assert await sync.run_once(session_factory, client)
    assert not await sync.run_once(session_factory, client)


async def test_hidden_with_search_disabled(session_factory, monkeypatch):
    import asyncio

    from fastapi import FastAPI
    from pydantic import SecretStr

    from app.services.poi_research import poi_research_lifespan

    async with session_factory.begin() as db:
        db.add(_place(policy={"map_sync": {"completed": 1}, "locked_code": "02000000"}))
    monkeypatch.setattr(ai.settings, "place_ai_enabled", False)
    monkeypatch.setattr(ai.settings, "pinvi_kor_travel_map_ai_research_token", None)
    monkeypatch.setattr(ai.settings, "pinvi_kor_travel_map_enrichment_token", SecretStr("e" * 32))
    delivered = asyncio.Event()
    sent = []

    async def put(self, *args):
        sent.append(args)
        delivered.set()
        return True

    monkeypatch.setattr(sync.MapEnrichmentClient, "put", put)
    async with poi_research_lifespan(FastAPI()):
        await _action(session_factory, "hide")
        async with asyncio.timeout(6):
            await delivered.wait()
            while True:
                async with session_factory.begin() as db:
                    place = await db.get(ai.P, FID)
                    if place.policy["map_sync"] == {"completed": 2}:
                        break
                await asyncio.sleep(0.05)
    assert sent == [(FID, 2, None, None)]


async def test_map_rejection_stops_until_new_revision(session_factory):
    async with session_factory.begin() as db:
        db.add(_place())
    calls = []

    def respond(request):
        calls.append(request)
        if len(calls) == 1:
            return httpx.Response(422)
        return httpx.Response(200, json={"data": {"feature_id": FID, "revision": 2}})

    async with httpx.AsyncClient(
        base_url="https://map.test", transport=httpx.MockTransport(respond)
    ) as http:
        client = sync.MapEnrichmentClient(http, token="e" * 32)
        assert await sync.run_once(session_factory, client)
        async with session_factory.begin() as db:
            p = await db.get(ai.P, FID)
            assert p.policy["map_sync"]["failed"] == 1
            assert "pending" not in p.policy["map_sync"]
        assert not await sync.run_once(session_factory, client)
        await _action(session_factory, "hide")
        assert await sync.run_once(session_factory, client)
        assert len(calls) == 2
        async with session_factory.begin() as db:
            assert (await db.get(ai.P, FID)).policy["map_sync"] == {"completed": 2}


@pytest.mark.parametrize(
    "detail,expected", [({}, "01040000"), ({"source_category_code": "01000000"}, "01000000")]
)
async def test_research_keeps_original_before_map_override(
    session_factory, monkeypatch, detail, expected
):
    from sqlalchemy import true

    monkeypatch.setattr(ai, "_active", lambda *args: true())
    monkeypatch.setattr(ai, "_reserve", AsyncMock(return_value=True))
    async with session_factory.begin() as db:
        p = _place(
            policy={
                "original_code": "01040000",
                "corrected_code": "04010000",
                "map_sync": {"completed": 1},
            }
        )
        p.job, p.due = ai._job("admin"), ai.now()
        db.add(p)
    client = AsyncMock()
    client.get_feature.return_value = dict(
        detail=detail,
        feature_uuid=FID,
        kind="place",
        name="본점",
        address={"road": "도로"},
        category="04010000",
    )
    async with session_factory.begin() as db:
        claim = await ai._claim(db, client)
        assert claim["category_code"] == "04010000"
        assert (await db.get(ai.P, FID)).policy["original_code"] == expected
