"""기존 여행 한 건의 Map 조사 요청을 확인하거나 원장에 등록한다. 직접 전송하지 않는다."""

import argparse
import asyncio
import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.clients.kor_travel_map_research import valid_reference
from app.db import session as db_session
from app.models.poi import TripDayPoi
from app.models.trip import Trip
from app.services.poi_research import active_references, insert_requests


@dataclass(frozen=True)
class Report:
    eligible: int
    enqueued: int


async def catch_up(
    factory: async_sessionmaker[AsyncSession],
    trip_id: uuid.UUID,
    *,
    max_places: int | None = None,
) -> Report:
    async with factory.begin() as db:
        trip = await db.scalar(
            select(Trip.trip_id).where(Trip.trip_id == trip_id, Trip.deleted_at.is_(None))
        )
        if trip is None:
            raise ValueError("활성 여행을 찾을 수 없습니다.")
        refs = await db.scalars(active_references().where(TripDayPoi.trip_id == trip).distinct())
        ids = [ref for ref in refs if valid_reference(ref)]
        if max_places is None:
            return Report(len(ids), 0)
        if max_places < 1 or len(ids) > max_places:
            raise ValueError("선택한 장소 수가 승인 범위를 벗어나 등록하지 않았습니다.")
        return Report(len(ids), await insert_requests(db, ids))


async def _run(trip_id: uuid.UUID, max_places: int | None) -> Report:
    try:
        return await catch_up(db_session.async_session_factory, trip_id, max_places=max_places)
    finally:
        await db_session.engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--trip-id", type=uuid.UUID, required=True, help="요청받은 여행 한 건")
    parser.add_argument("--enqueue", action="store_true", help="확인한 여행만 등록")
    parser.add_argument("--max-places", type=int, help="허용한 고유 장소 수 상한")
    args = parser.parse_args()
    if args.enqueue != (args.max_places is not None):
        parser.error("등록하려면 --enqueue와 --max-places를 함께 지정하세요.")
    try:
        report = asyncio.run(_run(args.trip_id, args.max_places))
    except ValueError as exc:
        parser.error(str(exc))
    print(f"dry_run={not args.enqueue} eligible={report.eligible} enqueued={report.enqueued}")


if __name__ == "__main__":
    main()
