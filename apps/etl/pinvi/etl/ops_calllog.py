"""ETL(Dagster) 아웃바운드 호출 기록 — common `ops.calllog`(운영 콘솔 설계 §9.4).

API(`app.middleware.api_call_logging`)와 같은 표(`ops_console.ops_call_log`)·같은 기록 모양
(common `build_call_record`)으로 남긴다. 차이는 수명이다:

- **asset 범위 싱크**: Dagster async asset은 step마다 자기 event loop에서 돈다. loop에 묶인 common
  `QueueCallSink`를 asset 본문 안에서 열고(`call_log_scope`) 끝날 때 비운다(`stop`) — 프로세스 전역
  싱크나 스레드가 없다. 손실 허용 규칙(큐 상한·배치·실패 시 버림)은 common 그대로라 업무 호출이 기록
  때문에 느려지거나 실패하지 않는다.
- **transport 래핑**: 범위 안에서 resource가 만든 client만 common `AsyncCallLogTransport`로 감싼다
  (`call_log_transport`). 응답 없이 끝난 호출(timeout·연결 실패·취소)도 기록된다. 범위 밖(단위 시험,
  schedule 평가의 동기 gate client)은 감싸지 않는다.
- **상관 키**: 범위가 common contextvar `run_id`·`step_key`를 Dagster run에서 채운다 — 운영 콘솔이 run
  타임라인과 실패 서명(`upstream`)에 호출을 잇는다.

켜짐: `PINVI_DATABASE_URL`이 있고, `PINVI_ETL_CALL_LOG_ENABLED`(1/true/yes/on)이거나 그 env가 없고
`PINVI_ENVIRONMENT`가 `production`·`smoke`일 때. 시험 프로세스는 env가 없어 꺼진다.
`PINVI_ETL_CALL_LOG_ENABLED=false`로 끈다.

URL은 common 가림 규칙(query `serviceKey` 등·userinfo)으로 가린 뒤 저장한다. 키를 경로에 싣는 원천은
이 transport로 보내지 않는다(지금 대상 셋은 모두 query·header로 싣는다).
"""

from __future__ import annotations

import asyncio
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from contextvars import ContextVar
from typing import Any, Final

import httpx
from kortravelcommon.ops.calllog import AsyncCallLogTransport, CallSink, QueueCallSink
from kortravelcommon.ops.context import run_id_var, step_key_var
from kortravelcommon.ops.events import LedgerConfig
from kortravelcommon.ops.store import call_log_writer
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

__all__ = [
    "KASI_CALL_TARGET",
    "LEDGER",
    "PINVI_API_CALL_TARGET",
    "WEATHER_CALL_TARGET",
    "call_log_enabled",
    "call_log_scope",
    "call_log_transport",
]

#: API `app.core.ops_console`와 같은 값(migration 20261212_0112 — 시험이 대조한다).
SCHEMA: Final[str] = "ops_console"
NAMESPACE_KEY: Final[int] = 1347980886
LEDGER: Final[LedgerConfig] = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA)

#: 호출 로그 `target`. API의 provider tag(`kor_travel_weather` 등)와 같은 밑줄 이름이다.
KASI_CALL_TARGET: Final[str] = "kasi"
WEATHER_CALL_TARGET: Final[str] = "kor_travel_weather"
PINVI_API_CALL_TARGET: Final[str] = "pinvi_api"

ENABLED_ENV: Final[str] = "PINVI_ETL_CALL_LOG_ENABLED"
#: `db` resource와 같은 env(같은 runtime 역할 — `ops_console.ops_call_log` INSERT 권한이 있다).
DSN_ENV: Final[str] = "PINVI_DATABASE_URL"
_ENVIRONMENT_ENV: Final[str] = "PINVI_ENVIRONMENT"
_DEFAULT_ON_ENVIRONMENTS: Final[frozenset[str]] = frozenset({"production", "smoke"})
_TRUE: Final[frozenset[str]] = frozenset({"1", "true", "yes", "on"})
#: asset 끝에 남은 기록을 비우는 상한(초). 넘기면 남은 기록은 버리고 센다(common `stop`).
STOP_TIMEOUT_SECONDS: Final[float] = 3.0

_log = logging.getLogger("kortravelcommon.ops.pinvi_etl_calllog")
_current_sink: ContextVar[CallSink | None] = ContextVar("pinvi_etl_call_sink", default=None)


def call_log_enabled() -> bool:
    if not os.environ.get(DSN_ENV):
        return False
    explicit = os.environ.get(ENABLED_ENV)
    if explicit is not None:
        return explicit.strip().lower() in _TRUE
    return os.environ.get(_ENVIRONMENT_ENV, "").strip().lower() in _DEFAULT_ON_ENVIRONMENTS


def _create_engine() -> AsyncEngine:
    # 기록 전용 연결 하나. 업무 engine(`db` resource)과 나눠 업무 transaction에 섞이지 않게 한다.
    return create_async_engine(
        os.environ[DSN_ENV],
        pool_size=1,
        max_overflow=0,
        pool_timeout=5,
        pool_pre_ping=True,
        connect_args={
            "timeout": 5,
            "command_timeout": 10,
            "server_settings": {"statement_timeout": "10000", "lock_timeout": "2000"},
        },
    )


def _step_key(context: Any) -> str | None:
    try:
        key = context.get_step_execution_context().step.key
    except Exception:  # noqa: BLE001 - 상관 키는 최선 노력이다
        return None
    return key if isinstance(key, str) and key else None


@asynccontextmanager
async def call_log_scope(context: Any) -> AsyncIterator[None]:
    """asset 본문을 감싼다. 이 안에서 만든 resource client의 호출이 `ops_call_log`에 남는다."""
    if not call_log_enabled():
        yield
        return
    engine = _create_engine()
    sink = QueueCallSink(call_log_writer(engine, LEDGER))
    sink.start()
    run_id = getattr(context, "run_id", None)
    tokens = (
        _current_sink.set(sink),
        run_id_var.set(run_id if isinstance(run_id, str) and run_id else None),
        step_key_var.set(_step_key(context)),
    )
    try:
        yield
    finally:
        step_key_var.reset(tokens[2])
        run_id_var.reset(tokens[1])
        _current_sink.reset(tokens[0])
        try:
            await sink.stop(timeout=STOP_TIMEOUT_SECONDS)
        except Exception as exc:  # noqa: BLE001 - 기록 정리가 asset 결과를 바꾸지 않는다
            _log.warning("ETL 호출 기록 정리 실패 %s", type(exc).__name__)
        finally:
            try:
                async with asyncio.timeout(STOP_TIMEOUT_SECONDS):
                    await engine.dispose()
            except Exception as exc:  # noqa: BLE001 - 기록 연결 정리가 asset 결과를 바꾸지 않는다
                _log.warning("ETL 호출 기록 연결 정리 실패 %s", type(exc).__name__)
        if sink.dropped:
            _log.warning("ETL 호출 기록 %d건을 버림", sink.dropped)


def call_log_transport(
    target: str, *, inner: httpx.AsyncBaseTransport | None = None
) -> httpx.AsyncBaseTransport | None:
    """범위 안이면 호출 기록 transport(없으면 `None` — client 기본 transport 그대로).

    `inner`가 없으면 `httpx.AsyncHTTPTransport()`(httpx client 기본과 같은 설정)를 감싼다. transport를
    주면 httpx는 client의 `limits`·환경 proxy를 쓰지 않는다 — PinVi ETL은 둘 다 쓰지 않는다.
    """
    sink = _current_sink.get()
    if sink is None:
        return None
    return AsyncCallLogTransport(
        inner if inner is not None else httpx.AsyncHTTPTransport(), target=target, sink=sink
    )
