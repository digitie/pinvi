"""공용 운영 콘솔 파이프라인 통합 시험 — 가짜 Dagster GraphQL로 브리지·실패 서명·REST·동작 멱등을 본다.

가짜는 PinVi 레지스트리(`ops_dagster.prepare`)를 거친 변수만 받는다 — scope 주입이 실제 경로와 같다.
`ops_console` 스키마는 시험 사이에 비우지 않으므로 run id·job 이름·멱등 키는 매번 새로 만든다.
"""

# ruff: noqa: S608 — 시험 SQL의 식별자는 모듈 상수(SCHEMA)뿐이다.
from __future__ import annotations

import asyncio
import base64
import json
import time
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any

import pytest
import pytest_asyncio
from fastapi import FastAPI
from kortravelcommon.ops.context import actor_var
from kortravelcommon.ops.dagster_bridge import DagsterUnavailable
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.logging import get_logger
from app.core.ops_console import SCHEMA, ops_telemetry_lifespan, request_sink
from app.core.redaction import REDACTED
from app.models.audit import AdminAuditLog
from app.models.user import User
from app.services import ops_console_bridge, ops_dagster

pytestmark = pytest.mark.asyncio

LOCATION = settings.pinvi_dagster_location_name
WRAPPED_ERROR = {
    "className": "DagsterExecutionStepExecutionError",
    "message": "Error occurred while executing op",
    "stack": [],
    "cause": {
        "className": "httpx.ReadTimeout",
        "message": "timed out",
        "stack": ['File "/app/pinvi/etl/assets/outbox.py", line 12, in watch\n'],
        "cause": None,
    },
}


def _cursor(storage_id: int) -> str:
    return base64.b64encode(
        json.dumps({"type": "STORAGE_ID", "value": storage_id}).encode()
    ).decode()


def _parse(cursor: str | None) -> int:
    return -1 if not cursor else int(json.loads(base64.b64decode(cursor))["value"])


class FakeDagster:
    """레지스트리 operation 응답 모양만 흉내 낸다(run id 역순·STORAGE_ID cursor)."""

    def __init__(self) -> None:
        self.runs: dict[str, dict[str, Any]] = {}
        self.events: dict[str, list[tuple[int, dict[str, Any]]]] = {}
        self.next_id = 1
        self.calls: list[tuple[str, dict[str, Any]]] = []
        self.fail_next: set[str] = set()
        self.schedule_status = "RUNNING"

    def add_run(
        self,
        job: str,
        status: str,
        *,
        location: str = LOCATION,
        tags: dict[str, str] | None = None,
        can_terminate: bool = True,
    ) -> str:
        run_id = str(uuid.uuid4())
        now = time.time()
        all_tags = {"dagster/code_location": location, **(tags or {})}
        self.runs[run_id] = {
            "runId": run_id,
            "jobName": job,
            "status": status,
            "canTerminate": can_terminate,
            "creationTime": now - 5,
            "startTime": now - 4,
            "endTime": now if status in ("SUCCESS", "FAILURE", "CANCELED") else None,
            "updateTime": now,
            "parentRunId": None,
            "rootRunId": None,
            "mode": "default",
            "solidSelection": None,
            "stepKeysToExecute": None,
            "assetSelectionCount": 0,
            "assetCheckSelectionCount": 0,
            "tags": [{"key": k, "value": v} for k, v in all_tags.items()],
            "repositoryOrigin": {
                "repositoryLocationName": location,
                "repositoryName": "__repository__",
            },
            "stepStats": [
                {
                    "stepKey": "watch",
                    "status": "FAILURE" if status == "FAILURE" else "SUCCESS",
                    "startTime": now - 3,
                    "endTime": now - 1,
                    "attempts": [{"startTime": now - 3, "endTime": now - 1}],
                }
            ],
            "_created": len(self.runs),
        }
        self.events[run_id] = []
        self.add_event(run_id, "STEP_START", "watch")
        if status == "FAILURE":
            self.add_event(run_id, "STEP_FAILURE", "watch", error=WRAPPED_ERROR)
        elif status == "SUCCESS":
            self.add_event(run_id, "STEP_SUCCESS", "watch")
        return run_id

    def set_status(self, run_id: str, status: str) -> None:
        now = time.time() + 0.01
        self.runs[run_id].update(status=status, updateTime=now, endTime=now)
        if status == "SUCCESS":
            self.add_event(run_id, "STEP_SUCCESS", "watch")

    def add_event(
        self,
        run_id: str,
        event_type: str,
        step_key: str | None,
        error: dict[str, Any] | None = None,
    ) -> None:
        event: dict[str, Any] = {
            "__typename": "ExecutionStepFailureEvent" if error else "LogMessageEvent",
            "runId": run_id,
            "message": f"{event_type} {step_key}",
            "timestamp": str(int(time.time() * 1000)),
            "level": "ERROR" if error else "INFO",
            "stepKey": step_key,
            "eventType": event_type,
        }
        if error:
            event["error"] = error
        self.events[run_id].append((self.next_id, event))
        self.next_id += 1

    def _public(self, run: dict[str, Any]) -> dict[str, Any]:
        return {k: v for k, v in run.items() if not k.startswith("_")}

    def _tag(self, run: dict[str, Any], key: str) -> str | None:
        return next((t["value"] for t in run["tags"] if t["key"] == key), None)

    async def execute(self, operation: str, variables: dict[str, Any]) -> dict[str, Any]:
        _, scoped = ops_dagster.prepare(operation, variables)  # 실제 경로와 같은 scope 주입
        self.calls.append((operation, scoped))
        if operation in self.fail_next:
            self.fail_next.discard(operation)
            if operation == "KtOpsTerminateRun":  # 상위는 처리했지만 응답을 잃은 경우
                self.runs[scoped["runId"]]["status"] = "CANCELING"
            raise DagsterUnavailable("READ_TIMEOUT")
        return getattr(self, "_" + operation)(scoped)

    def _KtOpsRunsUpdatedSince(self, v: dict[str, Any]) -> dict[str, Any]:
        return self._KtOpsRuns(v)

    def _KtOpsRuns(self, v: dict[str, Any]) -> dict[str, Any]:
        flt = v.get("filter") or {}
        ordered = sorted(self.runs.values(), key=lambda r: -r["_created"])
        if v.get("cursor"):
            ordered = [r for r in ordered if r["_created"] < self.runs[v["cursor"]]["_created"]]
        out = []
        for run in ordered:
            if "updatedAfter" in flt and run["updateTime"] <= flt["updatedAfter"]:
                continue
            if any(self._tag(run, t["key"]) != t["value"] for t in flt.get("tags") or []):
                continue
            if flt.get("statuses") and run["status"] not in flt["statuses"]:
                continue
            if flt.get("pipelineName") and run["jobName"] != flt["pipelineName"]:
                continue
            if flt.get("runIds") is not None and run["runId"] not in flt["runIds"]:
                continue
            out.append(self._public(run))
        return {"runsOrError": {"__typename": "Runs", "results": out[: v["limit"]]}}

    def _KtOpsBridgeRunScope(self, v: dict[str, Any]) -> dict[str, Any]:
        return {"pipelineRunOrError": self._KtOpsRunDetail(v)["runOrError"]}

    def _KtOpsRunDetail(self, v: dict[str, Any]) -> dict[str, Any]:
        run = self.runs.get(v["runId"])
        if run is None:
            return {"runOrError": {"__typename": "RunNotFoundError", "message": "x"}}
        return {"runOrError": {"__typename": "Run", **self._public(run)}}

    def _logs(self, v: dict[str, Any], field: str) -> dict[str, Any]:
        run_id = v["runId"]
        if run_id not in self.events:
            return {field: {"__typename": "RunNotFoundError", "message": "x"}}
        after = _parse(v.get("afterCursor"))
        rows = [(i, e) for i, e in self.events[run_id] if i > after]
        page = rows[: v.get("limit") or 1000]
        last = page[-1][0] if page else after
        return {
            field: {
                "__typename": "EventConnection",
                "events": [e for _, e in page],
                "cursor": _cursor(last) if last >= 0 else None,
                "hasMore": len(rows) > len(page),
            }
        }

    def _KtOpsRunEvents(self, v: dict[str, Any]) -> dict[str, Any]:
        return self._logs(v, "logsForRun")

    def _KtOpsRunLogs(self, v: dict[str, Any]) -> dict[str, Any]:
        return self._logs(v, "logsForRun")

    def _KtOpsTerminateRun(self, v: dict[str, Any]) -> dict[str, Any]:
        run = self.runs[v["runId"]]
        run["status"] = "CANCELING" if v["policy"] == "SAFE_TERMINATE" else "CANCELED"
        return {
            "terminateRun": {
                "__typename": "TerminateRunSuccess",
                "run": {"runId": run["runId"], "status": run["status"]},
            }
        }

    def _KtOpsReexecuteRun(self, v: dict[str, Any]) -> dict[str, Any]:
        params = v["params"]
        parent = self.runs[params["parentRunId"]]
        tags = {t["key"]: t["value"] for t in params["extraTags"]}
        new_id = self.add_run(parent["jobName"], "QUEUED", tags=tags)
        self.runs[new_id]["parentRunId"] = parent["runId"]
        return {
            "launchRunReexecution": {
                "__typename": "LaunchRunSuccess",
                "run": {"runId": new_id, "status": "QUEUED"},
            }
        }

    def _KtOpsLocation(self, v: dict[str, Any]) -> dict[str, Any]:
        assert v["repositorySelector"]["repositoryLocationName"] == LOCATION
        now = time.time()
        mine = {
            r["jobName"]
            for r in self.runs.values()
            if r["repositoryOrigin"]["repositoryLocationName"] == LOCATION
        }
        jobs = sorted(mine | {"pinvi_outbox_watch_job"})
        return {
            "version": "1.13.35",
            "workspaceLocationEntryOrError": {
                "__typename": "WorkspaceLocationEntry",
                "name": LOCATION,
                "loadStatus": "LOADED",
                "updatedTimestamp": now,
                "locationOrLoadError": {"__typename": "RepositoryLocation"},
            },
            "repositoryOrError": {
                "__typename": "Repository",
                "name": "__repository__",
                "location": {"name": LOCATION},
                "jobs": [
                    {
                        "name": j,
                        "isJob": True,
                        "description": None,
                        "tags": [{"key": "dagster/max_runtime", "value": "3600"}],
                    }
                    for j in jobs
                ]
                + [{"name": "__ASSET_JOB", "isJob": True, "description": None, "tags": []}],
                "schedules": [
                    {
                        "name": "pinvi_outbox_watch_schedule",
                        "pipelineName": "pinvi_outbox_watch_job",
                        "cronSchedule": "*/15 * * * *",
                        "executionTimezone": "Asia/Seoul",
                        "defaultStatus": "RUNNING",
                        "scheduleState": {
                            "id": "state-1",
                            "status": self.schedule_status,
                            "ticks": [
                                {
                                    "status": "SUCCESS",
                                    "timestamp": now - 60,
                                    "runIds": [],
                                    "error": None,
                                }
                            ],
                        },
                        "futureTicks": {"results": [{"timestamp": now + 600}]},
                    }
                ],
                "sensors": [],
                "assetNodes": [
                    {
                        "assetKey": {"path": ["outbox", "email"]},
                        "jobNames": ["pinvi_outbox_watch_job"],
                    }
                ],
            },
        }

    def _KtOpsStopSchedule(self, v: dict[str, Any]) -> dict[str, Any]:
        assert v["id"] == "state-1"
        self.schedule_status = "STOPPED"
        return {
            "stopRunningSchedule": {
                "__typename": "ScheduleStateResult",
                "scheduleState": {"id": "state-1", "status": "STOPPED"},
            }
        }

    def _KtOpsStartSchedule(self, v: dict[str, Any]) -> dict[str, Any]:
        self.schedule_status = "RUNNING"
        return {
            "startSchedule": {
                "__typename": "ScheduleStateResult",
                "scheduleState": {"id": "state-1", "status": "RUNNING"},
            }
        }


@pytest_asyncio.fixture
async def fake(session_factory: Any) -> AsyncIterator[FakeDagster]:
    dagster = FakeDagster()
    previous = ops_dagster.state.request_executor
    ops_dagster.state.request_executor = dagster
    try:
        yield dagster
    finally:
        ops_dagster.state.request_executor = previous


async def _user(session_factory: Any, roles: list[str]) -> str:
    async with session_factory() as db:
        user = User(
            email=f"opsp_{uuid.uuid4().hex[:8]}@pinvi.test",
            password_hash="x",
            nickname="운영",
            status="active",
            roles=roles,
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return str(user.user_id)


async def _poll(fake: FakeDagster) -> Any:
    import app.db.session as db_session

    leader = create_async_engine(settings.pinvi_database_url, poolclass=NullPool)
    bridge = ops_console_bridge.build_bridge(fake, engine=db_session.engine, leader=leader)
    try:
        return await bridge.poll_once()
    finally:
        await bridge.step_down()
        await leader.dispose()


async def _scalar(session_factory: Any, sql: str, **params: Any) -> Any:
    async with session_factory() as db:
        return (await db.execute(text(sql), params)).scalar()


async def _rows(session_factory: Any, sql: str, **params: Any) -> list[Any]:
    async with session_factory() as db:
        return list((await db.execute(text(sql), params)).mappings().all())


# 브리지 -------------------------------------------------------------------------------
async def test_bridge_skips_unfinished_run_after_repository_change(
    fake: FakeDagster, monkeypatch: pytest.MonkeyPatch
) -> None:
    run_id = fake.add_run("formerly_owned", "STARTED")
    assert run_id in (await _poll(fake)).run_ids
    # 갱신 목록에 더 이상 나오지 않는 미완료 실행은 단건으로 다시 확인한다.
    monkeypatch.setattr(
        fake,
        "_KtOpsRunsUpdatedSince",
        lambda _variables: {"runsOrError": {"__typename": "Runs", "results": []}},
    )
    fake.runs[run_id]["repositoryOrigin"]["repositoryName"] = "other"
    fake.calls.clear()
    assert run_id not in (await _poll(fake)).run_ids
    assert ("KtOpsBridgeRunScope", {"runId": run_id}) in fake.calls
    assert not any(
        name in {"KtOpsRunEvents", "KtOpsRunDetail", "KtOpsRunLogs"} and args["runId"] == run_id
        for name, args in fake.calls
    )


@pytest.mark.parametrize("operation", ["KtOpsRunDetail", "KtOpsRunEvents", "KtOpsRunLogs"])
async def test_bridge_defers_only_missing_or_foreign_terminal_runs(
    session_factory: Any, fake: FakeDagster, monkeypatch: pytest.MonkeyPatch, operation: str
) -> None:
    missing = fake.add_run("missing_job", "STARTED")
    await _poll(fake)
    fake.set_status(missing, "FAILURE")
    foreign = fake.add_run("foreign_job", "FAILURE")
    healthy = fake.add_run("healthy_job", "SUCCESS")
    fake.add_event(missing, "STEP_FAILURE", "watch", error=WRAPPED_ERROR)
    original = {
        "KtOpsRunDetail": fake._KtOpsRunDetail,
        "KtOpsRunEvents": fake._KtOpsRunEvents,
        "KtOpsRunLogs": fake._KtOpsRunLogs,
    }[operation]

    def invalid_owner(variables: dict[str, Any]) -> dict[str, Any]:
        if operation != "KtOpsRunDetail":
            result = original(variables)
            run_id = variables["runId"]
            if run_id in (missing, foreign):
                events = result["logsForRun"]["events"]
                last = dict(events[-1])
                if run_id == missing:
                    del last["runId"]
                else:
                    last["runId"] = healthy
                events[-1] = last
            return result
        if variables["runId"] == missing:
            return {"runOrError": {"__typename": "RunNotFoundError"}}
        result = original(variables)
        if variables["runId"] == foreign:
            node = result["runOrError"]
            node["repositoryOrigin"] = dict(node["repositoryOrigin"], repositoryName="other")
        return result

    async def snapshot(run_id: str) -> tuple[list[Any], int]:
        rows = await _rows(
            session_factory,
            f"SELECT status, log_cursor, finished FROM {SCHEMA}.ops_bridge_run WHERE run_id = :r",
            r=run_id,
        )
        events = await _scalar(
            session_factory,
            f"SELECT count(*) FROM {SCHEMA}.ops_event WHERE key = :r OR key LIKE :prefix",
            r=run_id,
            prefix=f"{run_id}:%",
        )
        return rows, events

    before = await snapshot(missing)
    assert before[0] and not before[0][0]["finished"]
    monkeypatch.setattr(fake, f"_{operation}", invalid_owner)
    fake.calls.clear()
    stats = await _poll(fake)
    assert stats.run_ids == [healthy] and stats.finished == 1
    assert await snapshot(missing) == before
    assert await snapshot(foreign) == ([], 0)
    assert fake.calls.count(("KtOpsRunDetail", {"runId": healthy})) == 1
    tail_ids = {args["runId"] for name, args in fake.calls if name == "KtOpsRunLogs"}
    assert tail_ids == ({missing, foreign} if operation == "KtOpsRunLogs" else set())
    summaries = await _rows(
        session_factory,
        f"SELECT run_id FROM {SCHEMA}.ops_run_summary WHERE run_id IN (:a, :b, :c)",
        a=missing,
        b=foreign,
        c=healthy,
    )
    assert [row["run_id"] for row in summaries] == [healthy]


async def test_bridge_poll_emits_run_and_step_events_and_run_summary(
    session_factory: Any, fake: FakeDagster
) -> None:
    job = f"job_{uuid.uuid4().hex[:8]}"
    run_id = fake.add_run(job, "STARTED", tags={"dagster/schedule_name": "every_15"})
    stats = await _poll(fake)
    assert stats is not None and run_id in stats.run_ids
    run_events = await _rows(
        session_factory,
        f"SELECT kind, data FROM {SCHEMA}.ops_event WHERE topic = 'dagster.run' AND key = :k",
        k=run_id,
    )
    assert [e["kind"] for e in run_events] == ["run.created"]
    steps = await _scalar(
        session_factory,
        f"SELECT count(*) FROM {SCHEMA}.ops_event WHERE topic = 'dagster.step' AND key = :k",
        k=f"{run_id}:watch",
    )
    assert steps >= 1
    fake.set_status(run_id, "SUCCESS")
    await _poll(fake)
    summary = await _rows(
        session_factory, f"SELECT * FROM {SCHEMA}.ops_run_summary WHERE run_id = :r", r=run_id
    )
    assert len(summary) == 1
    assert summary[0]["status"] == "SUCCESS"
    assert summary[0]["trigger_kind"] == "schedule"
    assert summary[0]["trigger_name"] == "every_15"
    assert summary[0]["job_key"] == f"{LOCATION}:{job}"
    assert summary[0]["duration_ms"] is not None


async def test_delivery_observes_concurrent_signature_update(
    session_factory: Any, fake: FakeDagster, monkeypatch: pytest.MonkeyPatch
) -> None:
    import app.db.session as db_session
    from app.services import ops_failures

    job = f"job_{uuid.uuid4().hex[:8]}"
    run = fake.add_run(job, "FAILURE", tags={"dagster/failure_reason": "STEP_FAILURE"})
    await _poll(fake)
    engine = db_session.engine
    async with engine.begin() as db:
        sig = await db.scalar(
            text(
                f"UPDATE {SCHEMA}.ops_alert_delivery SET status = 'pending' "
                "WHERE run_id = :run RETURNING signature"
            ),
            {"run": run},
        )
    assert sig is not None
    alert = ops_failures.PendingAlert(sig, run, job, "STEP_FAILURE", None, None)

    async def sent(_: ops_failures.PendingAlert) -> None:
        return None

    monkeypatch.setattr(ops_failures, "_send", sent)
    async with engine.begin() as writer:
        await writer.execute(
            text(
                f"UPDATE {SCHEMA}.ops_failure_signature SET count_total = count_total + 1 "
                "WHERE signature = :sig"
            ),
            {"sig": sig},
        )
        task = asyncio.create_task(ops_failures.deliver(engine, [alert]))
        # 전송 결과가 먼저 끝나거나 서명 행의 잠금을 기다릴 때까지 커밋을 보류한다.
        async with asyncio.timeout(5):
            while not task.done():
                if await writer.scalar(
                    text(
                        "SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted "
                        "AND pg_backend_pid() = ANY(pg_blocking_pids(pid)))"
                    )
                ):
                    break
                await asyncio.sleep(0.01)
    await task
    delivered = await _scalar(
        session_factory,
        f"SELECT data FROM {SCHEMA}.ops_event WHERE topic = 'failure.signature' "
        "AND key = :sig AND data->'delivery'->>'status' = 'sent'",
        sig=sig,
    )
    assert delivered["count_total"] == 2


async def test_failure_writes_signature_occurrence_delivery_and_event(
    session_factory: Any, fake: FakeDagster
) -> None:
    job = f"job_{uuid.uuid4().hex[:8]}"
    first = fake.add_run(job, "FAILURE", tags={"dagster/failure_reason": "STEP_FAILURE"})
    await _poll(fake)
    signature = await _scalar(
        session_factory,
        f"SELECT signature FROM {SCHEMA}.ops_run_summary WHERE run_id = :r",
        r=first,
    )
    assert signature is not None and signature.startswith("v1:")
    row = (
        await _rows(
            session_factory,
            f"SELECT * FROM {SCHEMA}.ops_failure_signature WHERE signature = :s",
            s=signature,
        )
    )[0]
    assert row["count_total"] == 1 and row["state"] == "open"
    assert row["job_keys"] == [f"{LOCATION}:{job}"]
    assert row["components"]["root_error_class"] == "httpx.ReadTimeout"
    assert row["components"]["app_frame"] == "pinvi.etl.assets.outbox:watch"
    deliveries = await _rows(
        session_factory,
        f"SELECT * FROM {SCHEMA}.ops_alert_delivery WHERE signature = :s",
        s=signature,
    )
    assert [(d["run_id"], d["status"]) for d in deliveries] == [(first, "disabled")]
    events = await _rows(
        session_factory,
        f"SELECT data FROM {SCHEMA}.ops_event WHERE topic = 'failure.signature' AND key = :s",
        s=signature,
    )
    assert events and events[-1]["data"]["delivery"] == {
        "channel": "telegram",
        "status": "disabled",
    }
    assert "sample_message" not in events[-1]["data"]  # 원장에 자유 텍스트 없음(§10)

    second = fake.add_run(job, "FAILURE", tags={"dagster/failure_reason": "STEP_FAILURE"})
    await _poll(fake)
    assert (
        await _scalar(
            session_factory,
            f"SELECT count_total FROM {SCHEMA}.ops_failure_signature WHERE signature = :s",
            s=signature,
        )
        == 2
    )
    assert (
        await _scalar(
            session_factory,
            f"SELECT count(*) FROM {SCHEMA}.ops_alert_delivery WHERE run_id = :r",
            r=second,
        )
        == 0
    )  # 1시간 안 재발은 묶는다

    fake.add_run(job, "SUCCESS")
    await _poll(fake)
    assert (
        await _scalar(
            session_factory,
            f"SELECT state FROM {SCHEMA}.ops_failure_signature WHERE signature = :s",
            s=signature,
        )
        == "resolved"
    )


async def test_other_location_runs_are_invisible(session_factory: Any, fake: FakeDagster) -> None:
    foreign = fake.add_run("map_job", "FAILURE", location="kor_travel_map")
    await _poll(fake)
    assert (
        await _scalar(
            session_factory,
            f"SELECT count(*) FROM {SCHEMA}.ops_run_summary WHERE run_id = :r",
            r=foreign,
        )
        == 0
    )


# REST ---------------------------------------------------------------------------------
async def test_capabilities_and_non_admin_hidden(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster
) -> None:
    admin = await _user(session_factory, ["user", "admin"])
    resp = await client.get("/admin/ops/capabilities", cookies=auth_cookies(admin))
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert {"overview", "dagster", "failures", "panels", "dependencies"} <= set(
        data["capabilities"]
    )
    assert "run.reexecute" in data["actions"] and "failure.mute" in data["actions"]
    user = await _user(session_factory, ["user"])
    for method, path in (
        ("get", "/admin/ops/overview"),
        ("get", "/admin/ops/dagster/catalog"),
        ("get", "/admin/ops/failures"),
        ("get", "/admin/ops/panels"),
        ("get", "/admin/ops/dependencies"),
        ("get", "/admin/ops/resources"),
        ("post", "/admin/ops/actions"),
    ):
        resp = await getattr(client, method)(path, cookies=auth_cookies(user))
        assert resp.status_code == 404, path


async def test_catalog_runs_detail_and_schedules(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster
) -> None:
    admin = await _user(session_factory, ["user", "admin"])
    cookies = auth_cookies(admin)
    job = f"job_{uuid.uuid4().hex[:8]}"
    failed = fake.add_run(job, "FAILURE", tags={"dagster/failure_reason": "STEP_FAILURE"})
    fake.add_run("map_job", "FAILURE", location="kor_travel_map")
    await _poll(fake)

    catalog = (await client.get("/admin/ops/dagster/catalog", cookies=cookies)).json()
    assert catalog["meta"]["live_cursor"] is not None
    assert catalog["meta"]["sources"][0] == {**catalog["meta"]["sources"][0], "status": "ok"}
    [location] = catalog["data"]["locations"]
    jobs = {j["name"]: j for j in location["jobs"]}
    assert "__ASSET_JOB" not in jobs and "map_job" not in jobs
    assert jobs[job]["stats_7d"]["runs"] == 1 and jobs[job]["open_signatures"] == 1
    assert jobs["pinvi_outbox_watch_job"]["schedule_names"] == ["pinvi_outbox_watch_schedule"]
    # 정적 등록부(`ops_registry`) 대조(parity G9): 등록부 밖 live job, 등록부에 있는데 적재되지 않은 정의.
    assert jobs["pinvi_outbox_watch_job"]["registered"] is True
    assert jobs[job]["registered"] is False
    assert location["dagster_version"] == "1.13.35"
    missing = {(m["kind"], m["name"]) for m in location["missing"]}
    assert ("job", "kasi_special_days_job") in missing
    assert ("job", "pinvi_outbox_watch_job") not in missing
    assert ("schedule", "pinvi_pii_retention_schedule") in missing
    assert ("schedule", "pinvi_outbox_watch_schedule") not in missing
    assert ("sensor", "pinvi_run_failure_sensor") in missing
    assert ("asset", "pinvi_email_outbox") in missing

    runs = (
        await client.get(f"/admin/ops/dagster/runs?job_key={LOCATION}:{job}", cookies=cookies)
    ).json()
    assert [r["run_id"] for r in runs["data"]["items"]] == [failed]
    assert runs["data"]["items"][0]["signature"].startswith("v1:")
    by_signature = (
        await client.get(
            f"/admin/ops/dagster/runs?signature={runs['data']['items'][0]['signature']}",
            cookies=cookies,
        )
    ).json()
    assert [r["run_id"] for r in by_signature["data"]["items"]] == [failed]

    detail = (await client.get(f"/admin/ops/dagster/runs/{failed}", cookies=cookies)).json()
    assert detail["data"]["failure"]["reason"] == "STEP_FAILURE"
    chain = detail["data"]["failure"]["chain"]
    assert [c["level"] for c in chain] == ["run", "step", "exception"]
    assert chain[2]["class"] == "httpx.ReadTimeout"
    actions_by_name = {a["action"]: a for a in detail["data"]["allowed_actions"]}
    assert actions_by_name["run.reexecute"]["disabled_reason"] is None
    assert actions_by_name["run.cancel"]["disabled_reason"] == "NOT_RUNNING"
    assert actions_by_name["run.force_terminate"]["disabled_reason"] == "NOT_RUNNING"
    assert all(
        "dry_run" not in a or a["dry_run"] is False for a in detail["data"]["allowed_actions"]
    )

    foreign = next(r for r, v in fake.runs.items() if v["jobName"] == "map_job")
    resp = await client.get(f"/admin/ops/dagster/runs/{foreign}", cookies=cookies)
    assert resp.status_code == 404 and resp.json()["code"] == "RUN_NOT_FOUND"

    events = (
        await client.get(
            f"/admin/ops/dagster/runs/{failed}/events?errors_only=true", cookies=cookies
        )
    ).json()
    assert [e["event"] for e in events["data"]["items"]] == ["STEP_FAILURE"]

    stall = (await client.get(f"/admin/ops/dagster/runs/{failed}/stall", cookies=cookies)).json()
    assert stall["data"]["suspected"] is False and stall["data"]["estimate"] is None

    schedules = (await client.get("/admin/ops/dagster/schedules", cookies=cookies)).json()
    [item] = schedules["data"]["items"]
    assert item["code_location"] == LOCATION and item["repository"] == "__repository__"
    assert item["status"] == "RUNNING" and item["flags"] == {"override": False, "overdue": False}

    job_detail = (
        await client.get(f"/admin/ops/dagster/jobs/{LOCATION}:{job}", cookies=cookies)
    ).json()
    assert job_detail["data"]["policy"]["max_runtime_ms"] == 3_600_000
    assert job_detail["data"]["failure_causes"][0]["count"] == 1
    assert job_detail["data"]["failure_total"] == 1
    assert job_detail["data"]["resource_usage_provided"] is False
    missing = await client.get(f"/admin/ops/dagster/jobs/other:{job}", cookies=cookies)
    assert missing.status_code == 404

    overview = (await client.get("/admin/ops/overview", cookies=cookies)).json()
    assert overview["data"]["open_signatures"]["count"] >= 1
    assert overview["data"]["running_runs"]["count"] == 0
    assert overview["data"]["host_pressure"] is None
    assert "host_pressure" not in overview["data"]["provided"]
    assert "open_signatures" in overview["data"]["provided"]


async def test_dagster_unavailable_is_a_source_status_not_fake_zero(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster
) -> None:
    admin = await _user(session_factory, ["user", "admin"])
    ops_dagster.state.request_executor = None
    catalog = (await client.get("/admin/ops/dagster/catalog", cookies=auth_cookies(admin))).json()
    assert catalog["data"]["locations"] == []
    assert catalog["meta"]["sources"][0]["status"] == "unavailable"
    overview = (await client.get("/admin/ops/overview", cookies=auth_cookies(admin))).json()
    assert overview["data"]["running_runs"] is None
    resp = await client.get(f"/admin/ops/dagster/runs/{uuid.uuid4()}", cookies=auth_cookies(admin))
    assert resp.status_code == 503 and resp.json()["code"] == "DAGSTER_UNAVAILABLE"


# 동작 ---------------------------------------------------------------------------------
def _key() -> str:
    return str(uuid.uuid4())


async def _act(client: Any, cookies: Any, body: dict[str, Any], key: str) -> Any:
    return await client.post(
        "/admin/ops/actions", json=body, cookies=cookies, headers={"Idempotency-Key": key}
    )


async def _signature(session_factory: Any, fake: FakeDagster) -> str:
    job = f"job_{uuid.uuid4().hex[:8]}"
    run = fake.add_run(job, "FAILURE", tags={"dagster/failure_reason": "STEP_FAILURE"})
    await _poll(fake)
    return str(
        await _scalar(
            session_factory,
            f"SELECT signature FROM {SCHEMA}.ops_run_summary WHERE run_id = :r",
            r=run,
        )
    )


async def test_failure_actions_idempotency_replay_mismatch_and_tiers(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster
) -> None:
    admin = await _user(session_factory, ["user", "admin"])
    cookies = auth_cookies(admin)
    signature = await _signature(session_factory, fake)
    ack = {
        "action": "failure.ack",
        "target": {"kind": "signature", "id": signature},
        "params": {"memo": "한도 https://api.example.test/x?serviceKey=abc123"},
    }
    key = _key()
    first = await _act(client, cookies, ack, key)
    assert first.status_code == 200, first.text
    assert first.json()["data"]["result"] == "accepted"
    replay = await _act(client, cookies, ack, key)
    assert replay.status_code == 200 and replay.headers["Idempotency-Replayed"] == "true"
    assert replay.json()["data"] == first.json()["data"]
    mismatch = await _act(client, cookies, {**ack, "params": {"memo": "다른 본문"}}, key)
    assert mismatch.status_code == 409 and mismatch.json()["code"] == "IDEMPOTENCY_KEY_MISMATCH"
    again = await _act(client, cookies, ack, _key())
    assert again.status_code == 200 and again.json()["data"]["result"] == "unchanged"
    memo = await _scalar(
        session_factory,
        f"SELECT ack_memo FROM {SCHEMA}.ops_failure_signature WHERE signature = :s",
        s=signature,
    )
    assert "abc123" not in memo  # 저장 전 가림

    mute_key = _key()
    mute = {
        "action": "failure.mute",
        "target": {"kind": "signature", "id": signature},
        "params": {"hours": 2},
    }
    rejected = await _act(client, cookies, mute, mute_key)
    assert rejected.status_code == 422 and rejected.json()["code"] == "REASON_REQUIRED"
    assert rejected.json()["result"] == "rejected"
    # rejected는 저장하지 않는다 — 같은 키로 고쳐 다시 보낼 수 있다
    fixed = await _act(client, cookies, {**mute, "reason": "공공 API 점검 시간"}, mute_key)
    assert fixed.status_code == 200 and fixed.json()["data"]["result"] == "accepted"
    too_long = await _act(
        client, cookies, {**mute, "reason": "공공 API 점검 시간", "params": {"hours": 200}}, _key()
    )
    assert too_long.status_code == 422 and too_long.json()["code"] == "PARAMS_INVALID"
    listed = (await client.get("/admin/ops/failures?state=muted", cookies=cookies)).json()
    assert signature in [i["signature"] for i in listed["data"]["items"]]
    item = next(i for i in listed["data"]["items"] if i["signature"] == signature)
    assert item["ack"]["by"] == admin and item["delivery"]["status"] == "disabled"
    detail = (await client.get(f"/admin/ops/failures/{signature}", cookies=cookies)).json()
    assert detail["data"]["signature"] == signature and detail["data"]["state"] == "muted"

    bad_key = await _act(client, cookies, ack, "not-a-uuid")
    assert bad_key.status_code == 422 and bad_key.json()["code"] == "IDEMPOTENCY_KEY_INVALID"
    missing = await _act(
        client,
        cookies,
        {"action": "failure.ack", "target": {"kind": "signature", "id": "v1:none"}},
        _key(),
    )
    assert missing.status_code == 404 and missing.json()["code"] == "SIGNATURE_NOT_FOUND"


async def test_run_actions_against_fake_dagster(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster
) -> None:
    admin = await _user(session_factory, ["user", "admin"])
    operator = await _user(session_factory, ["user", "operator"])
    cookies = auth_cookies(admin)
    job = f"job_{uuid.uuid4().hex[:8]}"
    running = fake.add_run(job, "STARTED")
    cancel = {
        "action": "run.cancel",
        "target": {"kind": "run", "id": running},
        "reason": "상위 API 장애로 중단",
    }
    resp = await _act(client, cookies, cancel, _key())
    assert resp.status_code == 202, resp.text
    assert resp.json()["data"]["result"] == "accepted"
    assert ("KtOpsTerminateRun", {"runId": running, "policy": "SAFE_TERMINATE"}) in fake.calls

    force = {
        "action": "run.force_terminate",
        "target": {"kind": "run", "id": running},
        "reason": "CANCELING에 멈춤",
        "confirm_text": running[:8],
    }
    assert (await _act(client, auth_cookies(operator), force, _key())).status_code == 403
    wrong = await _act(client, cookies, {**force, "confirm_text": "xxxxxxxx"}, _key())
    assert wrong.status_code == 422 and wrong.json()["code"] == "CONFIRM_TEXT_MISMATCH"
    done = await _act(client, cookies, force, _key())
    assert done.status_code == 200 and done.json()["data"]["result"] == "accepted"
    blocked = await _act(client, cookies, force, _key())  # 이미 CANCELED
    assert blocked.status_code == 200 and blocked.json()["data"]["result"] == "unchanged"

    succeeded = fake.add_run(job, "SUCCESS")
    not_canceling = await _act(
        client,
        cookies,
        {**force, "target": {"kind": "run", "id": succeeded}, "confirm_text": succeeded[:8]},
        _key(),
    )
    assert not_canceling.status_code == 409
    body = not_canceling.json()
    assert body["code"] == "NOT_RUNNING" and body["result"] == "blocked" and body["action_id"]

    failed = fake.add_run(job, "FAILURE")
    reexec = {"action": "run.reexecute", "target": {"kind": "run", "id": failed}}
    launched = await _act(client, cookies, reexec, _key())
    assert launched.status_code == 202, launched.text
    new_run = launched.json()["data"]["effect"]["run_id"]
    new_tags = {t["key"]: t["value"] for t in fake.runs[new_run]["tags"]}
    assert new_tags["kortravel/operator-source-run"] == failed
    assert new_tags["kortravel/actor"] == admin and new_tags["kortravel/action_id"]
    second = await _act(client, cookies, reexec, _key())  # 다른 action_id, 같은 원본
    assert second.status_code == 200 and second.json()["data"]["result"] == "unchanged"
    assert second.json()["data"]["effect"]["run_id"] == new_run

    foreign = fake.add_run("map_job", "FAILURE", location="kor_travel_map")
    hidden = await _act(
        client, cookies, {**reexec, "target": {"kind": "run", "id": foreign}}, _key()
    )
    assert hidden.status_code == 404 and hidden.json()["code"] == "RUN_NOT_FOUND"

    stop_key = _key()
    stop = {
        "action": "schedule.stop",
        "target": {"kind": "schedule", "id": "pinvi_outbox_watch_schedule"},
    }
    stopped = await _act(client, cookies, stop, stop_key)
    assert stopped.status_code == 200 and stopped.json()["data"]["result"] == "accepted"
    assert fake.schedule_status == "STOPPED"
    status = await client.get(f"/admin/ops/actions/{stop_key}", cookies=cookies)
    assert status.status_code == 200 and status.json()["data"]["result"] == "accepted"
    other = await client.get(f"/admin/ops/actions/{stop_key}", cookies=auth_cookies(operator))
    assert other.status_code == 404  # 다른 actor의 키는 보이지 않는다


async def test_unknown_result_and_recover(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster
) -> None:
    admin = await _user(session_factory, ["user", "admin"])
    cookies = auth_cookies(admin)
    running = fake.add_run(f"job_{uuid.uuid4().hex[:8]}", "STARTED")
    fake.fail_next.add("KtOpsTerminateRun")
    key = _key()
    cancel = {
        "action": "run.cancel",
        "target": {"kind": "run", "id": running},
        "reason": "응답 유실 재현",
    }
    lost = await _act(client, cookies, cancel, key)
    assert lost.status_code == 202 and lost.json()["data"]["result"] == "unknown"
    # "결과 확인": 대상을 다시 조회해 효과(CANCELING)가 확인되면 다시 보내지 않고 확정한다(resolve_unknown).
    status = (await client.get(f"/admin/ops/actions/{key}", cookies=cookies)).json()
    assert status["data"]["result"] == "accepted"
    assert (
        await _scalar(
            session_factory,
            f"SELECT resolved_by FROM {SCHEMA}.ops_action WHERE action_id = CAST(:k AS uuid)",
            k=key,
        )
        == "requery"
    )
    terminate_calls = [c for c in fake.calls if c[0] == "KtOpsTerminateRun"]
    assert len(terminate_calls) == 1  # 다시 실행하지 않았다
    again = await client.post(
        f"/admin/ops/actions/{key}/recover", cookies=cookies, json={"reason": "상태 확인 후 확정"}
    )
    assert again.status_code == 409 and again.json()["code"] == "ACTION_NOT_UNKNOWN"

    # recover도 먼저 재조회로 확정한다(역할·tier는 그 전에 다시 확인).
    other = fake.add_run(f"job_{uuid.uuid4().hex[:8]}", "STARTED")
    fake.fail_next.add("KtOpsTerminateRun")
    key2 = _key()
    lost2 = await _act(client, cookies, {**cancel, "target": {"kind": "run", "id": other}}, key2)
    assert lost2.status_code == 202 and lost2.json()["data"]["result"] == "unknown"
    no_reason = await client.post(f"/admin/ops/actions/{key2}/recover", cookies=cookies, json={})
    assert no_reason.status_code == 422 and no_reason.json()["code"] == "REASON_REQUIRED"
    recovered = await client.post(
        f"/admin/ops/actions/{key2}/recover", cookies=cookies, json={"reason": "상태 확인 후 확정"}
    )
    assert recovered.status_code == 202, recovered.text
    assert recovered.json()["data"]["result"] == "accepted"


async def test_reexecute_unknown_uses_source_run_not_another_actors_action_key(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster
) -> None:
    admin = await _user(session_factory, ["user", "admin"])
    cookies = auth_cookies(admin)
    failed = fake.add_run("target_job", "FAILURE")
    unrelated = fake.add_run("other_job", "FAILURE")
    key = _key()
    fake.add_run(
        "other_job",
        "STARTED",
        tags={
            ops_dagster.SOURCE_RUN_TAG: unrelated,
            "kortravel/action_id": key,
            "kortravel/actor": str(uuid.uuid4()),
        },
    )
    fake.fail_next.add("KtOpsReexecuteRun")
    response = await _act(
        client, cookies, {"action": "run.reexecute", "target": {"kind": "run", "id": failed}}, key
    )
    assert response.status_code == 202, response.text
    assert response.json()["data"]["result"] == "unknown"
    status = await client.get(f"/admin/ops/actions/{key}", cookies=cookies)
    assert status.json()["data"]["result"] == "unknown"


async def test_cancelled_action_preserves_lease_for_reconciliation(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster, monkeypatch: Any
) -> None:
    admin = await _user(session_factory, ["user", "admin"])
    cookies = auth_cookies(admin)
    active = fake.add_run("target_job", "STARTED")
    key = _key()

    def interrupted(params: dict[str, Any]) -> dict[str, Any]:
        fake.runs[params["runId"]]["status"] = "CANCELING"
        raise asyncio.CancelledError

    monkeypatch.setattr(fake, "_KtOpsTerminateRun", interrupted)
    with pytest.raises(RuntimeError, match="No response returned"):
        await _act(
            client,
            cookies,
            {
                "action": "run.cancel",
                "target": {"kind": "run", "id": active},
                "reason": "요청 종료 중 취소 시험",
            },
            key,
        )
    assert (
        await _scalar(
            session_factory,
            f"SELECT state FROM {SCHEMA}.ops_action WHERE action_id = CAST(:k AS uuid)",
            k=key,
        )
        == "in_progress"
    )


async def _insert_unknown_action(
    session_factory: Any,
    *,
    actor: str,
    run_id: str,
    created_offset_s: int = 0,
    request_id: str | None = None,
) -> str:
    """대상 상태로 확정할 수 없는 결과 미상 `run.cancel` 감사 행(운영자 확정 대상)."""
    from kortravelcommon.ops.actions import DEFAULT_ACTION_TIERS

    key = _key()
    async with session_factory() as db:
        await db.execute(
            text(
                f"INSERT INTO {SCHEMA}.ops_action (actor, action_id, action, target_kind, target_id, "
                "tier, request_fingerprint, state, result, http_status, reason, request_id, "
                "created_at, updated_at) "
                "VALUES (:actor, CAST(:key AS uuid), 'run.cancel', 'run', :run, :tier, 'fp', 'done', "
                "'unknown', 202, '응답 유실', :rid, now() - make_interval(secs => :off), "
                "now() - make_interval(secs => :off))"
            ),
            {
                "actor": actor,
                "key": key,
                "run": run_id,
                "tier": DEFAULT_ACTION_TIERS["run.cancel"],
                "off": created_offset_s,
                "rid": request_id,
            },
        )
        await db.commit()
    return key


async def test_action_history_and_operator_resolve(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster
) -> None:
    """대상별 감사 이력(`GET {ops}/actions`)과 결과 미상의 운영자 확정(`POST .../resolve`, common ActionHistory)."""
    admin = await _user(session_factory, ["user", "admin"])
    reviewer = await _user(session_factory, ["user", "admin"])
    operator = await _user(session_factory, ["user", "operator"])
    plain = await _user(session_factory, ["user"])
    run_id = str(uuid.uuid4())
    older = await _insert_unknown_action(
        session_factory, actor=admin, run_id=run_id, created_offset_s=60
    )
    newer = await _insert_unknown_action(session_factory, actor=admin, run_id=run_id)
    query = {"target_kind": "run", "target_id": run_id}

    # 운영자에게는 자기 기록만 보인다.
    own = await _insert_unknown_action(
        session_factory, actor=operator, run_id=run_id, created_offset_s=120
    )
    mine = await client.get("/admin/ops/actions", params=query, cookies=auth_cookies(operator))
    assert [item["action_id"] for item in mine.json()["data"]["items"]] == [own]

    first = await client.get(
        "/admin/ops/actions", params={**query, "page_size": 1}, cookies=auth_cookies(admin)
    )
    assert first.status_code == 200, first.text
    body = first.json()
    assert [item["action_id"] for item in body["data"]["items"]] == [newer]
    assert body["data"]["items"][0]["result"] == "unknown"
    cursor = body["meta"]["page"]["next_cursor"]
    assert cursor
    second = await client.get(
        "/admin/ops/actions",
        params={**query, "page_size": 2, "cursor": cursor},
        cookies=auth_cookies(admin),
    )
    assert [item["action_id"] for item in second.json()["data"]["items"]] == [older, own]
    assert second.json()["meta"]["page"].get("next_cursor") is None
    # cursor는 질의 지문에 묶인다(다른 대상에 붙이면 거절).
    moved = await client.get(
        "/admin/ops/actions",
        params={"target_kind": "run", "target_id": "other", "cursor": cursor},
        cookies=auth_cookies(operator),
    )
    assert moved.status_code == 422
    bad = await client.get(
        "/admin/ops/actions", params={"target_kind": "run"}, cookies=auth_cookies(operator)
    )
    assert bad.status_code == 422 and bad.json()["code"] == "INVALID_QUERY"
    hidden = await client.get("/admin/ops/actions", params=query, cookies=auth_cookies(plain))
    assert hidden.status_code == 404

    url = f"/admin/ops/actions/{newer}/resolve"
    short = await client.post(
        url,
        json={"resolution": "applied", "reason": "짧음", "actor": admin},
        cookies=auth_cookies(operator),
    )
    assert short.status_code == 422 and short.json()["code"] == "REASON_REQUIRED"
    denied = await client.post(
        url,
        json={"resolution": "applied", "reason": "대상 상태 확인함", "actor": admin},
        cookies=auth_cookies(plain),
    )
    assert denied.status_code == 404
    confirm = {"resolution": "applied", "reason": "Dagster에서 CANCELED 확인", "actor": admin}
    # 운영자는 자기에게 보이지 않는 다른 계정의 행을 확정하지 못한다.
    unseen = await client.post(url, json=confirm, cookies=auth_cookies(operator))
    assert unseen.status_code == 404 and unseen.json()["code"] == "ACTION_NOT_FOUND"
    # 다른 관리자가 원래 요청자(actor)의 행을 확정한다 — 다시 실행하지 않는다.
    resolved = await client.post(url, json=confirm, cookies=auth_cookies(reviewer))
    assert resolved.status_code == 200, resolved.text
    assert resolved.json()["data"]["result"] == "accepted"
    assert not [c for c in fake.calls if c[0] == "KtOpsTerminateRun"]
    row = (
        await _rows(
            session_factory,
            f"SELECT resolved_by, resolution_actor, resolution_reason FROM {SCHEMA}.ops_action "
            "WHERE action_id = CAST(:k AS uuid)",
            k=newer,
        )
    )[0]
    assert dict(row) == {
        "resolved_by": "operator",
        "resolution_actor": reviewer,
        "resolution_reason": "Dagster에서 CANCELED 확인",
    }
    again = await client.post(
        url,
        json={"resolution": "not_applied", "reason": "다시 확정 시도", "actor": admin},
        cookies=auth_cookies(reviewer),
    )
    assert again.status_code == 409 and again.json()["code"] == "ACTION_NOT_UNKNOWN"
    not_applied = await client.post(
        f"/admin/ops/actions/{older}/resolve",
        json={"resolution": "not_applied", "reason": "Dagster에서 실행 중 확인", "actor": admin},
        cookies=auth_cookies(admin),
    )
    assert not_applied.status_code == 200, not_applied.text
    assert not_applied.json()["data"]["result"] == "blocked"
    assert not_applied.json()["data"]["reason_code"] == "OPERATOR_CONFIRMED_NOT_APPLIED"
    listed = await client.get("/admin/ops/actions", params=query, cookies=auth_cookies(admin))
    items = {item["action_id"]: item for item in listed.json()["data"]["items"]}
    assert items[newer]["resolved_by"] == "operator"
    assert items[newer]["resolution_actor"] == reviewer
    assert items[older]["result"] == "blocked"


async def test_operator_sees_only_own_actions_everywhere(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster
) -> None:
    """로그의 audit, 요청 흐름, 개요의 최근 작업: 운영자는 자기 기록만, 관리자는 모두 본다."""
    admin = await _user(session_factory, ["user", "admin"])
    operator = await _user(session_factory, ["user", "operator"])
    request_id = str(uuid.uuid4())
    run_id = str(uuid.uuid4())
    keys = {
        actor: await _insert_unknown_action(
            session_factory, actor=actor, run_id=run_id, request_id=request_id
        )
        for actor in (admin, operator)
    }
    async with session_factory() as db:
        for actor in (admin, operator):
            db.add(
                AdminAuditLog(
                    request_id=uuid.UUID(request_id),
                    actor_user_id=uuid.UUID(actor),
                    action=f"update_{actor[:8]}",
                    resource_type="trip",
                    ip_hash="0" * 64,
                    prev_hash=uuid.uuid4().hex * 2,
                    content_hash=uuid.uuid4().hex * 2,
                )
            )
        await db.commit()

    async def seen(account: str) -> tuple[set[str], set[str], set[str], str]:
        cookies = auth_cookies(account)
        logs = await client.get(
            "/admin/ops/logs", params={"source": "audit", "request_id": request_id}, cookies=cookies
        )
        flow = await client.get(f"/admin/ops/timeline/{request_id}", cookies=cookies)
        overview = await client.get("/admin/ops/overview", cookies=cookies)
        for response in (logs, flow, overview):
            assert response.status_code == 200, response.text
        flow_items = flow.json()["data"]["items"]
        return (
            {item["detail"]["action_id"] for item in logs.json()["data"]["items"]},
            {item["ref"] for item in flow_items if not item["ref"].startswith("admin_audit:")},
            {item["actor"] for item in overview.json()["data"]["recent_actions"]},
            " ".join(item["summary"] for item in flow_items),
        )

    logs, flow, recent, summary = await seen(operator)
    assert logs == flow == {keys[operator]}
    assert recent == {operator}
    assert f"update_{operator[:8]}" in summary and f"update_{admin[:8]}" not in summary

    logs, flow, recent, summary = await seen(admin)
    assert logs == flow == set(keys.values())
    assert {admin, operator} <= recent
    assert f"update_{operator[:8]}" in summary and f"update_{admin[:8]}" in summary


async def test_accounts_in_logs_follow_the_action_record_rule(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster
) -> None:
    """요청 기록, 앱 로그, 들어온 요청, 실행 상세의 계정 표시. 줄은 모두에게 같고, 운영자에게는 자기 계정만 적힌다."""
    admin = await _user(session_factory, ["user", "admin"])
    operator = await _user(session_factory, ["user", "operator"])
    request_id = str(uuid.uuid4())
    # 두 계정이 실제로 요청하고 로그를 남긴다. 표에 직접 넣지 않는다.
    async with ops_telemetry_lifespan(FastAPI()):
        for account in (admin, operator):
            failed = await client.post(
                "/trips",
                json={"title": ""},
                headers={"X-Request-Id": request_id},
                cookies=auth_cookies(account),
            )
            assert failed.status_code == 422, failed.text
            token = actor_var.set(account)
            try:
                get_logger("app.fixture").warning(
                    "fixture.account", note=request_id, user_id=account
                )
            finally:
                actor_var.reset(token)
        await request_sink.flush()
    runs = {
        account: fake.add_run(
            "target_job",
            "SUCCESS",
            tags={"kortravel/actor": account, "kortravel/action_id": _key()},
        )
        for account in (admin, operator)
    }

    async def seen(account: str) -> tuple[list[Any], list[Any], list[Any], dict[str, set[str]]]:
        cookies = auth_cookies(account)

        async def actors(path: str, **params: str) -> list[Any]:
            response = await client.get(path, params=params, cookies=cookies)
            assert response.status_code == 200, response.text
            return [item["actor"] for item in response.json()["data"]["items"]]

        tags = {}
        for owner, run_id in runs.items():
            detail = await client.get(f"/admin/ops/dagster/runs/{run_id}", cookies=cookies)
            assert detail.status_code == 200, detail.text
            tags[owner] = {k for k in detail.json()["data"]["run"]["tags"] if "kortravel/a" in k}
        return (
            await actors("/admin/ops/logs", source="request", request_id=request_id),
            await actors("/admin/ops/logs", source="system", q="fixture.account"),
            await actors("/admin/ops/calls/inbound", request_id=request_id),
            tags,
        )

    both = {"kortravel/actor", "kortravel/action_id"}

    async def members(account: str) -> list[str]:
        response = await client.get(
            "/admin/ops/logs",
            params={"source": "system", "q": "fixture.account"},
            cookies=auth_cookies(account),
        )
        details = [item["detail"] for item in response.json()["data"]["items"]]
        assert all(detail["note"] == request_id for detail in details)
        return sorted(detail["user_id"] for detail in details)

    assert await members(admin) == sorted((admin, operator))
    assert await members(operator) == sorted((REDACTED, operator))

    *lists, tags = await seen(admin)
    assert all(sorted(actors) == sorted((admin, operator)) for actors in lists), lists
    assert tags == {admin: both, operator: both}

    *lists, tags = await seen(operator)
    assert all(sorted(actors, key=str) == sorted((None, operator), key=str) for actors in lists), (
        lists
    )
    assert tags == {admin: set(), operator: both}


async def test_action_past_its_lease_is_shown_as_unknown(
    client: Any, session_factory: Any, auth_cookies: Any, fake: FakeDagster
) -> None:
    """결과를 적지 못하고 시한이 지난 작업: 개요, 감사 로그, 요청 흐름이 작업 이력처럼 "결과 모름"으로 보인다."""
    admin = await _user(session_factory, ["user", "admin"])
    request_id = str(uuid.uuid4())
    keys = {}
    async with session_factory() as db:
        for name, lease in (("lost", -60), ("running", 600)):
            keys[name] = _key()
            await db.execute(
                text(
                    f"INSERT INTO {SCHEMA}.ops_action (actor, action_id, action, target_kind, "
                    "target_id, tier, request_fingerprint, state, request_id, lease_until, "
                    "attempt_token) VALUES (:actor, CAST(:key AS uuid), 'run.cancel', 'run', :run, "
                    "1, 'fp', 'in_progress', :rid, now() + make_interval(secs => :lease), "
                    "gen_random_uuid())"
                ),
                {
                    "actor": admin,
                    "key": keys[name],
                    "run": str(uuid.uuid4()),
                    "rid": request_id,
                    "lease": lease,
                },
            )
        await db.commit()
    cookies = auth_cookies(admin)

    async def data(path: str, **params: str) -> Any:
        response = await client.get(f"/admin/ops/{path}", params=params, cookies=cookies)
        assert response.status_code == 200, response.text
        return response.json()["data"]

    recent = {x["action_id"]: x["result"] for x in (await data("overview"))["recent_actions"]}
    assert recent[keys["lost"]] == "unknown"
    assert keys["running"] not in recent

    audit = {"source": "audit", "request_id": request_id}
    logs = {x["detail"]["action_id"]: x for x in (await data("logs", **audit))["items"]}
    assert logs[keys["lost"]]["level"] == "WARNING"
    assert logs[keys["lost"]]["message"].endswith("→ unknown")
    assert logs[keys["running"]]["level"] == "INFO"
    assert logs[keys["running"]]["message"].endswith("→ in_progress")
    warnings = (await data("logs", **audit, min_level="WARNING"))["items"]
    assert [x["detail"]["action_id"] for x in warnings] == [keys["lost"]]

    flow = {x["ref"]: x for x in (await data(f"timeline/{request_id}"))["items"]}
    assert flow[keys["lost"]]["level"] == "WARNING"
    assert flow[keys["running"]]["level"] == "INFO"
