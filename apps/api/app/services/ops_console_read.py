"""공용 운영 콘솔 `{ops}` 읽기 — 로그·호출·요청 타임라인(common ops console §4.1·§4.8·§9.3).

- 목록은 서명 keyset cursor(common `CursorCodec`, §4.2 S3) — 정렬 `(시각 desc, id desc)`, 질의 지문에 필터를 묶는다.
- 로그 목록의 `meta.live_cursor`는 같은 REPEATABLE READ snapshot에서 읽는다(§5.6) — 그 값으로 `log.tail`을
  구독하면 스냅샷과 실시간 사이에 빈틈이 없다.
- 타임라인은 PinVi 표(요청·호출·로그·동작 + PinVi 고유 감사 원천)를 모으고, 같은 request_id로 Map에 간 호출이
  있을 때만 Map `{ops}/timeline/{id}?local_only=true`를 부른다(깊이 1, 앱당 2초·전체 4초). Map이 아직 그 계약을
  배포하지 않았거나 자격이 없으면 Map 원천만 `unavailable`로 내리고 나머지는 그대로 보인다.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import time
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from kortravelcommon.ops.action_store import ACTION_VISIBLE_SQL
from kortravelcommon.ops.cursor import CursorCodec, CursorTampered, query_fingerprint
from kortravelcommon.ops.events import read_live_position
from kortravelcommon.ops.log_query import log_keyset, merge_timeline
from kortravelcommon.ops.models import (
    LogLevel,
    OpsCallRecord,
    OpsInboundRequestRecord,
    OpsLogRecord,
    OpsOutboundTargetStats,
    OpsSourceStatus,
    OpsTimelineItem,
)
from kortravelcommon.ops.redaction import redact_text
from kortravelcommon.ops.request_id import is_valid_request_id
from sqlalchemy import and_, case, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncConnection

from app.core.config import settings
from app.core.ops_console import APP_NAME, SCHEMA
from app.core.redaction import REDACTED
from app.db import session as db_session
from app.models.audit import AdminAuditLog, LocationAccessLog
from app.models.email_queue import EmailQueue
from app.models.ops_console import ops_action, ops_call_log, ops_log, ops_request_log

LOG_LEVELS: tuple[LogLevel, ...] = ("DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL")
MAP_TARGET_PREFIX = "kor_travel_map"
MAP_APP = "map"
REMOTE_APP_BUDGET_SECONDS = 2.0
REMOTE_TOTAL_BUDGET_SECONDS = 4.0


class BadQuery(ValueError):
    """problem+json 422로 돌려줄 입력 오류. `code`는 UPPER_SNAKE."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def cursor_codec() -> CursorCodec:
    """목록 cursor 서명 키 — JWT 비밀에서 용도 분리 파생(새 비밀 없음, JWT 비밀 교체 시 cursor도 무효)."""
    key = hmac.new(
        settings.pinvi_jwt_secret_key.encode("utf-8"),
        b"pinvi-ops-console/cursor/v1",
        hashlib.sha256,
    ).digest()
    return CursorCodec({"k1": key}, "k1")


def _decode(cursor: str | None, *, kind: str, fingerprint: str) -> tuple[datetime, str] | None:
    if cursor is None:
        return None
    try:
        key = cursor_codec().decode(cursor, kind=kind, fingerprint=fingerprint)
        at_raw, ident = key
        return datetime.fromisoformat(str(at_raw)), str(ident)
    except (CursorTampered, ValueError, TypeError) as exc:
        raise BadQuery("CURSOR_TAMPERED") from exc


def _encode(at: datetime, ident: str, *, kind: str, fingerprint: str) -> str:
    return cursor_codec().encode(kind=kind, fingerprint=fingerprint, key=[at.isoformat(), ident])


def _like(q: str) -> str:
    escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


@dataclass(frozen=True)
class Page[T]:
    items: list[T]
    next_cursor: str | None
    live_cursor: str | None = None
    ledger_id: str | None = None


async def _ledger(conn: AsyncConnection) -> tuple[str, str]:
    return await read_live_position(conn, SCHEMA)


def _level_for_status(status: int) -> LogLevel:
    if status >= 500:
        return "ERROR"
    if status >= 400:
        return "WARNING"
    return "INFO"


def own_accounts[T: (OpsLogRecord, OpsInboundRequestRecord)](
    record: T, audit_actor: str | None
) -> T:
    """계정 표시도 작업 기록과 같은 기준을 쓴다. `audit_actor`가 None이면 모두, 아니면 그 계정만 남긴다."""
    if audit_actor is None:
        return record
    changed: dict[str, Any] = {}
    if record.actor != audit_actor:
        changed["actor"] = None
    if isinstance(record, OpsLogRecord) and record.detail:
        if record.detail.get("user_id", audit_actor) != audit_actor:
            changed["detail"] = {**record.detail, "user_id": REDACTED}
    return record.model_copy(update=changed)


async def list_logs(
    *,
    source: str,
    min_level: LogLevel | None,
    q: str | None,
    request_id: str | None,
    page_size: int,
    cursor: str | None,
    audit_actor: str | None = None,
) -> Page[OpsLogRecord]:
    """`GET {ops}/logs` — system(`ops_log`)·request(`ops_request_log`)·audit(`ops_action`).

    `audit_actor`를 주면 audit는 그 계정의 작업 기록만, 나머지는 그 계정의 표시만 준다(`ActionAccess.audit_actor`).
    """
    if source not in ("system", "request", "audit"):
        raise BadQuery("UNSUPPORTED_SOURCE")  # run 로그는 Dagster 브리지 채택 PR에서 연다
    fp = query_fingerprint(
        ["at:desc", "id:desc"],
        {"source": source, "min_level": min_level, "q": q, "request_id": request_id},
    )
    kind = f"logs.{source}"
    after = _decode(cursor, kind=kind, fingerprint=fp)
    rank = LOG_LEVELS.index(min_level) if min_level else 0
    async with db_session.engine.connect() as raw:
        conn = await raw.execution_options(isolation_level="REPEATABLE READ")
        async with conn.begin():
            live, ledger_id = await _ledger(conn)
            if source == "system":
                items = await _system_logs(conn, rank, q, request_id, page_size + 1, after)
            elif source == "request":
                items = await _request_logs(conn, rank, q, request_id, page_size + 1, after)
            else:
                items = await _audit_logs(
                    conn, rank, q, request_id, page_size + 1, after, audit_actor=audit_actor
                )
    next_cursor = None
    if len(items) > page_size:
        items = items[:page_size]
        last = items[-1]
        next_cursor = _encode(last.at, last.log_id, kind=kind, fingerprint=fp)
    return Page([own_accounts(x, audit_actor) for x in items], next_cursor, live, ledger_id)


async def _system_logs(
    conn: AsyncConnection,
    rank: int,
    q: str | None,
    request_id: str | None,
    n: int,
    after: tuple[datetime, str] | None,
) -> list[OpsLogRecord]:
    c = ops_log.c
    stmt = select(ops_log)
    if rank:
        stmt = stmt.where(c.level.in_(LOG_LEVELS[rank:]))
    if q:
        pattern = _like(q)
        stmt = stmt.where(
            or_(
                c.message.ilike(pattern, escape="\\"),
                c.event.ilike(pattern, escape="\\"),
                c.logger.ilike(pattern, escape="\\"),
                c.request_id.ilike(pattern, escape="\\"),
                c.run_id.ilike(pattern, escape="\\"),
            )
        )
    if request_id:
        stmt = stmt.where(c.request_id == request_id)
    rows = (await conn.execute(log_keyset(stmt, c.at, c.log_id, after).limit(n))).mappings()
    return [
        OpsLogRecord(
            log_id=r["log_id"],
            source="system",
            level=r["level"],
            at=r["at"],
            app=APP_NAME,
            logger=r["logger"],
            event=r["event"],
            message=r["message"],
            request_id=r["request_id"],
            run_id=r["run_id"],
            actor=r["actor"],
            detail=r["detail"] or None,
        )
        for r in rows
    ]


async def _request_logs(
    conn: AsyncConnection,
    rank: int,
    q: str | None,
    request_id: str | None,
    n: int,
    after: tuple[datetime, str] | None,
) -> list[OpsLogRecord]:
    if rank > LOG_LEVELS.index("ERROR"):
        return []  # HTTP 상태가 합성하는 최대 수준은 ERROR다.
    c = ops_request_log.c
    stmt = select(ops_request_log)
    if rank >= LOG_LEVELS.index("ERROR"):
        stmt = stmt.where(c.status >= 500)
    elif rank >= LOG_LEVELS.index("WARNING"):
        stmt = stmt.where(c.status >= 400)
    if q:
        stmt = stmt.where(c.route.ilike(_like(q), escape="\\"))
    if request_id:
        stmt = stmt.where(c.request_id == request_id)
    rows = (await conn.execute(log_keyset(stmt, c.at, c.request_log_id, after).limit(n))).mappings()
    return [
        OpsLogRecord(
            log_id=r["request_log_id"],
            source="request",
            level=_level_for_status(r["status"]),
            at=r["at"],
            app=APP_NAME,
            logger="http",
            event="http.request",
            message=f"{r['method']} {r['route']} → {r['status']} ({r['duration_ms']}ms)",
            request_id=r["request_id"],
            actor=r["actor"],
            detail={
                "method": r["method"],
                "route": r["route"],
                "status": r["status"],
                "duration_ms": r["duration_ms"],
                "error_code": r["error_code"],
            },
        )
        for r in rows
    ]


#: 관리자는 모든 작업 기록을, 운영자는 자기 기록만 본다.
_VISIBLE_ACTION = text(ACTION_VISIBLE_SQL)
#: 결과를 적지 못하고 시한이 지난 작업. 작업 이력(`action_record_model`)처럼 "결과 모름"으로 보인다.
ACTION_LOST_SQL = "(state = 'in_progress' AND lease_until < now())"
_LOST_ACTION = text(ACTION_LOST_SQL)
_SHOWN_RESULT = case((_LOST_ACTION, "unknown"), else_=ops_action.c.result).label("shown_result")


async def _audit_logs(
    conn: AsyncConnection,
    rank: int,
    q: str | None,
    request_id: str | None,
    n: int,
    after: tuple[datetime, str] | None,
    *,
    audit_actor: str | None,
) -> list[OpsLogRecord]:
    if rank > LOG_LEVELS.index("WARNING"):
        return []  # 동작 감사의 최대 수준은 WARNING이다.
    c = ops_action.c
    stmt = select(ops_action, _SHOWN_RESULT).where(_VISIBLE_ACTION).params(audit_actor=audit_actor)
    if rank >= LOG_LEVELS.index("WARNING"):
        stmt = stmt.where(or_(c.result.in_(("blocked", "unknown")), _LOST_ACTION))
    if q:
        pattern = _like(q)
        stmt = stmt.where(
            or_(c.action.ilike(pattern, escape="\\"), c.target_id.ilike(pattern, escape="\\"))
        )
    if request_id:
        stmt = stmt.where(c.request_id == request_id)
    # 감사 로그의 정렬 키는 문자열 log_id로 내려가지만 DB에서는 BIGINT다.
    audit_after = None
    if after is not None:
        if not after[1].isdecimal():
            raise BadQuery("CURSOR_TAMPERED")
        audit_after = (after[0], int(after[1]))
    stmt = log_keyset(stmt, c.created_at, c.id, audit_after).limit(n)
    rows = (await conn.execute(stmt)).mappings()
    return [
        OpsLogRecord(
            log_id=str(r["id"]),
            source="audit",
            level="WARNING" if r["shown_result"] in ("blocked", "unknown") else "INFO",
            at=r["created_at"],
            app=APP_NAME,
            logger="ops.action",
            event="ops.action",
            message=(
                f"{r['action']} {r['target_kind']}:{r['target_id']} → {r['shown_result'] or r['state']}"
            ),
            request_id=r["request_id"],
            actor=r["actor"],
            detail={
                "action_id": str(r["action_id"]),
                "tier": r["tier"],
                "reason_code": r["reason_code"],
            },
        )
        for r in rows
    ]


# 호출 ---------------------------------------------------------------------------
async def outbound_stats(
    *, window: timedelta
) -> tuple[datetime, datetime, list[OpsOutboundTargetStats]]:
    """`GET {ops}/calls/outbound` — target별 호출·오류·p95·마지막 호출(창 `[now-window, now)`)."""
    window_to = datetime.now(UTC)
    window_from = window_to - window
    c = ops_call_log.c
    failed = or_(c.error_class.is_not(None), c.status >= 400)
    stmt = (
        select(
            c.target,
            func.count().label("calls"),
            func.count().filter(failed).label("errors"),
            func.percentile_cont(0.95).within_group(c.duration_ms).label("p95"),
            func.max(c.started_at).label("last_call_at"),
        )
        .where(
            and_(c.direction == "outbound", c.started_at >= window_from, c.started_at < window_to)
        )
        .group_by(c.target)
        .order_by(c.target)
    )
    async with db_session.engine.connect() as conn:
        rows = (await conn.execute(stmt)).mappings().all()
    targets = [
        OpsOutboundTargetStats(
            target=r["target"],
            calls=int(r["calls"]),
            errors=int(r["errors"]),
            p95_ms=round(float(r["p95"])) if r["p95"] is not None else None,
            last_call_at=r["last_call_at"],
        )
        for r in rows
    ]
    return window_from, window_to, targets


def _call_record(r: Any) -> OpsCallRecord:
    return OpsCallRecord(
        call_id=r["call_id"],
        direction=r["direction"],
        request_id=r["request_id"],
        run_id=r["run_id"],
        step_key=r["step_key"],
        target=r["target"],
        operation=r["operation"],
        method=r["method"],
        url=r["url"],
        status=r["status"],
        result_code=r["result_code"],
        duration_ms=r["duration_ms"],
        bytes_in=r["bytes_in"],
        attempt=r["attempt"],
        error_class=r["error_class"],
        started_at=r["started_at"],
        ended_at=r["ended_at"],
    )


async def list_outbound_calls(
    *,
    target: str | None,
    failed_only: bool,
    request_id: str | None,
    page_size: int,
    cursor: str | None,
    status_code: int | None = None,
    error_class: str | None = None,
) -> Page[OpsCallRecord]:
    fp = query_fingerprint(
        ["started_at:desc", "call_id:desc"],
        {
            "target": target,
            "failed_only": failed_only,
            "request_id": request_id,
            **({"status_code": status_code} if status_code is not None else {}),
            **({"error_class": error_class} if error_class else {}),
        },
    )
    after = _decode(cursor, kind="calls.outbound", fingerprint=fp)
    c = ops_call_log.c
    stmt = select(ops_call_log).where(c.direction == "outbound")
    if target:
        stmt = stmt.where(c.target == target)
    if status_code is not None:
        stmt = stmt.where(c.status == status_code)
    if error_class:
        stmt = stmt.where(c.error_class == error_class)
    if failed_only:
        stmt = stmt.where(or_(c.error_class.is_not(None), c.status >= 400))
    if request_id:
        stmt = stmt.where(c.request_id == request_id)
    stmt = log_keyset(stmt, c.started_at, c.call_id, after).limit(page_size + 1)
    async with db_session.engine.connect() as conn:
        rows = (await conn.execute(stmt)).mappings().all()
    items = [_call_record(r) for r in rows]
    next_cursor = None
    if len(items) > page_size:
        items = items[:page_size]
        next_cursor = _encode(
            items[-1].started_at, items[-1].call_id, kind="calls.outbound", fingerprint=fp
        )
    return Page(items, next_cursor)


async def get_call(call_id: str) -> OpsCallRecord | None:
    async with db_session.engine.connect() as conn:
        row = (
            (await conn.execute(select(ops_call_log).where(ops_call_log.c.call_id == call_id)))
            .mappings()
            .first()
        )
    return _call_record(row) if row is not None else None


async def list_inbound(
    *,
    audit_actor: str | None,
    min_status: int | None,
    route: str | None,
    request_id: str | None,
    page_size: int,
    cursor: str | None,
) -> Page[OpsInboundRequestRecord]:
    fp = query_fingerprint(
        ["at:desc", "request_log_id:desc"],
        {"min_status": min_status, "route": route, "request_id": request_id},
    )
    after = _decode(cursor, kind="calls.inbound", fingerprint=fp)
    c = ops_request_log.c
    stmt = select(ops_request_log)
    if min_status is not None:
        stmt = stmt.where(c.status >= min_status)
    if route:
        stmt = stmt.where(c.route.ilike(_like(route), escape="\\"))
    if request_id:
        stmt = stmt.where(c.request_id == request_id)
    stmt = log_keyset(stmt, c.at, c.request_log_id, after).limit(page_size + 1)
    async with db_session.engine.connect() as conn:
        rows = (await conn.execute(stmt)).mappings().all()
    items = [
        OpsInboundRequestRecord(
            request_log_id=r["request_log_id"],
            request_id=r["request_id"],
            at=r["at"],
            method=r["method"],
            route=r["route"],
            status=r["status"],
            duration_ms=r["duration_ms"],
            actor=r["actor"],
            client=r["client"],
            bytes_out=r["bytes_out"],
            error_code=r["error_code"],
        )
        for r in rows
    ]
    next_cursor = None
    if len(items) > page_size:
        items = items[:page_size]
        next_cursor = _encode(
            items[-1].at, items[-1].request_log_id, kind="calls.inbound", fingerprint=fp
        )
    return Page([own_accounts(x, audit_actor) for x in items], next_cursor)


# 타임라인 -----------------------------------------------------------------------
@dataclass(frozen=True)
class Timeline:
    items: list[OpsTimelineItem]
    sources: list[OpsSourceStatus]


def _summary(text_value: str) -> str:
    return redact_text(text_value)[:300]


async def _local_timeline(
    request_id: str, *, audit_actor: str | None = None
) -> tuple[list[OpsTimelineItem], bool]:
    """PinVi 표에서 request_id 항목을 모은다. 둘째 값: Map으로 간 호출이 있었는가."""
    items: list[OpsTimelineItem] = []
    calls_map = False
    async with db_session.engine.connect() as conn:
        for r in (
            await conn.execute(
                select(ops_request_log).where(ops_request_log.c.request_id == request_id)
            )
        ).mappings():
            items.append(
                OpsTimelineItem(
                    at=r["at"],
                    app=APP_NAME,
                    kind="request",
                    ref=r["request_id"],
                    summary=_summary(
                        f"{r['method']} {r['route']} → {r['status']} ({r['duration_ms']}ms)"
                    ),
                    level=_level_for_status(r["status"]),
                )
            )
        for r in (
            await conn.execute(select(ops_call_log).where(ops_call_log.c.request_id == request_id))
        ).mappings():
            calls_map = calls_map or str(r["target"]).startswith(MAP_TARGET_PREFIX)
            failed = r["error_class"] is not None or (r["status"] or 0) >= 400
            outcome = r["status"] if r["status"] is not None else (r["error_class"] or "?")
            items.append(
                OpsTimelineItem(
                    at=r["started_at"],
                    app=APP_NAME,
                    kind="call",
                    ref=r["call_id"],
                    summary=_summary(
                        f"{r['target']} {r['method']} {r['url']} → {outcome} ({r['duration_ms']}ms)"
                    ),
                    level="WARNING" if failed else "INFO",
                )
            )
        for r in (
            await conn.execute(select(ops_log).where(ops_log.c.request_id == request_id))
        ).mappings():
            items.append(
                OpsTimelineItem(
                    at=r["at"],
                    app=APP_NAME,
                    kind="log",
                    ref=r["log_id"],
                    summary=_summary(r["message"]),
                    level=r["level"],
                )
            )
        for r in (
            await conn.execute(
                select(ops_action, _SHOWN_RESULT)
                .where(ops_action.c.request_id == request_id, _VISIBLE_ACTION)
                .params(audit_actor=audit_actor)
            )
        ).mappings():
            items.append(
                OpsTimelineItem(
                    at=r["created_at"],
                    app=APP_NAME,
                    kind="action",
                    ref=str(r["action_id"]),
                    summary=_summary(
                        f"{r['action']} {r['target_kind']}:{r['target_id']} → {r['shown_result'] or r['state']}"
                    ),
                    level="WARNING" if r["shown_result"] in ("blocked", "unknown") else "INFO",
                )
            )
        items.extend(await _pinvi_audit_items(conn, request_id, audit_actor=audit_actor))
    return items, calls_map


async def _pinvi_audit_items(
    conn: AsyncConnection, request_id: str, *, audit_actor: str | None = None
) -> list[OpsTimelineItem]:
    """PinVi 고유 원천(관리자 감사·위치 접근 감사·메일 대기열) — 옛 요청 타임라인의 로컬 원천을 잇는다."""
    try:
        rid = uuid.UUID(request_id)
    except ValueError:
        return []  # 이 원천들은 UUID request_id만 담는다
    items: list[OpsTimelineItem] = []
    for occurred_at, log_id, action, resource_type in await conn.execute(
        select(
            AdminAuditLog.occurred_at,
            AdminAuditLog.log_id,
            AdminAuditLog.action,
            AdminAuditLog.resource_type,
        ).where(
            AdminAuditLog.request_id == rid,
            *(() if audit_actor is None else (AdminAuditLog.actor_user_id == audit_actor,)),
        )
    ):
        items.append(
            OpsTimelineItem(
                at=occurred_at,
                app=APP_NAME,
                kind="action",
                ref=f"admin_audit:{log_id}",
                summary=_summary(f"관리자 감사 {action} {resource_type}"),
                level="INFO",
            )
        )
    for occurred_at, log_id, purpose in await conn.execute(
        select(
            LocationAccessLog.occurred_at,
            LocationAccessLog.log_id,
            LocationAccessLog.purpose,
        ).where(LocationAccessLog.request_id == rid)
    ):
        items.append(
            OpsTimelineItem(
                at=occurred_at,
                app=APP_NAME,
                kind="log",
                ref=f"location_access:{log_id}",
                summary=_summary(f"위치 접근 감사 ({purpose})"),
                level="INFO",
            )
        )
    for created_at, email_id, template, status in await conn.execute(
        select(
            EmailQueue.created_at,
            EmailQueue.email_id,
            EmailQueue.template,
            EmailQueue.status,
        ).where(EmailQueue.payload.contains({"request_id": request_id}))
    ):
        items.append(
            OpsTimelineItem(
                at=created_at,
                app=APP_NAME,
                kind="log",
                ref=f"email:{email_id}",
                summary=_summary(f"메일 대기열 {template} ({status})"),
                level="INFO",
            )
        )
    return items


class RemoteTimelineError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


async def build_timeline(
    request_id: str,
    *,
    local_only: bool,
    map_client: Any | None,
    include_map: bool = False,
    audit_actor: str | None = None,
) -> Timeline:
    if not is_valid_request_id(request_id):
        raise BadQuery("BAD_REQUEST_ID")
    started = time.monotonic()
    items, calls_map = await _local_timeline(request_id, audit_actor=audit_actor)
    now = datetime.now(UTC)
    sources = [OpsSourceStatus(name=APP_NAME, status="ok", checked_at=now)]
    if (calls_map or include_map) and not local_only:
        remaining = REMOTE_TOTAL_BUDGET_SECONDS - (time.monotonic() - started)
        budget = max(0.1, min(REMOTE_APP_BUDGET_SECONDS, remaining))
        try:
            if map_client is None:
                raise RemoteTimelineError("NOT_CONFIGURED")
            remote = await asyncio.wait_for(map_client.ops_timeline(request_id), timeout=budget)
            items.extend(_remote_items(remote, request_id))
            sources.append(OpsSourceStatus(name=MAP_APP, status="ok", checked_at=datetime.now(UTC)))
        except TimeoutError:
            sources.append(_unavailable("TIMEOUT"))
        except RemoteTimelineError as exc:
            sources.append(_unavailable(exc.code))
        except Exception:  # 원천 하나의 실패가 타임라인 전체를 실패시키지 않는다(§2.1-3)
            sources.append(_unavailable("UPSTREAM_ERROR"))
    return Timeline(merge_timeline(items), sources)


def _unavailable(reason: str) -> OpsSourceStatus:
    return OpsSourceStatus(
        name=MAP_APP, status="unavailable", checked_at=datetime.now(UTC), reason=reason
    )


def _remote_items(payload: Any, request_id: str) -> Sequence[OpsTimelineItem]:
    """Map 응답 envelope의 `data.items` — 우리 앱 이름을 사칭한 항목은 받지 않는다."""
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, dict) or data.get("request_id", request_id) != request_id:
        raise RemoteTimelineError("BAD_UPSTREAM_PAYLOAD")
    raw = data.get("items")
    if not isinstance(raw, list):
        raise RemoteTimelineError("BAD_UPSTREAM_PAYLOAD")
    out: list[OpsTimelineItem] = []
    for entry in raw[:500]:
        try:
            item = OpsTimelineItem.model_validate(entry)
        except ValueError as exc:
            raise RemoteTimelineError("BAD_UPSTREAM_PAYLOAD") from exc
        if item.app == APP_NAME:
            continue
        # 이전 Map 서버의 요청 항목은 상관 ID 대신 저장 행 ID를 가리킨다.
        ref = request_id if item.app == MAP_APP and item.kind == "request" else item.ref
        out.append(item.model_copy(update={"summary": _summary(item.summary), "ref": ref}))
    return out
