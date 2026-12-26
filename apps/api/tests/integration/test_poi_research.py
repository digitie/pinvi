"""실제 여행 저장과 PostgreSQL 원장 경계. 외부 서비스 호출은 없다."""

import asyncio
import uuid
from typing import Any

import pytest
from sqlalchemy import func, select, text, update

from app.core.time import kst_now
from app.models.poi import TripDayPoi
from app.models.poi_research import PoiResearchRequest as Request
from app.services.poi_research import claim_next, enqueue_research, finish_claim

pytestmark = pytest.mark.asyncio
FID = "01912345-6789-7abc-8def-0123456789ab"


@pytest.fixture
async def save(client, verified_user, auth_cookies):  # type: ignore[no-untyped-def]
    cookies = auth_cookies(verified_user[0])
    day = kst_now().date().isoformat()
    trip = await client.post(
        "/trips", json={"title": "개인 일정", "start_date": day, "end_date": day}, cookies=cookies
    )
    assert trip.status_code == 201
    path = f"/trips/{trip.json()['data']['trip_id']}/pois"

    async def add(key: str, fid: str | None = FID, *, mobile: bool = False, **extra: Any) -> int:
        response = await client.post(
            path,
            headers={"Authorization": "Bearer " + cookies["pinvi_access"]} if mobile else {},
            cookies=None if mobile else cookies,
            json={
                "day_index": 1,
                "sort_order": key,
                "feature_id": fid,
                "feature_snapshot": {"name": "비공개"},
                "user_note": "일정 메모",
                **extra,
            },
        )
        return int(response.status_code)

    return add


async def _due(factory: Any) -> None:
    async with factory.begin() as db:
        await db.execute(update(Request).values(next_attempt_at=func.now()))


async def test_web_mobile_dedupe_and_lease_recovery(save, session_factory) -> None:  # type: ignore[no-untyped-def]
    assert await save("a0", mobile=True) == 201
    first = await claim_next(session_factory)
    assert first and first.feature_id == FID and first.attempt == 1
    assert await save("a1") == 201
    assert await claim_next(session_factory) is None
    await _due(session_factory)
    claims = await asyncio.gather(claim_next(session_factory), claim_next(session_factory))
    assert claims.count(None) == 1
    second = claims[0] or claims[1]
    assert second and second.attempt == 2 and second.claim_id != first.claim_id
    await finish_claim(session_factory, first, "failed")
    await finish_claim(session_factory, second, "accepted")
    assert await save("a2") == 201
    async with session_factory() as db:
        row = (await db.scalars(select(Request))).one()
        assert (row.state, row.attempts, row.claim_id, row.next_attempt_at) == (
            "accepted",
            2,
            None,
            None,
        )


async def test_rollback_and_exclusions(save, session_factory) -> None:  # type: ignore[no-untyped-def]
    async with session_factory() as db:
        await enqueue_research(db, [FID, FID])
        assert await db.get(Request, FID)
        assert await claim_next(session_factory) is None
        await db.rollback()
    assert await save("a0", None, source="manual") == 201
    assert await save("a0") == 409
    assert await save("a1", source="manual") == 201
    assert await save("a2", "not-a-feature") == 201
    async with session_factory() as db:
        assert await db.scalar(select(Request)) is None


async def test_retry_budget_and_new_save_after_cooldown(save, session_factory) -> None:  # type: ignore[no-untyped-def]
    assert await save("a0") == 201
    for attempt in range(1, 7):
        claim = await claim_next(session_factory)
        assert claim and claim.attempt == attempt
        await finish_claim(session_factory, claim, "retry")
        assert await claim_next(session_factory) is None
        if attempt < 6:
            await _due(session_factory)
    assert await save("a1") == 201
    assert await claim_next(session_factory) is None
    await _due(session_factory)
    assert await claim_next(session_factory) is None
    assert await save("a2") == 201
    claim = await claim_next(session_factory)
    assert claim and claim.attempt == 1
    await finish_claim(session_factory, claim, "failed")
    async with session_factory() as db:
        assert await db.scalar(select(Request.state)) == "failed"


async def test_deleted_place_is_not_sent(save, session_factory) -> None:  # type: ignore[no-untyped-def]
    assert await save("a0") == 201
    async with session_factory.begin() as db:
        await db.execute(update(TripDayPoi).values(deleted_at=func.now()))
    assert await claim_next(session_factory) is None
    async with session_factory() as db:
        assert await db.get(Request, FID) is None


async def test_missing_ledger_preserves_trip_transaction(session_factory) -> None:  # type: ignore[no-untyped-def]
    async with session_factory() as db:
        await db.execute(text("ALTER TABLE app.poi_research_requests RENAME TO unavailable"))
        await enqueue_research(db, [str(uuid.uuid4())])
        assert await db.scalar(select(1)) == 1
        await db.rollback()


async def test_existing_trip_only_with_14_unbound_uuid_literals(  # type: ignore[no-untyped-def]
    client, verified_user, auth_cookies, session_factory
) -> None:
    from app.commands.poi_research_catchup import catch_up

    day = kst_now().date().isoformat()
    cookies = auth_cookies(verified_user[0])

    async def new_trip() -> uuid.UUID:
        trip = await client.post(
            "/trips",
            json={"title": "기존 여행", "start_date": day, "end_date": day},
            cookies=cookies,
        )
        assert trip.status_code == 201
        return uuid.UUID(trip.json()["data"]["trip_id"])

    requested, other = await new_trip(), await new_trip()
    ids = [str(uuid.uuid4()) for _ in range(14)]

    async with session_factory.begin() as db:
        for trip_id, features in [(requested, [*ids, ids[0]]), (other, [str(uuid.uuid4())])]:
            for number, fid in enumerate(features):
                db.add(
                    TripDayPoi(
                        trip_id=trip_id,
                        day_index=1,
                        sort_order=f"a{number}",
                        feature_id=fid,
                        feature_uuid=None,
                        source=None,
                        added_by_user_id=uuid.UUID(verified_user[0]),
                    )
                )

    report = await catch_up(session_factory, requested)
    assert (report.eligible, report.enqueued) == (14, 0)
    with pytest.raises(ValueError, match="승인 범위"):
        await catch_up(session_factory, requested, max_places=13)
    with pytest.raises(ValueError, match="활성 여행"):
        await catch_up(session_factory, uuid.uuid4(), max_places=14)
    assert await claim_next(session_factory) is None
    assert (await catch_up(session_factory, requested, max_places=14)).enqueued == 14
    assert (await catch_up(session_factory, requested, max_places=14)).enqueued == 0
    async with session_factory() as db:
        assert set(await db.scalars(select(Request.feature_id))) == set(ids)
    claim = await claim_next(session_factory)
    assert claim and claim.feature_id in ids


async def test_existing_bound_alias_prefers_uuid(save, session_factory) -> None:  # type: ignore[no-untyped-def]
    from app.commands.poi_research_catchup import catch_up

    assert await save("a0", "unresolved-alias") == 201
    async with session_factory.begin() as db:
        poi = (await db.scalars(select(TripDayPoi))).one()
        trip_id = poi.trip_id
        poi.feature_uuid = uuid.UUID(FID)
    assert (await catch_up(session_factory, trip_id, max_places=1)).enqueued == 1
    claim = await claim_next(session_factory)
    assert claim and claim.feature_id == FID


async def test_ledger_lock_does_not_block_save(save, session_factory) -> None:  # type: ignore[no-untyped-def]
    async with session_factory.begin() as blocker:
        await blocker.execute(text("LOCK TABLE app.poi_research_requests IN ACCESS EXCLUSIVE MODE"))
        async with asyncio.timeout(5):
            assert await save("a0") == 201
    async with session_factory() as db:
        assert await db.scalar(select(TripDayPoi.feature_id)) == FID
        assert await db.scalar(select(Request)) is None


async def test_worker_requires_credentials_and_sends_only_committed_places(  # type: ignore[no-untyped-def]
    save, session_factory, monkeypatch
) -> None:
    import httpx
    from fastapi import FastAPI
    from pydantic import SecretStr

    from app.core.config import settings
    from app.services import poi_research

    assert await save("a0") == 201
    sent = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return httpx.Response(
            202,
            json={
                "data": {"feature_id": FID, "status": "queued", "revision": 1},
                "meta": {"duration_ms": 1},
            },
        )

    mock = httpx.AsyncClient(base_url="https://map.test", transport=httpx.MockTransport(handler))
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: mock)
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_ai_research_token", None)
    app = FastAPI()
    async with poi_research.poi_research_lifespan(app):
        await asyncio.sleep(0)
    assert not sent and not mock.is_closed
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_ai_research_token", SecretStr("x" * 40))
    async with poi_research.poi_research_lifespan(app):
        async with asyncio.timeout(5):
            while True:
                async with session_factory() as db:
                    if await db.scalar(select(Request.state)) == "accepted":
                        break
                await asyncio.sleep(0.05)
    assert mock.is_closed
    assert len(sent) == 1 and sent[0].url.path == f"/v1/service/features/{FID}/ai-research"
    assert sent[0].content == b"" and not sent[0].url.query


async def test_requeue_only_one_accepted_live_reference(  # type: ignore[no-untyped-def]
    save, session_factory
) -> None:
    from app.commands.poi_research_catchup import Report, catch_up
    from app.models.trip import Trip

    second = str(uuid.uuid4())
    assert await save("a0") == 201
    assert await save("a1") == 201
    assert await save("a2", second) == 201
    async with session_factory.begin() as db:
        trip = (await db.scalars(select(Trip))).one()
        other = Trip(owner_user_id=trip.owner_user_id, title="다른 여행")
        db.add(other)
        await db.flush()
        trip_id, other_id = trip.trip_id, other.trip_id

    async def request(tid: uuid.UUID, limit: int | None = 1) -> Report:
        return await catch_up(session_factory, tid, max_places=limit, requeue_accepted=FID)

    for _ in range(2):
        claim = await claim_next(session_factory)
        assert claim
        await finish_claim(session_factory, claim, "accepted")
    assert await request(other_id) == Report(0, 0)
    with pytest.raises(ValueError, match="한 곳"):
        await request(trip_id, 2)
    assert await request(trip_id, None) == Report(1, 0)
    assert (await catch_up(session_factory, trip_id, max_places=2)).enqueued == 0
    assert await claim_next(session_factory) is None
    results = await asyncio.gather(request(trip_id), request(trip_id))
    assert sum(row.enqueued for row in results) == 1
    assert await request(trip_id) == Report(0, 0)
    claim = await claim_next(session_factory)
    assert claim and claim.feature_id == FID and claim.attempt == 1
    assert await request(trip_id) == Report(0, 0)
    await finish_claim(session_factory, claim, "failed")
    assert await request(trip_id) == Report(0, 0)
    async with session_factory.begin() as db:
        assert (
            await db.scalar(select(Request.state).where(Request.feature_id == second)) == "accepted"
        )
        await db.execute(update(Request).values(state="accepted", next_attempt_at=None))
        await db.execute(update(TripDayPoi).values(deleted_at=func.now()))
    assert await request(trip_id) == Report(0, 0)
    async with session_factory.begin() as db:
        await db.execute(update(TripDayPoi).values(deleted_at=None))
        await db.execute(update(Trip).where(Trip.trip_id == trip_id).values(deleted_at=func.now()))
    with pytest.raises(ValueError, match="활성 여행"):
        await request(trip_id)
