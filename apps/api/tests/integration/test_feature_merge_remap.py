"""합친 장소의 재매핑과 되돌리기 — 실제 PostgreSQL."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

import app.commands.feature_merge_remap as command
from app.models.audit import AdminAuditLog
from app.models.curated_plan import CuratedPlanPoi, CuratedTripPlan
from app.models.poi import TripDayPoi
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.models.user import User
from app.services.feature_merge_remap import (
    MERGE_PAIRS_FORMAT,
    MERGE_PROFILE,
    ROLLBACK_ACTION,
    pairs_digest,
    parse_merge_pairs,
    rollback_merge_remap,
)
from app.services.rest_area_identity_remap import RestAreaRemapReport, run_rest_area_identity_remap

Factory = async_sessionmaker[AsyncSession]
BROKEN_AT = datetime(2026, 12, 25, tzinfo=UTC)
COLUMNS = [
    column.key
    for column in TripDayPoi.__table__.columns
    if column.key
    not in {"feature_id", "feature_uuid", "feature_link_broken_at", "version", "updated_at"}
]


class Case:
    """옛 장소 둘(``old_a``, ``old_b``)이 ``new``로 합쳐진 뒤의 여행 하나."""

    def __init__(self) -> None:
        self.old_a, self.old_b = sorted((uuid.uuid4(), uuid.uuid4()), key=str)
        self.new, self.other = uuid.uuid4(), uuid.uuid4()
        self.admin = uuid.uuid4()
        self.poi: dict[str, uuid.UUID] = {}
        self.curated = uuid.uuid4()

    def raw(self) -> bytes:
        rows = [(self.old_a, self.new), (self.old_b, self.new)]
        return json.dumps(
            {
                "format": MERGE_PAIRS_FORMAT,
                "generated_at": "2026-12-25T12:00:00Z",
                "plan_sha256": "a" * 64,
                "pair_count": len(rows),
                "pairs_sha256": pairs_digest(rows),
                "pairs": [
                    {"old_feature_uuid": str(old), "new_feature_uuid": str(new)}
                    for old, new in rows
                ],
            }
        ).encode()


@pytest.fixture
async def case(session_factory: Factory) -> Case:
    made = Case()
    async with session_factory() as db:
        admin, owner = (
            User(
                email=f"merge-{uuid.uuid4().hex}@pinvi.test",
                password_hash="x",
                nickname="시험",
                status="active",
                roles=roles,
                email_verified_at=datetime.now(UTC),
            )
            for roles in (["user", "admin"], ["user"])
        )
        db.add_all((admin, owner))
        await db.flush()
        trip = Trip(
            owner_user_id=owner.user_id,
            title="시험 여행",
            start_date=date(2026, 12, 25),
            end_date=date(2026, 12, 25),
        )
        plan = CuratedTripPlan(
            slug=f"merge-{uuid.uuid4().hex}",
            title="시험 추천",
            created_by_admin_id=admin.user_id,
            updated_by_admin_id=admin.user_id,
        )
        db.add_all((trip, plan))
        await db.flush()
        db.add(TripDay(trip_id=trip.trip_id, day_index=1))
        await db.flush()
        # 같은 여행에 옛 장소 둘과 새 장소가 함께 있다.
        seeds: dict[str, tuple[str, uuid.UUID | None]] = {
            "a": (str(made.old_a), None),
            "legacy": ("f_legacy", made.old_a),
            "b": (str(made.old_b), made.old_b),
            "new": (str(made.new), None),
            "conflict": (str(made.old_a), made.other),
            "other": (str(made.other), None),
            "deleted": (str(made.old_a), None),
        }
        for index, (name, (feature_id, feature_uuid)) in enumerate(seeds.items()):
            poi = TripDayPoi(
                trip_id=trip.trip_id,
                day_index=1,
                sort_order=f"a{index}",
                feature_id=feature_id,
                feature_uuid=feature_uuid,
                feature_snapshot={"name": f"내가 적은 이름 {name}"},
                user_note=f"메모 {name}",
                planned_arrival_at=BROKEN_AT,
                feature_link_broken_at=BROKEN_AT if name == "a" else None,
                deleted_at=BROKEN_AT if name == "deleted" else None,
                added_by_user_id=owner.user_id,
            )
            db.add(poi)
            await db.flush()
            made.poi[name] = poi.attachment_id
        curated = CuratedPlanPoi(
            curated_plan_id=plan.curated_plan_id,
            day_index=1,
            sort_order="a0",
            feature_id=str(made.old_b),
        )
        db.add(curated)
        await db.flush()
        made.admin, made.curated = admin.user_id, curated.curated_poi_id
        await db.commit()
    return made


async def _snapshot(factory: Factory, case: Case) -> dict[str, dict[str, Any]]:
    async with factory() as db:
        rows = {}
        for name, poi_id in case.poi.items():
            row = await db.get(TripDayPoi, poi_id)
            assert row is not None
            rows[name] = {
                "ref": (row.feature_id, row.feature_uuid),
                "broken": row.feature_link_broken_at,
                "own": {key: getattr(row, key) for key in COLUMNS},
            }
        curated = await db.get(CuratedPlanPoi, case.curated)
        assert curated is not None
        rows["curated"] = {"ref": (curated.feature_id, curated.feature_uuid)}
        return rows


async def _move(factory: Factory, case: Case, *, apply: bool) -> RestAreaRemapReport:
    async with factory() as db:
        report = await run_rest_area_identity_remap(
            db,
            parse_merge_pairs(case.raw()),
            apply=apply,
            actor_user_id=case.admin,
            access_reason="시험",
            profile=MERGE_PROFILE,
        )
        await (db.commit() if apply else db.rollback())
        return report


async def _undo(factory: Factory, case: Case, request_id: uuid.UUID, *, apply: bool):  # type: ignore[no-untyped-def]
    async with factory() as db:
        report = await rollback_merge_remap(
            db, request_id, apply=apply, actor_user_id=case.admin, access_reason="시험"
        )
        await (db.commit() if apply else db.rollback())
        return report


async def test_moves_only_the_reference_and_rolls_back_exactly(
    session_factory: Factory, case: Case
) -> None:
    before = await _snapshot(session_factory, case)
    preview = await _move(session_factory, case, apply=False)
    assert (preview.totals()["remappable"], preview.totals()["conflict"]) == (4, 1)
    assert preview.request_id is None
    assert await _snapshot(session_factory, case) == before

    applied = await _move(session_factory, case, apply=True)
    assert applied.totals()["remapped_rows"] == 4
    moved = await _snapshot(session_factory, case)
    new = str(case.new)
    assert moved["a"]["ref"] == (new, None) and moved["a"]["broken"] is None
    assert moved["legacy"]["ref"] == (new, case.new)
    assert moved["b"]["ref"] == (new, case.new)
    assert moved["curated"]["ref"] == (new, None)
    for name in ("new", "conflict", "other", "deleted"):
        assert moved[name] == before[name]
    # 이용자가 적은 값, 차례, 날짜는 그대로다.
    assert all(moved[name]["own"] == before[name]["own"] for name in case.poi)

    again = await _move(session_factory, case, apply=True)
    assert again.totals()["remapped_rows"] == 0
    assert applied.request_id is not None

    look = await _undo(session_factory, case, applied.request_id, apply=False)
    assert (look.counts["restorable"], look.restored_rows) == (4, 0)
    assert await _snapshot(session_factory, case) == moved
    done = await _undo(session_factory, case, applied.request_id, apply=True)
    assert done.restored_rows == 4
    # 처음부터 새 장소이던 "new"를 포함해 모두 처음과 같다.
    assert await _snapshot(session_factory, case) == before

    twice = await _undo(session_factory, case, applied.request_id, apply=True)
    assert (twice.counts["already_restored"], twice.restored_rows) == (4, 0)
    async with session_factory() as db:
        logs = (
            await db.scalars(
                select(AdminAuditLog).where(
                    AdminAuditLog.action == ROLLBACK_ACTION,
                    AdminAuditLog.request_id == done.request_id,
                )
            )
        ).all()
    assert len(logs) == 4


async def test_rollback_keeps_user_edits_and_leaves_other_places(
    session_factory: Factory, case: Case
) -> None:
    applied = await _move(session_factory, case, apply=True)
    assert applied.request_id is not None
    async with session_factory() as db:
        edited = await db.get(TripDayPoi, case.poi["a"])
        moved_on = await db.get(TripDayPoi, case.poi["legacy"])
        deleted = await db.get(TripDayPoi, case.poi["b"])
        assert edited is not None and moved_on is not None and deleted is not None
        edited.user_note, edited.sort_order = "새 메모", "z9"
        edited.feature_snapshot = {"name": "새 이름"}
        edited.version += 1
        moved_on.feature_id, moved_on.feature_uuid = str(case.other), case.other
        moved_on.version += 1
        deleted.deleted_at = datetime.now(UTC)
        await db.commit()
    before = await _snapshot(session_factory, case)

    look = await _undo(session_factory, case, applied.request_id, apply=False)
    assert (look.counts["edited"], look.restored_rows) == (1, 0)
    assert await _snapshot(session_factory, case) == before
    report = await _undo(session_factory, case, applied.request_id, apply=True)
    assert report.counts == {
        "restorable": 1,
        "edited": 1,
        "moved_on": 1,
        "deleted": 1,
        "already_restored": 0,
    }
    assert (report.restored_rows, len(report.skipped)) == (2, 2)
    after = await _snapshot(session_factory, case)
    assert after["curated"]["ref"] == (str(case.old_b), None)
    # 메모, 이름, 차례를 고친 항목은 장소 참조만 앞 값이고 고친 내용은 그대로다.
    assert after["a"]["ref"] == (str(case.old_a), None) and after["a"]["broken"] == BROKEN_AT
    assert after["a"]["own"] == before["a"]["own"]
    # 다른 장소로 바꾼 항목과 지운 항목은 조금도 바뀌지 않는다.
    untouched = set(case.poi) - {"a"}
    assert {name: after[name] for name in untouched} == {name: before[name] for name in untouched}

    twice = await _undo(session_factory, case, applied.request_id, apply=True)
    assert (twice.counts["already_restored"], twice.restored_rows) == (2, 0)
    assert await _snapshot(session_factory, case) == after


async def test_failure_midway_changes_nothing(
    session_factory: Factory, case: Case, monkeypatch: pytest.MonkeyPatch
) -> None:
    import app.services.rest_area_identity_remap as service

    before = await _snapshot(session_factory, case)
    append, calls = service.append_admin_audit, 0

    async def _fail_on_third(*args: Any, **kwargs: Any) -> Any:
        nonlocal calls
        calls += 1
        if calls == 3:
            raise RuntimeError("중단")
        return await append(*args, **kwargs)

    monkeypatch.setattr(service, "append_admin_audit", _fail_on_third)
    with pytest.raises(RuntimeError, match="중단"):
        await _move(session_factory, case, apply=True)
    assert await _snapshot(session_factory, case) == before


async def test_large_pair_file_is_one_query(session_factory: Factory, case: Case) -> None:
    olds = sorted({uuid.uuid4() for _ in range(40_000)} | {case.old_a}, key=str)
    pairs = parse_merge_pairs(case.raw())
    big = type(pairs)(
        pairs=dict.fromkeys(olds, case.new),
        ambiguous=frozenset(),
        retired=frozenset(olds),
        sha256=pairs.sha256,
        generated_at=None,
    )
    async with session_factory() as db:
        report = await run_rest_area_identity_remap(db, big, apply=False, profile=MERGE_PROFILE)
        await db.rollback()
    assert report.totals()["remappable"] == 2


async def test_command_checks_reviewed_rows_before_commit(
    session_factory: Factory,
    case: Case,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class _Engine:
        async def dispose(self) -> None: ...

    monkeypatch.setattr(command.db_session, "async_session_factory", session_factory)
    monkeypatch.setattr(command.db_session, "engine", _Engine())
    applied = await _move(session_factory, case, apply=True)
    moved = await _snapshot(session_factory, case)
    parser_args = {
        "apply": True,
        "actor_user_id": case.admin,
        "access_reason": "시험",
        "rollback": applied.request_id,
    }

    def args(**extra: Any) -> Any:
        return type("Args", (), {**parser_args, **extra})()

    with pytest.raises(command.ExpectationError):
        await command._run(args(expect_rows=3), None)
    with pytest.raises(command.ExpectationError):
        await command._run(args(expect_rows=0, rollback=uuid.uuid4()), None)
    assert await _snapshot(session_factory, case) == moved
    result = await command._run(args(expect_rows=4), None)
    assert result["restored_rows"] == 4
    assert command.nothing_to_roll_back(result) is None
    again = await command._run(args(expect_rows=4), None)
    assert "이미 앞 값" in (command.nothing_to_roll_back(again) or "")


async def test_chained_moves_roll_back_from_the_last_one(
    session_factory: Factory, case: Case
) -> None:
    before = await _snapshot(session_factory, case)
    first = await _move(session_factory, case, apply=True)
    pairs = parse_merge_pairs(case.raw())
    chained = type(pairs)(
        pairs={case.new: case.other},
        ambiguous=frozenset(),
        retired=frozenset({case.new}),
        sha256=pairs.sha256,
        generated_at=None,
    )
    async with session_factory() as db:
        second = await run_rest_area_identity_remap(
            db,
            chained,
            apply=True,
            actor_user_id=case.admin,
            access_reason="시험",
            profile=MERGE_PROFILE,
        )
        await db.commit()
    assert first.request_id is not None and second.request_id is not None

    # 먼저 옮긴 것부터 되돌리면 모두 다른 장소를 가리켜 아무것도 바뀌지 않는다. 명령은 이를 알린다.
    wrong = await _undo(session_factory, case, first.request_id, apply=False)
    assert wrong.counts["moved_on"] == wrong.recorded_rows == 4
    assert "나중 것부터" in (command.nothing_to_roll_back(wrong.as_dict()) or "")

    await _undo(session_factory, case, second.request_id, apply=True)
    await _undo(session_factory, case, first.request_id, apply=True)
    assert await _snapshot(session_factory, case) == before
