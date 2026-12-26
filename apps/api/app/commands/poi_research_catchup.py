"""기존 여행 한 건의 Map 조사 요청을 확인하거나 원장에 등록한다. 직접 전송하지 않는다."""

import argparse
import asyncio
import uuid
from dataclasses import dataclass

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.clients.kor_travel_map_research import valid_reference
from app.db import session as db_session
from app.models.poi import TripDayPoi
from app.models.poi_research import PoiResearchRequest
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
    requeue_accepted: str | None = None,
) -> Report:
    if requeue_accepted is not None and (
        not valid_reference(requeue_accepted) or max_places not in (None, 1)
    ):
        raise ValueError("재등록은 유효한 Map 장소 한 곳만 허용합니다.")
    async with factory.begin() as db:
        trip = await db.scalar(
            select(Trip.trip_id).where(Trip.trip_id == trip_id, Trip.deleted_at.is_(None))
        )
        if trip is None:
            raise ValueError("활성 여행을 찾을 수 없습니다.")
        selected = active_references().where(TripDayPoi.trip_id == trip)
        if requeue_accepted is not None:
            row = PoiResearchRequest
            # 같은 여행에 남아 있는 한 장소만 원자적으로 전환한다. 선점과 실패 대기는 보존한다.
            scope = (
                row.feature_id == requeue_accepted,
                row.feature_id.in_(selected),
                row.state == "accepted",
                row.claim_id.is_(None),
            )
            if max_places is None:
                exists = await db.scalar(select(row.feature_id).where(*scope))
                return Report(int(exists is not None), 0)
            changed = await db.scalar(
                update(row)
                .where(*scope)
                .values(state="pending", attempts=0, next_attempt_at=func.now())
                .returning(row.feature_id)
                .execution_options(synchronize_session=False)
            )
            count = int(changed is not None)
            return Report(count, count)
        refs = await db.scalars(selected.distinct())
        ids = [ref for ref in refs if valid_reference(ref)]
        if max_places is None:
            return Report(len(ids), 0)
        if max_places < 1 or len(ids) > max_places:
            raise ValueError("선택한 장소 수가 승인 범위를 벗어나 등록하지 않았습니다.")
        return Report(len(ids), await insert_requests(db, ids))


async def _run(trip_id: uuid.UUID, max_places: int | None, requeue_accepted: str | None) -> Report:
    try:
        return await catch_up(
            db_session.async_session_factory,
            trip_id,
            max_places=max_places,
            requeue_accepted=requeue_accepted,
        )
    finally:
        await db_session.engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--trip-id", type=uuid.UUID, required=True, help="요청받은 여행 한 건")
    parser.add_argument("--enqueue", action="store_true", help="확인한 여행만 등록")
    parser.add_argument("--max-places", type=int, help="허용한 고유 장소 수 상한")
    parser.add_argument(
        "--requeue-accepted",
        metavar="FEATURE_ID",
        help="Map 삭제를 확인한 기존 접수 한 건만 재등록",
    )
    args = parser.parse_args()
    if args.enqueue != (args.max_places is not None):
        parser.error("등록하려면 --enqueue와 --max-places를 함께 지정하세요.")
    if args.requeue_accepted is not None and (
        not valid_reference(args.requeue_accepted) or args.max_places not in (None, 1)
    ):
        parser.error("재등록은 유효한 장소 키와 등록 상한 1이 필요합니다.")
    try:
        report = asyncio.run(_run(args.trip_id, args.max_places, args.requeue_accepted))
    except ValueError as exc:
        parser.error(str(exc))
    print(f"dry_run={not args.enqueue} eligible={report.eligible} enqueued={report.enqueued}")


if __name__ == "__main__":
    main()
