"""PinVi Dagster 브리지 배선(common ops console §6.1, ADR-022 결정 7) — API lifespan task.

- 본체(leader 선출·epoch fencing·겹쳐 읽기·`dagster.run`/`dagster.step` 원장 이벤트·휘발 `dagster.run_log`)는 common
  `DagsterBridge`다. PinVi는 `code_locations=[pinvi_dagster_location_name]`, 레지스트리 executor(`ops_dagster`),
  pooler를 거치지 않는 **NullPool** leader 엔진(같은 DSN), live hub를 넘긴다.
- `on_run_finished`(같은 fenced transaction): run 요약·실패 서명·발생·경보 전달 행(`ops_failures.record_run_finished`).
  경보는 commit 뒤 보낸다(`deliver`). leader는 60초마다 실패·미전송 경보를 다시 보내고(sweeper),
  schedule·sensor 상태를 읽어 바뀐 것만 `dagster.schedule`·`dagster.sensor`로 낸다.
- **의존성 상태**: leader가 Dagster 조회 성공·실패가 바뀔 때만 `dependency.health`(`name=dagster`)를 낸다(fenced).
- Dagster가 불통이면 common 브리지가 backoff(1초 → 60초)한다. API 요청 경로는 영향이 없다.
- `pinvi_ops_bridge_enabled=false`이거나 `pinvi_dagster_base_url`이 비면 task를 띄우지 않는다(REST 조회는 동작한다).
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any

import httpx
from fastapi import FastAPI
from kortravelcommon.ops.dagster_bridge import BridgeRun, BridgeStats, DagsterBridge, Fenced
from kortravelcommon.ops.events import emit_events
from kortravelcommon.ops.models import to_kst_iso
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.ops_console import LEDGER, OPS_REDACTOR, SCHEMA, call_sink
from app.db import session as db_session
from app.db.session import SESSION_TIMEOUT_SERVER_SETTINGS
from app.services import ops_dagster, ops_failures
from app.services.ops_console_live import hub_proxy

_log = logging.getLogger("pinvi.ops_console.bridge")

INSTIGATOR_INTERVAL_SECONDS = 60.0
SWEEP_INTERVAL_SECONDS = 60.0
BRIDGE_SHUTDOWN_SECONDS = 5.0
TERMINAL_STATUSES = frozenset({"SUCCESS", "FAILURE", "CANCELED"})


class PinviDagsterBridge(DagsterBridge):
    """common 브리지 + PinVi 산출(run 요약·서명·경보·instigator·의존성 상태)."""

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(on_run_finished=None, **kwargs)
        self.on_run_finished = self._record_finished
        self._alerts: list[ops_failures.PendingAlert] = []
        self._dagster_health: str | None = None
        self._instigators: dict[tuple[str, str], tuple[str, str | None]] = {}
        self._next_instigator = 0.0
        self._next_sweep = 0.0
        self._terminal: dict[str, str] = {}
        self._observed: dict[str, tuple[dict[str, Any] | None, list[dict[str, Any]]]] = {}

    async def _fetch_runs(self, since: float) -> list[BridgeRun]:
        runs = await super()._fetch_runs(since)
        # 로그가 여러 poll에 걸친 종료 run은 updatedAfter 읽기에서 먼저 벗어날 수 있다.
        async with self.engine.connect() as db:
            rows = await db.execute(
                text(
                    f"SELECT run_id, status FROM {SCHEMA}.ops_bridge_run "  # noqa: S608
                    "WHERE NOT finished AND status IN ('SUCCESS', 'FAILURE', 'CANCELED')"
                )
            )
            self._terminal = {row.run_id: row.status for row in rows}
        for run in runs:
            if run.status in TERMINAL_STATUSES:
                self._terminal[run.run_id] = run.status
            else:
                self._terminal.pop(run.run_id, None)
        return runs

    async def _fetch_logs(
        self, run_id: str, cursor: str | None, failure_hint: dict[str, Any] | None = None
    ) -> tuple[list[dict[str, Any]], str | None, int, bool]:
        result = await super()._fetch_logs(run_id, cursor, failure_hint)
        status = self._terminal.get(run_id)
        if status is not None and not result[3]:
            # fenced transaction을 열기 전에 상세를 읽으므로 상위 시간 초과가 DB 잠금을 늘리지 않는다.
            detail = await ops_failures.fetch_run(self.graphql, run_id)
            failure_events = (
                await ops_failures.fetch_failure_events(self.graphql, run_id)
                if detail and status in ("FAILURE", "CANCELED")
                else []
            )
            self._observed[run_id] = (detail, failure_events)
        return result

    async def _record_finished(self, db: AsyncConnection, run: BridgeRun) -> None:
        detail, failure_events = self._observed[run.run_id]
        alert = await ops_failures.record_run_finished(db, run, detail, failure_events)
        if alert is not None:
            self._alerts.append(alert)

    async def poll_once(self) -> BridgeStats | None:
        self._alerts = []
        self._observed.clear()
        try:
            stats = await super().poll_once()
        except Exception as exc:
            self._alerts = []
            if self.epoch is not None and not isinstance(exc, Fenced):
                await self._health("unavailable", ops_dagster.unavailable_reason(exc))
            raise
        self._observed.clear()
        alerts, self._alerts = self._alerts, []
        if stats is None:
            return None
        await self._health("ok", None)
        if alerts:
            await ops_failures.deliver(self.engine, alerts)
        now = time.monotonic()
        if now >= self._next_sweep:
            self._next_sweep = now + SWEEP_INTERVAL_SECONDS
            retries = await ops_failures.due_retries(self.engine)
            if retries:
                await ops_failures.deliver(self.engine, retries)
        if now >= self._next_instigator:
            self._next_instigator = now + INSTIGATOR_INTERVAL_SECONDS
            await self._poll_instigators()
        return stats

    async def _fenced_emit(self, events: list[dict[str, Any]]) -> bool:
        if not events or self.epoch is None:
            return False
        async with self.engine.begin() as db:
            fenced = await db.execute(
                text(
                    f"UPDATE {SCHEMA}.ops_bridge_state SET updated_at = now() "  # noqa: S608
                    "WHERE id = 1 AND epoch = :epoch"
                ),
                {"epoch": self.epoch},
            )
            if fenced.rowcount != 1:
                return False
            await emit_events(db, SCHEMA, events, redactor=OPS_REDACTOR)
        return True

    async def _health(self, status: str, reason: str | None) -> None:
        if status == self._dagster_health:
            return
        data: dict[str, Any] = {
            "name": "dagster",
            "status": status,
            "checked_at": to_kst_iso(datetime.now(UTC)),
        }
        if reason:
            data["reason"] = reason
        event = {
            "topic": "dependency.health",
            "key": "dagster",
            "kind": "dependency.changed",
            "data": data,
        }
        try:
            if await self._fenced_emit([event]):
                self._dagster_health = status
        except Exception:  # 상태 이벤트 실패가 브리지 주기를 깨지 않는다
            _log.warning("ops_console.dependency_health_emit_failed", exc_info=True)

    async def _poll_instigators(self) -> None:
        """schedule·sensor 상태를 읽어 바뀐 것만 낸다(leader 메모리 기준 — 교대 직후 한 번은 모두 낸다)."""
        from app.services.ops_console_pipeline import schedule_items_from_location

        try:
            data = await self.graphql.execute("KtOpsLocation", {})
        except Exception as exc:
            _log.warning(
                "ops_console.instigator_poll_failed %s", ops_dagster.unavailable_reason(exc)
            )
            return
        items = schedule_items_from_location(data, roles=frozenset())
        events = []
        seen: dict[tuple[str, str], tuple[str, str | None]] = {}
        for item in items:
            key = (item.kind, item.name)
            fingerprint = (
                item.status,
                item.last_tick.at.isoformat() if item.last_tick and item.last_tick.at else None,
            )
            seen[key] = fingerprint
            if self._instigators.get(key) == fingerprint:
                continue
            payload = item.model_dump(
                mode="json",
                exclude={
                    "allowed_actions",
                    "cron",
                    "timezone",
                    "kind",
                    "job_key",
                    "code_location",
                    "repository",
                    "default_status",
                },
            )
            events.append(
                {
                    "topic": f"dagster.{item.kind}",
                    "key": item.name,
                    "kind": f"{item.kind}.changed",
                    "data": payload,
                }
            )
        try:
            if not events or await self._fenced_emit(events):
                self._instigators = seen
        except Exception:
            _log.warning("ops_console.instigator_emit_failed", exc_info=True)


def leader_engine() -> AsyncEngine:
    """leader 선출 전용 연결 — NullPool(pool로 돌아간 연결은 세션 advisory 잠금을 풀지 않는다)."""
    return create_async_engine(
        settings.pinvi_database_url,
        poolclass=NullPool,
        hide_parameters=True,
        connect_args={
            "server_settings": {
                **SESSION_TIMEOUT_SERVER_SETTINGS,
                # leader 세션은 오래 열려 있다(잠금 보유). idle 끊김은 잠금 상실 = 교대이므로 끈다.
                "idle_in_transaction_session_timeout": "0",
                "tcp_keepalives_idle": "10",
                "tcp_keepalives_interval": "10",
                "tcp_keepalives_count": "3",
                "application_name": "pinvi-ops-bridge",
            }
        },
    )


def build_bridge(
    graphql: Any, *, engine: AsyncEngine | None = None, leader: AsyncEngine | None = None
) -> PinviDagsterBridge:
    return PinviDagsterBridge(
        engine=engine or db_session.engine,
        leader_engine=leader or leader_engine(),
        cfg=LEDGER,
        graphql=graphql,
        code_locations=[ops_dagster.location_name()],
        hub=hub_proxy.hub,
    )


@asynccontextmanager
async def ops_dagster_lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Dagster GraphQL client(프로세스 수명)·REST executor·브리지 task."""
    base_url = settings.pinvi_dagster_base_url.strip()
    if not base_url:
        yield
        return
    client = httpx.AsyncClient(timeout=httpx.Timeout(5.0, connect=2.0), follow_redirects=False)
    ops_dagster.state.client = client
    ops_dagster.state.request_executor = ops_dagster.PinviDagsterGraphQL(
        client, base_url, sink=call_sink
    )
    ops_dagster.state.bridge_executor = ops_dagster.PinviDagsterGraphQL(client, base_url)
    stop = asyncio.Event()
    task: asyncio.Task[None] | None = None
    leader: AsyncEngine | None = None
    bridge: PinviDagsterBridge | None = None
    if settings.pinvi_ops_bridge_enabled:
        leader = leader_engine()
        bridge = build_bridge(ops_dagster.state.bridge_executor, leader=leader)
        task = asyncio.create_task(bridge.run(stop), name="pinvi-ops-dagster-bridge")
    try:
        yield
    finally:
        stop.set()
        if task is not None:
            try:
                await asyncio.wait_for(asyncio.shield(task), timeout=BRIDGE_SHUTDOWN_SECONDS)
            except TimeoutError:
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
        if bridge is not None:
            await bridge.step_down()
        if leader is not None:
            with contextlib.suppress(Exception):
                await leader.dispose()
        ops_dagster.state.request_executor = None
        ops_dagster.state.bridge_executor = None
        ops_dagster.state.client = None
        with contextlib.suppress(Exception):
            await client.aclose()
