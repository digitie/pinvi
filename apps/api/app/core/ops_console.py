"""공용 운영 콘솔(common ops console) 관측 기록 배선 — T-OPS-CONSOLE.

정본: kor-travel-common `docs/architecture/ops-console.md` §9(요청 ID·저장 레코드·호출 로그)·§11(보존),
ADR-023. 표와 권한은 migration `20261212_0112`(common DDL 생성기)가 만든다.

- 아웃바운드 호출(`ops_call_log`): `app.middleware.api_call_logging`이 common `build_call_record` 모양으로
  만든 기록을 이 모듈의 손실 허용 큐(`call_sink`)에 넣는다.
- 인바운드 요청(`ops_request_log`): common `RequestLogMiddleware` → `request_sink`.
- system 로그(`ops_log` + 원장 `log.tail`): structlog JSON 줄을 풀어 담는 `StructlogOpsLogHandler`.
- 보존: migration이 기간을 본문에 고정한 함수(`purge_expired`·`advance_ledger_watermark`)를 주기적으로 부른다.

writer는 매번 `app.db.session.engine`을 읽는다(시험이 엔진을 바꿔 끼운다).
"""

from __future__ import annotations

import asyncio
import contextvars
import hashlib
import hmac
import json
import logging
import threading
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from kortravelcommon.ops.calllog import QueueCallSink, record_error_count
from kortravelcommon.ops.events import LedgerConfig
from kortravelcommon.ops.log_handler import OpsLogHandler, _cut_utf8, ops_log_writer
from kortravelcommon.ops.purge import wait_and_purge
from kortravelcommon.ops.redaction import Redactor
from kortravelcommon.ops.request_log import request_log_writer
from kortravelcommon.ops.store import call_log_writer
from prometheus_client import Counter
from sqlalchemy import text

from app.core.config import settings
from app.core.redaction import SecretRedactingFilter
from app.db import session as db_session

SCHEMA = "ops_console"
NAMESPACE_KEY = 1347980886  # migration 20261212_0112와 같은 값(시험이 대조한다)
LEDGER = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA)
APP_NAME = settings.kt_ops_app  # canonical env `KT_OPS_APP`(기본 pinvi)

_log = logging.getLogger("pinvi.ops_console")

# PinVi가 common 가림 규칙(`redaction.json`, 앱은 더할 수만 있다 — 설계 §10)에 더하는 것: query `sig`(서명 URL),
# PinVi 자체 자격 증명이 실린 경로 — 여행 공유 링크(API `/trips/{id}/shared/{token}`·웹 `/shared/{id}/{token}`)와
# 서명 저장소 토큰(`/storage/{uploads,downloads}/{token}`). `/`가 `%2F`(이중 `%252F`)로 인코딩된 꼴도 잡는다.
_SLASH = "(?:/|%2[Ff]|%252[Ff])"
_SEG = r"[^/?%&;\s\"'<>#\\]+"
# API 공유·저장소 token은 percent-escape를 담을 수 있다 — `%`에서 멈추면 꼬리가 샌다(옛 PinVi `_PATH_TOKEN_RE`와 같게).
_TOKEN = r"[^/?&;\s\"'<>#\\]+"  # noqa: S105 - 정규식(비밀 아님)
OPS_REDACTOR = Redactor(
    extra_query_params=("sig",),
    extra_value_patterns=(
        (rf"({_SLASH}trips{_SLASH}{_SEG}{_SLASH}shared{_SLASH}){_TOKEN}", "{1}[REDACTED]"),
        (rf"({_SLASH}storage{_SLASH}(?:uploads|downloads){_SLASH}){_TOKEN}", "{1}[REDACTED]"),
        (
            rf"((?<!trips){_SLASH}shared{_SLASH}(?!\[REDACTED\]){_SEG}{_SLASH}){_SEG}",
            "{1}[REDACTED]",
        ),
    ),
)

TELEMETRY_RECORDS = Counter(
    "pinvi_ops_telemetry_records_total",
    "Ops console telemetry records by sink and outcome (written/dropped).",
    ("sink", "outcome"),
)


CLOSE_TIMEOUT_SECONDS = 3.0


class MeteredQueueSink(QueueCallSink):
    """common `QueueCallSink` + 버린 수·쓴 수 Prometheus 지표(§9.4 "버린 수를 지표로")."""

    def __init__(
        self,
        name: str,
        writer: Callable[[list[dict[str, Any]]], Awaitable[None]],
        **kwargs: Any,
    ) -> None:
        super().__init__(writer, **kwargs)
        self.name = name
        self._published_dropped = 0
        self._published_written = 0
        self._published_build_errors = 0
        # log handler는 이벤트 루프 밖 스레드에서도 submit한다 — 지표 delta 계산을 직렬화한다.
        self._metrics_lock = threading.Lock()

    def submit(self, record: dict[str, Any]) -> None:
        # 첫 기록 때 lazy 시작한다(명령행 도구·worker 등 lifespan 밖의 client도 기록한다). 이벤트 루프가
        # 바뀌었으면(명령 재실행·시험) 새 루프에서 다시 시작한다. 루프 밖이면 주기 flush 없이 큐에만 둔다.
        try:
            loop: asyncio.AbstractEventLoop | None = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        if loop is not None and (self._task is None or self._task.done() or self._loop is not loop):
            self._task = None
            # flush task는 빈 Context에서 만든다 — 처음 기록한 요청의 request_id·actor·structlog contextvars를
            # worker가 물려받지 않게(#721).
            contextvars.Context().run(self.start)
        super().submit(record)
        if self.dropped > self._published_dropped:
            self.publish_metrics()  # 큐가 넘치는 장애 중에도 버린 수가 바로 보이게(flush가 끝나기를 기다리지 않는다)

    async def close(self, *, timeout: float = CLOSE_TIMEOUT_SECONDS) -> None:  # noqa: ASYNC109
        """남은 기록을 비우고 멈춘다 — 최대 `timeout`초. 넘기면 남은 기록을 버리고 센다.

        DB가 죽었을 때 종료(배포·명령행 도구)가 멈추지 않게 한다(옛 outbox의 3초 drain과 같은 성질).
        다른 루프에서 시작한 task는 기다리지 않고 현재 루프에서 비운다.
        """
        try:
            current: asyncio.AbstractEventLoop | None = asyncio.get_running_loop()
        except RuntimeError:
            current = None
        if self._loop is not None and self._loop is not current:
            self._task = None
        try:
            async with asyncio.timeout(timeout):
                await self.stop(timeout=timeout)
        except TimeoutError:
            task, self._task = self._task, None
            if task is not None and not task.done():
                task.cancel()
            remaining = len(self._queue)
            self._queue.clear()
            self.dropped += remaining
            _log.warning("ops_console.sink_close_timeout sink=%s dropped=%d", self.name, remaining)
        finally:
            self._closed = True
            self.publish_metrics()

    async def flush(self) -> None:
        try:
            await super().flush()
        finally:
            self.publish_metrics()

    def publish_metrics(self) -> None:
        with self._metrics_lock:
            self._publish_metrics_locked()

    def _publish_metrics_locked(self) -> None:
        if self.name == "call":
            # 기록을 만들다(가림 포함) 실패해 버린 호출 기록 — common `record_call`이 세는 프로세스 누계.
            build_errors = record_error_count()
            if build_errors > self._published_build_errors:
                TELEMETRY_RECORDS.labels(sink=self.name, outcome="build_error").inc(
                    build_errors - self._published_build_errors
                )
                self._published_build_errors = build_errors
        dropped, written = self.dropped, self.written
        if dropped > self._published_dropped:
            TELEMETRY_RECORDS.labels(sink=self.name, outcome="dropped").inc(
                dropped - self._published_dropped
            )
            self._published_dropped = dropped
        if written > self._published_written:
            TELEMETRY_RECORDS.labels(sink=self.name, outcome="written").inc(
                written - self._published_written
            )
            self._published_written = written


async def _write_calls(records: list[dict[str, Any]]) -> None:
    await call_log_writer(db_session.engine, LEDGER)(records)


async def _write_requests(records: list[dict[str, Any]]) -> None:
    await request_log_writer(db_session.engine, LEDGER)(records)


async def _write_logs(records: list[dict[str, Any]]) -> None:
    await ops_log_writer(db_session.engine, LEDGER)(records)


call_sink = MeteredQueueSink("call", _write_calls)
request_sink = MeteredQueueSink("request", _write_requests)

# structlog JSON에서 레코드 열로 옮기거나 버리는 키(나머지는 가린 뒤 detail).
_LIFTED_KEYS = frozenset(
    {"event", "level", "timestamp", "logger", "request_id", "path", "method", "exception"}
)


class StructlogOpsLogHandler(OpsLogHandler):
    """structlog `JSONRenderer` 줄(`{"event": ..., ...}`)을 `ops_log` 열로 푼다.

    `event`가 분류 코드 모양(`a.b_c`)이면 `event` 열, 나머지 키는 가린 뒤 `detail`. 예외는 형식 이름만
    message에 붙인다(traceback 원문은 저장하지 않는다 — stdout 로그가 정본).
    """

    def start(self, writer: Any, *, batch: int = 100, flush_seconds: float = 0.25) -> None:
        """common 구현과 같되 지표가 붙은 큐(`log`)를 쓴다."""
        if self.sink is not None:
            raise RuntimeError("이미 시작했다.")
        sink = MeteredQueueSink(
            "log", writer, max_queue=self._max_queue, batch=batch, flush_seconds=flush_seconds
        )
        self.sink = sink
        contextvars.Context().run(sink.start)

    async def stop(self) -> None:
        if isinstance(self.sink, MeteredQueueSink):
            await self.sink.close()
        elif self.sink is not None:
            await self.sink.stop()

    def build_record(self, record: logging.LogRecord) -> dict[str, Any]:
        built = super().build_record(record)
        payload = _structlog_payload(record)
        if payload is None:
            built["message"] = _pinvi_redacted_message(built["message"])
            return built
        event = payload.get("event")
        message = event if isinstance(event, str) else built["message"]
        exception = payload.get("exception")
        if isinstance(exception, list) and exception and isinstance(exception[-1], dict):
            exc_type = exception[-1].get("exc_type")
            if isinstance(exc_type, str):
                message = f"{message} | {exc_type}"
        detail = {k: v for k, v in payload.items() if k not in _LIFTED_KEYS}
        built["message"] = _pinvi_redacted_message(str(message))  # 2 KiB(바이트, §10)
        if isinstance(event, str) and built["event"] is None:
            built["event"] = _event_code(event)
        try:
            built["detail"] = OPS_REDACTOR.redact_value(_jsonable(detail)) if detail else {}
        except Exception:  # 가림 실패는 줄을 버리지 않고 세부만 비운다
            built["detail"] = {}
        return built


LOG_REDACTION_FAILED = "[log redaction failed]"


def _pinvi_redacted_message(message: str) -> str:
    """PinVi 추가 가림(`OPS_REDACTOR`) + 2 KiB. 가림이 실패하면 줄을 버리지 않고 원문 대신 placeholder를 둔다."""
    try:
        return _cut_utf8(OPS_REDACTOR.redact_text(message))
    except Exception:
        return LOG_REDACTION_FAILED


def publish_telemetry_metrics() -> None:
    """scrape 직전에 부른다 — 큐가 한 번도 돌지 않은 프로세스에서도 버림·기록 생성 실패 수가 보이게."""
    call_sink.publish_metrics()
    request_sink.publish_metrics()
    if isinstance(log_handler.sink, MeteredQueueSink):
        log_handler.sink.publish_metrics()


def _structlog_payload(record: logging.LogRecord) -> dict[str, Any] | None:
    raw = record.msg if isinstance(record.msg, str) and not record.args else None
    if raw is None or not raw.startswith("{"):
        return None
    try:
        parsed = json.loads(raw)
    except ValueError:
        return None
    return parsed if isinstance(parsed, dict) else None


def _event_code(event: str) -> str | None:
    code = event.strip().lower()
    if 0 < len(code) <= 64 and all(ch.isalnum() or ch in "._" for ch in code) and code.isascii():
        return code
    return None


def _jsonable(value: Any) -> Any:
    return json.loads(json.dumps(value, ensure_ascii=False, default=str))


log_handler = StructlogOpsLogHandler(level=logging.getLevelName(settings.pinvi_ops_log_level))
# stdout handler 순서에 기대지 않고 PinVi 비밀값 필터를 이 handler에도 직접 단다(이중 가림).
log_handler.addFilter(SecretRedactingFilter())


def request_client_key() -> bytes:
    """인바운드 요청 로그의 클라이언트 식별 HMAC 키(§10 — IP 해시가 아니라 앱 비밀 키의 HMAC).

    새 비밀을 두지 않고 JWT 서명 비밀에서 용도 분리 파생한다(JWT 비밀을 바꾸면 함께 바뀐다).
    """
    return hmac.new(
        settings.pinvi_jwt_secret_key.encode("utf-8"),
        b"pinvi-ops-console/request-client/v1",
        hashlib.sha256,
    ).digest()


PURGE_BATCH_MAX = 5000  # migration 함수 본문의 상한과 같다


async def purge_once(
    *, batch: int = PURGE_BATCH_MAX, budget_seconds: float = 30.0
) -> dict[str, int]:
    """보존 기간이 지난 관측 행을 지운다(기간은 migration 함수 본문의 상수, §11).

    원장은 watermark를 먼저 올려 commit한 **뒤** 나눠 지운다(§5.7 seq 기준).
    """
    batch = max(1, min(batch, PURGE_BATCH_MAX))
    loop = asyncio.get_running_loop()
    deadline = loop.time() + budget_seconds
    totals: dict[str, int] = {}
    engine = db_session.engine
    while loop.time() < deadline:
        async with engine.begin() as conn:
            rows: list[Any] = []
            for fn in ("purge_expired", "purge_pipeline_expired"):
                purge_sql = text(f"SELECT tbl, deleted FROM {SCHEMA}.{fn}(:b)")  # noqa: S608
                rows.extend((await conn.execute(purge_sql, {"b": batch})).all())
        more = False
        for table, deleted in rows:
            totals[table] = totals.get(table, 0) + int(deleted)
            more = more or int(deleted) >= batch
        if not more:
            break
    async with engine.begin() as conn:
        await conn.execute(text(f"SELECT {SCHEMA}.advance_ledger_watermark()"))
    while loop.time() < deadline:
        async with engine.begin() as conn:
            deleted = int(
                (
                    await conn.execute(
                        text(f"SELECT {SCHEMA}.ops_event_delete_purged(:b)"), {"b": batch}
                    )
                ).scalar_one()
            )
        totals["ops_event"] = totals.get("ops_event", 0) + deleted
        if deleted < batch:
            break
    return totals


async def _purge_cycle() -> None:
    totals = await purge_once()
    if any(totals.values()):
        _log.info("ops_console.purged %s", totals)


def _purge_failed(exc: Exception) -> None:
    # 보존 삭제 실패가 API를 멈추지 않는다 — 다음 주기에 다시(예외 원문은 남기지 않는다)
    _log.warning("ops_console.purge_failed %s", type(exc).__name__)


async def _purge_loop(stop: asyncio.Event, interval: float) -> None:
    """기동 직후 한 번 지우고, 그 뒤는 common `wait_and_purge` 주기(interval마다).

    기동 직후 한 번은 남긴다 — interval보다 자주 재시작하면 `wait_and_purge`만으로는 한 번도 돌지 않는다.
    삭제 자체는 migration의 `SECURITY DEFINER` 함수다: PinVi는 정비 login이 없어 runtime 역할에 DELETE를
    주지 않으므로 common `purge_older_than`(직접 DELETE)을 쓰지 않는다.
    """
    try:
        await _purge_cycle()
    except Exception as exc:
        _purge_failed(exc)
    await wait_and_purge(stop, interval, _purge_cycle, _purge_failed)


@asynccontextmanager
async def ops_telemetry_lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """요청 로그·system 로그 큐와 보존 삭제 loop의 수명. 호출 로그 큐는 `close_api_call_logs`가 닫는다."""
    root = logging.getLogger()
    if log_handler not in root.handlers:
        root.addHandler(log_handler)
    if log_handler.sink is None:
        log_handler.start(_write_logs)
    stop = asyncio.Event()
    purge_task: asyncio.Task[None] | None = None
    interval = settings.pinvi_ops_purge_interval_seconds
    if interval > 0:
        purge_task = asyncio.create_task(_purge_loop(stop, float(interval)), name="pinvi-ops-purge")
    try:
        yield
    finally:
        stop.set()
        if purge_task is not None:
            await asyncio.gather(purge_task, return_exceptions=True)
        root.removeHandler(log_handler)
        await log_handler.stop()
        log_handler.sink = None
        await request_sink.close()
