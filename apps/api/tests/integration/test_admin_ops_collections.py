"""수집 화면 API와 표 — 실제 PG와 가짜 공유 Dagster로 본다."""

# ruff: noqa: S608 — 시험 SQL의 식별자는 모듈 상수뿐이다.
from __future__ import annotations

import importlib.util
import time
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
import pytest_asyncio
from kortravelcommon.collection_load import LoadSample, delete_old_loads, save_samples
from sqlalchemy import text
from sqlalchemy.exc import ProgrammingError

from app.core.config import settings
from app.core.ops_console import SCHEMA, purge_once
from app.models.user import User
from app.services import ops_collections, ops_dagster
from app.services.ops_registry import PINVI_ETL_SCHEDULES

pytestmark = pytest.mark.asyncio

LOCATION = settings.pinvi_dagster_location_name
JOBS = {item.name: item.job_name for item in PINVI_ETL_SCHEDULES}
KASI = "kasi_special_days_job_schedule"
RUN_ID = str(uuid.uuid4())
_MIGRATION = (
    Path(__file__).resolve().parents[2] / "alembic/versions/20261223_0120_ops_collections.py"
)


class FakeShared:
    """공유 Dagster. PinVi와 다른 앱의 일정을 함께 돌려준다."""

    down = False

    def __init__(self) -> None:
        self.sent: list[str] = []

    async def read_shared(self, query: str, variables: dict[str, Any]) -> dict[str, Any]:
        self.sent.append(query)
        if self.down:
            raise ops_dagster.DagsterUnavailable("CONNECT_ERROR")
        if "OpsServerSchedules" in query:
            other = [("forest_schedule", "forest_job", "35 3 * * *")]
            own = [(s.name, s.job_name, s.cron_schedule) for s in PINVI_ETL_SCHEDULES]
            nodes = [self._repository(LOCATION, own), self._repository("kor-travel-forest", other)]
            return {
                "data": {
                    "repositoriesOrError": {"__typename": "RepositoryConnection", "nodes": nodes}
                }
            }
        if "OpsRunLimits" in query:
            return {"data": {"instance": {}}}
        now = time.time()
        run = {
            "runId": RUN_ID,
            "pipelineName": JOBS[KASI],
            "status": "SUCCESS",
            "creationTime": now - 65,
            "startTime": now - 60,
            "endTime": now - 30,
            "allPools": [],
            "tags": [{"key": "dagster/code_location", "value": LOCATION}],
            "repositoryOrigin": {"repositoryLocationName": LOCATION},
        }
        names = ["runs", "active", *(f"{kind}{i}" for kind in "rf" for i in range(20))]
        return {"data": {name: {"__typename": "Runs", "results": [run]} for name in names}}

    @staticmethod
    def _repository(location: str, schedules: list[tuple[str, str, str]]) -> dict[str, Any]:
        return {
            "name": "__repository__",
            "location": {"name": location},
            "jobs": [{"name": job, "tags": [], "runTags": []} for _, job, _ in schedules],
            "schedules": [
                {
                    "name": name,
                    "cronSchedule": cron,
                    "executionTimezone": "Asia/Seoul",
                    "pipelineName": job,
                    "scheduleState": {"status": "RUNNING"},
                    "metadataEntries": [],
                }
                for name, job, cron in schedules
            ],
        }


@pytest_asyncio.fixture
async def shared(client: Any, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[FakeShared]:
    from app.main import app

    fake = FakeShared()
    monkeypatch.setattr(ops_dagster.state, "bridge_executor", fake)
    app.state.ops_collection_console = None
    yield fake
    app.state.ops_collection_console = None


async def _cookies(session_factory: Any, auth_cookies: Any, *roles: str) -> dict[str, str]:
    async with session_factory() as db:
        user = User(
            email=f"collections_{uuid.uuid4().hex[:8]}@pinvi.test",
            password_hash="x",
            nickname="수집",
            status="active",
            roles=list(roles),
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        await db.commit()
        cookies: dict[str, str] = auth_cookies(str(user.user_id))
        return cookies


def _sample(run_id: str, job: str, started_at: datetime) -> LoadSample:
    return LoadSample(
        run_id=run_id,
        job_name=job,
        started_at=started_at,
        finished=True,
        samples=3,
        cpu_seconds=1.5,
        peak_rss_bytes=200_000_000,
        read_bytes=1,
        write_bytes=1,
        db_active_seconds=0.5,
        db_lock_seconds=0,
        db_read_bytes=1,
        db_wal_bytes=1,
        now_cpu_cores=0,
        now_rss_bytes=0,
        now_read_per_second=0,
        now_write_per_second=0,
        now_db_sessions=0,
        now_db_active=0,
        now_db_waiting=0,
    )


async def test_collections_are_shown_locked_with_other_apps_in_the_timeline(
    client: Any, session_factory: Any, auth_cookies: Any, shared: FakeShared
) -> None:
    async with session_factory() as db:
        conn = await db.connection()
        sample = _sample(RUN_ID, JOBS[KASI], datetime.now(UTC) - timedelta(minutes=1))
        await conn.run_sync(lambda sync: save_samples(sync, ops_collections.LOAD_TABLES, [sample]))
        await db.commit()
    cookies = await _cookies(session_factory, auth_cookies, "user", "operator")

    listed = await client.get("/admin/ops/collections", cookies=cookies)
    assert listed.status_code == 200, listed.text
    items = {item["schedule"]: item for item in listed.json()["data"]["items"]}
    assert set(items) == set(JOBS)
    for item in items.values():
        assert item["edit"]["editable"] == [] and item["edit"]["locked_reason"]
        assert item["allowed_actions"] == [] and item["enabled"] is True
    assert items[KASI]["last_run"]["status"] == "SUCCESS"
    assert items[KASI]["last_load"]["peak_rss_bytes"] == 200_000_000

    detail = await client.get(f"/admin/ops/collections/{KASI}", cookies=cookies)
    assert detail.status_code == 200, detail.text
    assert detail.json()["data"]["about"]["source"] == "한국천문연구원 특일 정보"

    timeline = await client.get("/admin/ops/collections/timeline", cookies=cookies)
    assert timeline.status_code == 200, timeline.text
    assert {row["app"] for row in timeline.json()["data"]["rows"]} >= {"PinVi", "Forest"}

    live = await client.get("/admin/ops/collections/live", cookies=cookies)
    assert live.status_code == 200, live.text
    async with session_factory() as db:
        until = await db.scalar(text(f"SELECT until FROM {SCHEMA}.collection_run_load_watch"))
        assert until > datetime.now(UTC)
    assert shared.sent and all(query.startswith("query") for query in shared.sent)


async def test_list_survives_a_dagster_outage(
    client: Any, session_factory: Any, auth_cookies: Any, shared: FakeShared
) -> None:
    shared.down = True
    cookies = await _cookies(session_factory, auth_cookies, "user", "operator")
    listed = await client.get("/admin/ops/collections", cookies=cookies)
    assert listed.status_code == 200, listed.text
    items = listed.json()["data"]["items"]
    assert len(items) == len(JOBS)
    assert all(item["enabled"] is None and item["label"] for item in items)


async def test_collections_are_read_only_and_hidden_from_others(
    client: Any, session_factory: Any, auth_cookies: Any, shared: FakeShared
) -> None:
    admin = await _cookies(session_factory, auth_cookies, "user", "admin", "operator")
    capabilities = (await client.get("/admin/ops/capabilities", cookies=admin)).json()["data"]
    assert "collections" in capabilities["capabilities"]
    assert not {"schedule.set_cron", "schedule.clear_cron", "job.launch"} & set(
        capabilities["actions"]
    )
    preview = await client.get(
        f"/admin/ops/collections/{KASI}/preview", params={"cron": "0 4 * * *"}, cookies=admin
    )
    assert preview.status_code == 404
    refused = await client.post(
        "/admin/ops/actions",
        json={
            "action": "schedule.set_cron",
            "target": {"kind": "schedule", "id": KASI},
            "reason": "시험으로 보내는 요청",
            "params": {"cron": "0 4 * * *"},
        },
        headers={"Idempotency-Key": str(uuid.uuid4())},
        cookies=admin,
    )
    assert 400 <= refused.status_code < 500, refused.text
    async with session_factory() as db:
        assert (
            await db.scalar(text(f"SELECT count(*) FROM {SCHEMA}.dagster_schedule_settings")) == 0
        )

    member = await _cookies(session_factory, auth_cookies, "user")
    for path in ("", "/timeline", "/live", f"/{KASI}"):
        hidden = await client.get(f"/admin/ops/collections{path}", cookies=member)
        assert hidden.status_code in (401, 403, 404), path
    assert shared.sent == []


async def test_runtime_role_can_do_exactly_what_the_app_and_the_etl_need(
    session_factory: Any,
) -> None:
    """운영의 API와 ETL은 표 소유자가 아니라 runtime 역할로 접속한다. 권한이 빠지면 여기서 실패한다."""
    spec = importlib.util.spec_from_file_location("m0120", _MIGRATION)
    assert spec is not None and spec.loader is not None
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    role = f"collections_{uuid.uuid4().hex[:8]}"
    job = f"job_{uuid.uuid4().hex[:8]}"
    tables = ops_collections.LOAD_TABLES
    async with session_factory() as db:
        await db.execute(text(f'CREATE ROLE "{role}" NOLOGIN'))
        await db.execute(text(f'GRANT USAGE ON SCHEMA {SCHEMA} TO "{role}"'))
        await db.execute(text(f'SET LOCAL ROLE "{role}"'))

        async def denied(statement: str) -> None:
            with pytest.raises(ProgrammingError, match="permission denied"):
                async with db.begin_nested():
                    await db.execute(text(statement))

        await denied(f"SELECT 1 FROM {SCHEMA}.collection_run_load")
        await denied(f"SELECT {SCHEMA}.purge_collection_loads(1)")
        await db.execute(text("RESET ROLE"))
        for statement in migration.runtime_grant_sql(role):
            await db.execute(text(statement))
        await db.execute(text(f'SET LOCAL ROLE "{role}"'))

        conn = await db.connection()
        sample = _sample(str(uuid.uuid4()), job, datetime.now(UTC))
        for _ in range(2):  # 새로 적고, 같은 실행을 다시 적는다
            await conn.run_sync(lambda sync: save_samples(sync, tables, [sample]))
        await db.execute(text(f"SELECT * FROM {SCHEMA}.dagster_schedule_settings"))
        await db.execute(text(f"SELECT {SCHEMA}.purge_collection_loads(1)"))
        await denied(f"DELETE FROM {SCHEMA}.collection_run_load")
        await denied(
            f"INSERT INTO {SCHEMA}.dagster_schedule_settings "
            "(schedule_name, base_cron, revision, updated_by, reason) VALUES ('a', 'b', 1, 'c', 'd')"
        )
        await db.rollback()  # 역할도 함께 사라진다


async def test_purge_keeps_what_common_keeps(session_factory: Any) -> None:
    now = datetime.now(UTC)
    old, new = str(uuid.uuid4()), str(uuid.uuid4())
    busy, quiet = f"busy_{uuid.uuid4().hex[:8]}", f"quiet_{uuid.uuid4().hex[:8]}"
    async with session_factory() as db:
        conn = await db.connection()
        samples = [
            _sample(old, quiet, now - timedelta(days=91)),
            _sample(new, quiet, now - timedelta(days=89)),
            *(_sample(str(uuid.uuid4()), busy, now - timedelta(minutes=i)) for i in range(2003)),
        ]
        await conn.run_sync(lambda sync: save_samples(sync, ops_collections.LOAD_TABLES, samples))
        await db.commit()
        # 같은 자료에서 common의 삭제가 지울 수를 먼저 세고 되돌린다.
        conn = await db.connection()
        expected = await conn.run_sync(
            lambda sync: delete_old_loads(sync, ops_collections.LOAD_TABLES)
        )
        await db.rollback()

    totals = await purge_once()

    assert totals["collection_run_load"] == expected == 4
    async with session_factory() as db:
        kept = text(
            f"SELECT job_name, count(*) FROM {SCHEMA}.collection_run_load "
            "WHERE job_name IN (:busy, :quiet) GROUP BY 1"
        )
        rows = (await db.execute(kept, {"busy": busy, "quiet": quiet})).all()
        assert {row[0]: row[1] for row in rows} == {busy: 2000, quiet: 1}
