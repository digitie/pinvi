"""여행 장소 저장과 함께 기록하고 별도 트랜잭션에서 Map에 접수한다."""

from __future__ import annotations

import asyncio
import logging
import uuid
from collections.abc import AsyncIterator, Iterable
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass
from datetime import timedelta

import httpx
from fastapi import FastAPI
from sqlalchemy import JSON, Select, Text, cast, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.clients.kor_travel_map_research import MapResearchClient, Outcome, valid_reference
from app.core.config import settings
from app.db import session as db_session
from app.models.poi import TripDayPoi
from app.models.poi_research import PoiResearchRequest
from app.models.trip import Trip

logger = logging.getLogger(__name__)
_RETRY_SECONDS = (30, 120, 600, 3600, 14400)
_LEASE = timedelta(seconds=60)


def research_reference(poi: TripDayPoi) -> str | None:
    if poi.is_private:
        return None
    if (
        poi.source not in (None, "feature")
        or poi.external_ref is not None
        or poi.feature_link_broken_at
    ):
        return None
    return str(poi.feature_uuid) if poi.feature_uuid else poi.feature_id


def active_references() -> Select[str]:
    """워커와 기존 여행 등록이 같은 판정으로 유효한 장소 키만 읽는다."""
    ref = func.coalesce(cast(TripDayPoi.feature_uuid, Text), TripDayPoi.feature_id)
    return (
        select(ref.label("ref"))
        .select_from(TripDayPoi)
        .join(Trip, Trip.trip_id == TripDayPoi.trip_id)
        .where(
            TripDayPoi.deleted_at.is_(None),
            TripDayPoi.feature_link_broken_at.is_(None),
            or_(TripDayPoi.external_ref.is_(None), TripDayPoi.external_ref == JSON.NULL),
            or_(TripDayPoi.source.is_(None), TripDayPoi.source == "feature"),
            Trip.deleted_at.is_(None),
            ref.is_not(None),
        )
    )


async def insert_requests(db: AsyncSession, ids: list[str]) -> int:
    """검증한 장소만 등록한다. 수동 등록은 실패 시 트랜잭션 전체를 중단한다."""
    if not ids:
        return 0
    row = PoiResearchRequest
    result = await db.scalars(
        insert(row)
        .values([{"feature_id": ref} for ref in sorted(set(ids))])
        .on_conflict_do_update(
            index_elements=[row.feature_id],
            set_={
                "state": "pending",
                "attempts": 0,
                "next_attempt_at": func.now(),
                "claim_id": None,
            },
            where=(row.state == "failed") & (row.next_attempt_at <= func.now()),
        )
        .returning(row.feature_id)
    )
    return len(result.all())


async def enqueue_research(db: AsyncSession, feature_ids: Iterable[str | None]) -> None:
    """저장 성공 시에만 보이는 요청. 별도 저장점으로 원장 장애를 격리한다."""
    if settings.place_ai_enabled:
        from app.services.place_ai import enqueue

        await enqueue(db, feature_ids)
        return
    ids = [ref for ref in feature_ids if ref and valid_reference(ref)]
    if not ids:
        return
    # begin_nested가 수행할 기존 변경 flush 실패는 POI 오류로 호출자에게 전달한다.
    await db.flush()
    try:
        async with db.begin_nested():
            # 같은 장소를 동시에 담거나 원장 DDL이 실행돼도 여행 저장은 오래 기다리지 않는다.
            previous = await db.scalar(select(func.current_setting("lock_timeout")))
            await db.execute(select(func.set_config("lock_timeout", "250ms", True)))
            await insert_requests(db, ids)
            await db.execute(select(func.set_config("lock_timeout", previous, True)))
    except SQLAlchemyError:
        logger.warning("poi_research.enqueue_failed")


@dataclass(frozen=True)
class Claim:
    feature_id: str
    claim_id: uuid.UUID
    attempt: int


async def claim_next(factory: async_sessionmaker[AsyncSession]) -> Claim | None:
    """짧은 행 잠금으로 선점한다. HTTP 대기 중에는 DB 연결을 반환한다."""
    async with factory.begin() as db:
        row = await db.scalar(
            select(PoiResearchRequest)
            .where(
                PoiResearchRequest.state == "pending",
                PoiResearchRequest.next_attempt_at <= func.now(),
            )
            .order_by(PoiResearchRequest.next_attempt_at, PoiResearchRequest.feature_id)
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        if row is None:
            return None
        # 마지막 저장이 삭제·휴지통 이동·연결 해제됐다면 재전송하지 않는다.
        refs = active_references().subquery()
        active = await db.scalar(
            select(1).select_from(refs).where(refs.c.ref == row.feature_id).limit(1)
        )
        if active is None:
            await db.delete(row)
            return None
        if row.attempts > len(_RETRY_SECONDS):
            row.state = "failed"
            row.claim_id = None
            row.next_attempt_at = func.now() + timedelta(days=1)
            return None
        row.attempts += 1
        row.claim_id = uuid.uuid4()
        row.next_attempt_at = func.now() + _LEASE
        return Claim(row.feature_id, row.claim_id, row.attempts)


async def finish_claim(
    factory: async_sessionmaker[AsyncSession], claim: Claim, outcome: Outcome
) -> None:
    """만료 후 다른 워커가 선점한 행을 이전 응답으로 덮어쓰지 않는다."""
    state = "failed"
    delay: timedelta | None = timedelta(days=1)
    if outcome == "accepted":
        state, delay = "accepted", None
    elif outcome == "retry" and claim.attempt <= len(_RETRY_SECONDS):
        state = "pending"
        delay = timedelta(seconds=_RETRY_SECONDS[claim.attempt - 1])
    async with factory.begin() as db:
        await db.execute(
            update(PoiResearchRequest)
            .where(
                PoiResearchRequest.feature_id == claim.feature_id,
                PoiResearchRequest.claim_id == claim.claim_id,
                PoiResearchRequest.state == "pending",
            )
            .values(
                state=state, claim_id=None, next_attempt_at=func.now() + delay if delay else None
            )
        )
    if state == "failed":
        logger.warning("poi_research.delivery_failed")


async def _worker(client: MapResearchClient) -> None:
    while True:
        wait = 5
        try:
            factory = db_session.async_session_factory
            claim = await claim_next(factory)
            if claim:
                outcome = await client.submit(claim.feature_id)
                await finish_claim(factory, claim, outcome)
                wait = 1
        except Exception:
            # HTTP 예외에는 인증 헤더와 요청 경로가 남을 수 있다. 선점은 만료 뒤 복구한다.
            logger.warning("poi_research.worker_failed")
        await asyncio.sleep(wait)


@asynccontextmanager
async def poi_research_lifespan(app: FastAPI) -> AsyncIterator[None]:
    from app.services.place_ai import place_ai_lifespan

    # 유료 조사를 꺼도 기존 공개본의 수정과 숨김은 Map에 반영한다.
    async with place_ai_lifespan(app):
        token = (
            None if settings.place_ai_enabled else settings.pinvi_kor_travel_map_ai_research_token
        )
        if token is None:
            yield
            return
        async with httpx.AsyncClient(
            base_url=settings.pinvi_kor_travel_map_api_base_url, trust_env=False, timeout=8
        ) as http:
            client = MapResearchClient(http, token=token.get_secret_value())
            task = asyncio.create_task(_worker(client), name="poi-research")
            try:
                yield
            finally:
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
