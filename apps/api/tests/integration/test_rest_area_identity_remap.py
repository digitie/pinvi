"""휴게소 정체 재매핑 — 실제 PostgreSQL에서 dry-run·적용·멱등·감사 기록."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, date, datetime
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.audit import AdminAuditLog
from app.models.curated_plan import CuratedPlanPoi, CuratedTripPlan
from app.models.poi import TripDayPoi
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.models.user import User
from app.services.rest_area_identity_remap import (
    AUDIT_ACTION,
    PAIRS_FORMAT,
    RestAreaRemapActorError,
    parse_rest_area_pairs,
    run_rest_area_identity_remap,
)

OLD = uuid.uuid4()
NEW = uuid.uuid4()
AMBIG = uuid.uuid4()
UNPAIRED = uuid.uuid4()
OTHER = uuid.uuid4()


def _pairs():  # type: ignore[no-untyped-def]
    return parse_rest_area_pairs(
        json.dumps(
            {
                "format": PAIRS_FORMAT,
                "pairs": [{"old_feature_uuid": str(OLD), "new_feature_uuid": str(NEW)}],
                "ambiguous": [
                    {
                        "old_feature_uuid": str(AMBIG),
                        "candidate_new_feature_uuids": [str(uuid.uuid4()), str(uuid.uuid4())],
                    }
                ],
                "retired_rest_area_feature_uuids": [str(OLD), str(AMBIG), str(UNPAIRED)],
                "active_rest_area_feature_uuids": [str(NEW)],
            }
        ).encode()
    )


async def _seed(db: AsyncSession) -> dict[str, uuid.UUID]:
    admin = User(
        email=f"remap-admin-{uuid.uuid4().hex}@pinvi.test",
        password_hash="x",
        nickname="운영자",
        status="active",
        roles=["user", "admin"],
        email_verified_at=datetime.now(UTC),
    )
    owner = User(
        email=f"remap-{uuid.uuid4().hex}@pinvi.test",
        password_hash=None,
        nickname="여행자",
        status="active",
        email_verified_at=datetime.now(UTC),
    )
    db.add_all((admin, owner))
    await db.flush()
    trip = Trip(
        owner_user_id=owner.user_id,
        title="휴게소 여행",
        start_date=date(2026, 12, 3),
        end_date=date(2026, 12, 3),
    )
    db.add(trip)
    await db.flush()
    db.add(TripDay(trip_id=trip.trip_id, day_index=1))
    await db.flush()

    def poi(sort: str, feature_id: str | None, feature_uuid: uuid.UUID | None = None) -> TripDayPoi:
        return TripDayPoi(
            trip_id=trip.trip_id,
            day_index=1,
            sort_order=sort,
            feature_id=feature_id,
            feature_uuid=feature_uuid,
            feature_snapshot={"name": "강릉휴게소"},
            added_by_user_id=owner.user_id,
        )

    literal = poi("a0", str(OLD))  # 새로 담긴 POI(UUID 문자열, shadow 없음)
    # 옛 휴게소 퇴역으로 깨짐 표시
    literal.feature_link_broken_at = datetime(2026, 12, 3, tzinfo=UTC)
    legacy = poi("a1", "f_legacy_gangneung", OLD)  # cutover가 채운 legacy
    ambiguous = poi("a2", str(AMBIG))
    unpaired = poi("a3", str(UNPAIRED))
    conflict = poi("a4", str(OLD), OTHER)
    unrelated = poi("a5", str(OTHER))
    deleted = poi("a6", str(OLD))
    deleted.deleted_at = datetime.now(UTC)
    plan = CuratedTripPlan(
        slug=f"remap-{uuid.uuid4().hex}",
        title="휴게소 추천",
        created_by_admin_id=admin.user_id,
        updated_by_admin_id=admin.user_id,
    )
    db.add_all((literal, legacy, ambiguous, unpaired, conflict, unrelated, deleted, plan))
    await db.flush()
    curated = CuratedPlanPoi(
        curated_plan_id=plan.curated_plan_id, day_index=1, sort_order="a0", feature_id=str(OLD)
    )
    db.add(curated)
    await db.flush()
    return {
        "admin": admin.user_id,
        "literal": literal.attachment_id,
        "legacy": legacy.attachment_id,
        "conflict": conflict.attachment_id,
        "deleted": deleted.attachment_id,
        "curated": curated.curated_poi_id,
    }


@pytest.mark.asyncio
async def test_dry_run_counts_then_apply_is_audited_and_idempotent(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as db:
        ids = await _seed(db)
        await db.commit()

    pairs = _pairs()
    async with session_factory() as db:
        dry = await run_rest_area_identity_remap(db, pairs, apply=False)
        await db.rollback()
    totals = dry.totals()
    assert totals["found"] == 6  # literal·legacy·curated + ambiguous·unpaired·conflict
    assert totals["remappable"] == 3
    assert (totals["ambiguous"], totals["unpaired"], totals["conflict"]) == (1, 1, 1)
    assert totals["already_new"] == 0
    assert totals["remapped_rows"] == 0

    async with session_factory() as db:
        poi = await db.get(TripDayPoi, ids["literal"])
        assert poi is not None and poi.feature_id == str(OLD)  # dry-run은 쓰지 않았다

    async with session_factory() as db:
        with pytest.raises(RestAreaRemapActorError):
            await run_rest_area_identity_remap(
                db, pairs, apply=True, actor_user_id=uuid.uuid4(), access_reason="시험"
            )
        await db.rollback()

    async with session_factory() as db:
        applied = await run_rest_area_identity_remap(
            db, pairs, apply=True, actor_user_id=ids["admin"], access_reason="시험 재매핑"
        )
        await db.commit()
    assert applied.totals()["remapped_rows"] == 3

    async with session_factory() as db:
        literal = await db.get(TripDayPoi, ids["literal"])
        legacy = await db.get(TripDayPoi, ids["legacy"])
        conflict = await db.get(TripDayPoi, ids["conflict"])
        deleted = await db.get(TripDayPoi, ids["deleted"])
        curated = await db.get(CuratedPlanPoi, ids["curated"])
        assert literal is not None and legacy is not None and curated is not None
        assert conflict is not None and deleted is not None
        # shadow가 비어 있던 행은 비워 두고, 차 있던 행은 새 UUID로 옮긴다.
        assert (literal.feature_id, literal.feature_uuid, literal.version) == (str(NEW), None, 2)
        # 살아 있는 새 휴게소로 이어졌으니 깨짐 표시를 지운다.
        assert literal.feature_link_broken_at is None
        assert (legacy.feature_id, legacy.feature_uuid) == (str(NEW), NEW)
        assert (curated.feature_id, curated.feature_uuid) == (str(NEW), None)
        assert (conflict.feature_id, conflict.feature_uuid) == (str(OLD), OTHER)
        assert deleted.feature_id == str(OLD)
        audits = list(
            (
                await db.scalars(select(AdminAuditLog).where(AdminAuditLog.action == AUDIT_ACTION))
            ).all()
        )
        assert len(audits) == 3
        assert {audit.resource_id for audit in audits} == {
            str(ids["literal"]),
            str(ids["legacy"]),
            str(ids["curated"]),
        }
        assert all(audit.actor_user_id == ids["admin"] for audit in audits)
        assert len({audit.request_id for audit in audits}) == 1
        assert all(
            (audit.after_state or {}).get("pairs_sha256") == pairs.sha256 for audit in audits
        )
        literal_audit = next(a for a in audits if a.resource_id == str(ids["literal"]))
        assert (literal_audit.before_state or {})["feature_link_broken_at"] is not None

    async with session_factory() as db:
        again = await run_rest_area_identity_remap(
            db, pairs, apply=True, actor_user_id=ids["admin"], access_reason="시험 재매핑"
        )
        await db.commit()
    totals = again.totals()
    assert totals["remappable"] == 0
    assert totals["already_new"] == 3
    assert totals["remapped_rows"] == 0


def _runbook_rollback_block(request_id: uuid.UUID) -> str:
    """runbook §4의 되돌리기 블록(표시 줄 사이)에서 DO 문만 꺼낸다 — 바깥 BEGIN/COMMIT은 시험 transaction이 맡는다."""
    runbook = Path(__file__).resolve().parents[4] / "docs/runbooks/rest-area-identity-remap.md"
    text_ = runbook.read_text("utf-8")
    block = text_.split("-- ROLLBACK-BEGIN", 1)[1].split("-- ROLLBACK-END", 1)[0]
    start = block.index("DO $rollback$")
    end = block.index("$rollback$;", start + len("DO $rollback$")) + len("$rollback$")
    return block[start:end].replace("<request_id>", str(request_id))


async def _run_sql(db: AsyncSession, sql: str) -> None:
    """psql처럼 simple query로 보낸다(드라이버 매개변수 처리 없이 — RAISE의 `%`가 그대로 간다)."""
    raw = await (await db.connection()).get_raw_connection()
    await raw.driver_connection.execute(sql)  # type: ignore[union-attr]


@pytest.mark.asyncio
async def test_runbook_rollback_restores_one_run_and_refuses_partial(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as db:
        ids = await _seed(db)
        await db.commit()
    pairs = _pairs()
    async with session_factory() as db:
        await run_rest_area_identity_remap(
            db, pairs, apply=True, actor_user_id=ids["admin"], access_reason="시험 재매핑"
        )
        await db.commit()
    async with session_factory() as db:
        request_id = (
            await db.scalars(
                select(AdminAuditLog.request_id).where(AdminAuditLog.action == AUDIT_ACTION)
            )
        ).first()
    assert request_id is not None
    block = _runbook_rollback_block(request_id)

    async with session_factory() as db:
        await _run_sql(db, block)
        await db.commit()

    async with session_factory() as db:
        literal = await db.get(TripDayPoi, ids["literal"])
        legacy = await db.get(TripDayPoi, ids["legacy"])
        curated = await db.get(CuratedPlanPoi, ids["curated"])
        assert literal is not None and legacy is not None and curated is not None
        assert (literal.feature_id, literal.feature_uuid) == (str(OLD), None)
        assert literal.feature_link_broken_at == datetime(2026, 12, 3, tzinfo=UTC)
        assert (legacy.feature_id, legacy.feature_uuid) == ("f_legacy_gangneung", OLD)
        assert (curated.feature_id, curated.feature_uuid) == (str(OLD), None)

    # 같은 실행을 두 번 되돌리면 지금 값이 그 실행이 쓴 값이 아니라 0행 — 수가 달라 예외, 아무것도 바뀌지 않는다.
    async with session_factory() as db:
        with pytest.raises(Exception, match="감사 기록"):
            await _run_sql(db, block)
        await db.rollback()
