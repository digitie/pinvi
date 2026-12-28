"""시스템 Telegram 알림 outbox — common `kortravelcommon.ops.outbox` 채택(공용화 2단계 B18). T-106.

정본: kor-travel-common `docs/architecture/ops-outbox.md`(§6 채택), PinVi `docs/integrations/telegram.md` §8.

- **적재**: `enqueue_user_notification`·`enqueue_admin_notification`은 요청 transaction 안에서
  `ops_console.ops_outbox`에 한 행을 넣는다(common `enqueue`, 수신자 `user:<id>`·`admin`). commit은 호출자다.
  ETL(실패 sensor·보존 알림)은 같은 표에 같은 의미의 SQL로 적재한다(`pinvi.etl.sql.outbox`).
- **전송**: lifespan worker 하나가 common `process_outbox`를 돈다 — 예약 잠금 아래 수신자별 순번·전송 한도 안에서
  lease를 걸고, transaction 밖에서 보내고, 같은 lease일 때만 결과를 기록한다. 대상 해석과 PinVi 정책 검사(봇 미설정·
  대상 없음은 건너뜀)는 `resolve`, 대상 `last_send_status`·`bot_forbidden` 비활성화는 `on_result`가 한다.
- **보존**: 끝난 행의 본문 30일·행 90일 — migration 0117의 기간 고정 함수 `purge_outbox_expired`(PinVi에 정비 login이
  없어 common `purge_outbox`를 runtime이 직접 부르지 않는다).
- **옛 표**: `app.telegram_system_notification_outbox`는 읽기 전용 이관 원천이다. 배포 중 옛 코드가 적재한 대기 행은
  `sweep_legacy_outbox`가 같은 규칙으로 옮기고 닫는다(두 worker가 같은 봇으로 보내지 않는다).

`telegram_notifications`(일정 알림 deliveries)는 아직 자체 큐다 — 같은 drain loop가 `drain_fair`를 함께 돈다.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager, suppress
from typing import TYPE_CHECKING

import httpx
from fastapi import FastAPI
from kortravelcommon.ops.outbox import (
    ClaimedMessage,
    OutboxBatchResult,
    OutboxMessage,
    SendLimits,
    SendOutcome,
    TelegramDestination,
    TelegramOutboxSender,
    enqueue,
    process_outbox,
)
from sqlalchemy import event, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.ops_console import LEDGER
from app.middleware.api_call_logging import ApiCallLoggingTransport
from app.models.telegram_notification import TelegramPreferences

if TYPE_CHECKING:
    from sqlalchemy.engine import Connection
    from sqlalchemy.ext.asyncio import AsyncConnection

logger = logging.getLogger(__name__)

CHANNEL = "telegram"
ADMIN_RECIPIENT = "admin"
MAX_TELEGRAM_ATTEMPTS = 5
# email_queue와 동일한 backoff 계열 (30s/5m/30m/1h/4h). 일정 알림(`telegram_notifications`)도 같은 값을 쓴다.
_RETRY_DELAYS_SECONDS = (30, 300, 1800, 3600, 14400)
# outbox 예약 잠금 키 — 같은 namespace(`LEDGER.namespace_key`)의 원장(1)·브리지(2) 잠금 키와 다르다.
OUTBOX_LOCK_KEY = 3
# common TelegramOutboxSender 결과 코드 → 대상 `last_send_status`에 남기던 PinVi 코드(`clients.telegram`).
_TARGET_STATUS_CODES = {
    "TELEGRAM_FORBIDDEN": "bot_forbidden",
    "TELEGRAM_RATE_LIMITED": "rate_limited",
    "TELEGRAM_NETWORK": "network_error",
    "TELEGRAM_BAD_REQUEST": "invalid_chat",
    "TELEGRAM_NOT_FOUND": "invalid_chat",
}


def _retry_delay(attempts: int) -> int:
    index = min(attempts, len(_RETRY_DELAYS_SECONDS)) - 1
    return _RETRY_DELAYS_SECONDS[max(0, index)]


def send_limits(batch_size: int | None = None) -> SendLimits:
    """시스템 알림 전송 한도 — common 기본 창(수신자 초당 1·분당 18, 봇 초당 25) + PinVi 재시도 정책."""
    batch = batch_size if batch_size is not None else settings.pinvi_telegram_outbox_batch_size
    return SendLimits(
        batch=max(1, min(batch, 200)),
        retry_delays=_RETRY_DELAYS_SECONDS,
        max_attempts=MAX_TELEGRAM_ATTEMPTS,
        lock_key=OUTBOX_LOCK_KEY,
    )


async def _user_notification_enabled(
    conn: AsyncConnection, user_id: uuid.UUID, category: str
) -> bool:
    flag = {
        "trip_created": TelegramPreferences.trip_created_enabled,
        "companion_invited": TelegramPreferences.companion_invited_enabled,
    }.get(category)
    if flag is None:
        return True
    # 설정 행이 없는 기존 사용자는 종전과 같은 발송 정책을 따른다.
    enabled = await conn.scalar(select(flag).where(TelegramPreferences.user_id == user_id))
    return enabled is not False


async def enqueue_user_notification(
    db: AsyncSession,
    *,
    category: str,
    user_id: uuid.UUID,
    text: str,
) -> uuid.UUID | None:
    """사용자 알림을 outbox에 적재한다(전송은 worker). commit은 호출자."""
    conn = await db.connection()
    # 수신을 꺼 둔 동안 발생한 알림은 다시 켜도 보내지 않는다.
    if not await _user_notification_enabled(conn, user_id, category):
        return None
    return await enqueue(
        conn,
        LEDGER,
        OutboxMessage(
            channel=CHANNEL,
            recipient=f"user:{user_id}",
            category=category,
            payload={"user_id": str(user_id), "text": text},
        ),
    )


async def enqueue_admin_notification(
    db: AsyncSession,
    *,
    category: str,
    text: str,
    payload: dict[str, object] | None = None,
) -> uuid.UUID | None:
    """Admin/CPO 채널 알림을 outbox에 적재한다(전송은 worker). commit은 호출자."""
    conn = await db.connection()
    return await enqueue(
        conn,
        LEDGER,
        OutboxMessage(
            channel=CHANNEL,
            recipient=ADMIN_RECIPIENT,
            category=category,
            # 고정 키(audience·text)가 호출자 payload보다 이긴다 — 옛 표 경로 판정·downgrade가 이 값을 본다.
            payload={**(payload or {}), "audience": "admin", "text": text},
        ),
    )


def _http_transport() -> httpx.AsyncBaseTransport:
    """실제 transport. 시험이 MockTransport로 바꿔 끼운다."""
    return httpx.AsyncHTTPTransport()


def _make_http_client() -> httpx.AsyncClient:
    """전송용 client. common 경계는 event hook 없는 client만 받으므로 호출 기록(`ops_call_log`, target
    `telegram`)은 transport 래퍼가 남긴다 — 옛 `telegram_notify` client와 같은 관측(운영 콘솔·live e2e 증거)."""
    return httpx.AsyncClient(
        transport=ApiCallLoggingTransport(_http_transport(), provider="telegram"),
        follow_redirects=False,
    )


class _SystemOutboxDelivery:
    """한 바퀴의 `resolve`·`on_result`. 해석한 대상(id·세대)을 결과 후처리까지 들고 간다."""

    def __init__(self) -> None:
        self._targets: dict[uuid.UUID, tuple[uuid.UUID, uuid.UUID]] = {}

    async def resolve(self, message: ClaimedMessage) -> TelegramDestination | SendOutcome | None:
        token = settings.pinvi_telegram_bot_token_default
        if not token:
            # 봇 미설정은 재시도해도 같다 — 옛 worker와 같이 건너뛴다.
            return SendOutcome(skipped=True, error_code="BOT_NOT_CONFIGURED")
        body = message.payload.get("text")
        text_value = body if isinstance(body, str) else ""
        if message.recipient == ADMIN_RECIPIENT:
            chat_id = settings.pinvi_telegram_admin_chat_id.strip()
            if not chat_id:
                return SendOutcome(skipped=True, error_code="ADMIN_CHAT_NOT_CONFIGURED")
            return TelegramDestination(bot_key=token, chat_id=chat_id, text=text_value)
        if not message.recipient.startswith("user:"):
            return SendOutcome(error_code="BAD_RECIPIENT", permanent=True)
        try:
            user_id = uuid.UUID(message.recipient.removeprefix("user:"))
        except ValueError:
            return SendOutcome(error_code="BAD_RECIPIENT", permanent=True)
        target = await self._default_target(user_id, message.category)
        if isinstance(target, SendOutcome):
            return target
        if target is None:
            return SendOutcome(skipped=True, error_code="NO_TARGET")
        target_id, generation, chat_id, thread_id = target
        thread = int(thread_id) if thread_id is not None and thread_id.strip().isdigit() else None
        destination = TelegramDestination(
            bot_key=token, chat_id=chat_id, text=text_value, thread_id=thread
        )
        self._targets[message.id] = (target_id, generation)
        return destination

    async def _default_target(
        self, user_id: uuid.UUID, category: str
    ) -> tuple[uuid.UUID, uuid.UUID, str, str | None] | SendOutcome | None:
        """사용자가 기본으로 지정한 검증된 대화방만 허용한다. 여행별 연결은 별개다."""
        from app.db import session as db_session

        async with db_session.engine.connect() as conn:
            # 대기·재시도 중 수신을 철회했거나 이전 버전에서 적재한 행도 확인한다.
            if not await _user_notification_enabled(conn, user_id, category):
                return SendOutcome(skipped=True, error_code="PREFERENCE_DISABLED")
            rows = (
                await conn.execute(
                    text(
                        "SELECT id, generation, telegram_chat_id, telegram_message_thread_id "
                        "FROM app.telegram_targets WHERE user_id = :user_id "
                        "AND deleted_at IS NULL AND is_default AND is_enabled "
                        "AND last_verified_at IS NOT NULL LIMIT 2"
                    ),
                    {"user_id": user_id},
                )
            ).all()
        # 중복 기본 대상도 임의로 고르지 않는다.
        if len(rows) != 1:
            return None
        row = rows[0]
        return row.id, row.generation, row.telegram_chat_id, row.telegram_message_thread_id

    async def on_result(
        self, conn: AsyncConnection, message: ClaimedMessage, outcome: SendOutcome, status: str
    ) -> None:
        """대상의 최근 전송 상태와 `bot_forbidden` 비활성화 — 전송 중 바뀐 대상(세대 변경)은 덮어쓰지 않는다."""
        resolved = self._targets.pop(message.id, None)
        if resolved is None or outcome.skipped:
            return
        target_id, generation = resolved
        if outcome.error_code is None:
            last_status = "ok"
        else:
            last_status = f"failed:{_TARGET_STATUS_CODES.get(outcome.error_code, 'unknown_error')}"
        forbidden = outcome.error_code == "TELEGRAM_FORBIDDEN"
        await conn.execute(
            text(
                "UPDATE app.telegram_targets SET last_send_status = :last_status, "
                "is_enabled = CASE WHEN :forbidden THEN false ELSE is_enabled END, "
                "generation = CASE WHEN :forbidden THEN gen_random_uuid() ELSE generation END "
                "WHERE id = :id AND generation = :generation AND deleted_at IS NULL AND is_enabled"
            ),
            {
                "last_status": last_status,
                "forbidden": forbidden,
                "id": target_id,
                "generation": generation,
            },
        )
        if outcome.error_code is not None:
            logger.warning(
                "telegram outbox 전송 실패 id=%s category=%s attempt=%s code=%s status=%s",
                message.id,
                message.category,
                message.attempt,
                outcome.error_code,
                status,
            )


async def process_system_outbox(
    batch_size: int | None = None, *, stopping: Callable[[], bool] | None = None
) -> OutboxBatchResult:
    """한 바퀴 — common `process_outbox`(예약 commit → 건마다 lease 갱신 → 전송 → 결과 commit)."""
    from app.db import session as db_session

    # 공용 풀을 그대로 쓰되 0123의 예약·갱신 표시는 이 워커의 트랜잭션에만 둔다.
    worker_engine = db_session.engine.execution_options()

    @event.listens_for(worker_engine.sync_engine, "begin")
    def mark_delivery_policy(conn: Connection) -> None:
        conn.exec_driver_sql("SET LOCAL pinvi.telegram_delivery_policy = '0123'")

    delivery = _SystemOutboxDelivery()
    async with _make_http_client() as http:
        return await process_outbox(
            worker_engine,
            LEDGER,
            send_limits(batch_size),
            channel=CHANNEL,
            send=TelegramOutboxSender(
                http,
                delivery.resolve,
                timeout=settings.pinvi_telegram_timeout_seconds,
                # 자체 Bot API 서버·relay(`PINVI_TELEGRAM_API_BASE`). common이 주소를 검사한다 — 평문 http는
                # loopback·사설 IP·점 없는 서비스 이름만(잘못된 값은 이 바퀴를 실패로 남기고 다음 바퀴에 다시 본다).
                api_base=settings.pinvi_telegram_api_base,
            ),
            on_result=delivery.on_result,
            stopping=stopping,
        )


# 옛 표의 대기 행 → common outbox. migration 0117 이관 문장과 같은 규칙(경로·분류 검사)이고, 옛 worker가 쥔 행은
# SKIP LOCKED로 건너뛴다(그 worker가 끝내면 pending이 아니다). 배포 중 옛 API·ETL 코드가 적재한 행을 줍는다.
_LEGACY_ROUTABLE = (
    "(payload->>'audience' = 'admin' OR payload->>'user_id' IS NOT NULL) "
    "AND category ~ '^[a-z][a-z0-9_.:-]{0,63}$'"
)
_SWEEP_LEGACY_SQL = text(
    f"""
    WITH moved AS (
      SELECT id, category, payload, attempts, scheduled_at, created_at,
             ({_LEGACY_ROUTABLE}) AS routable
      FROM app.telegram_system_notification_outbox
      WHERE status = 'pending'
      ORDER BY created_at, id
      LIMIT :limit
      FOR UPDATE SKIP LOCKED
    ), inserted AS (
      INSERT INTO ops_console.ops_outbox
        (channel, recipient, category, payload, attempts, scheduled_at, created_at)
      SELECT 'telegram',
             CASE WHEN payload->>'audience' = 'admin' THEN 'admin'
                  ELSE 'user:' || (payload->>'user_id') END,
             category, payload, LEAST(attempts, 20), scheduled_at, created_at
      FROM moved WHERE routable
      ORDER BY created_at, id
      RETURNING 1
    )
    UPDATE app.telegram_system_notification_outbox AS o
    SET status = CASE WHEN moved.routable THEN 'skipped' ELSE 'failed' END,
        last_error = CASE WHEN moved.routable THEN 'migrated to ops_console.ops_outbox'
                          ELSE 'unroutable legacy payload' END
    FROM moved
    WHERE o.id = moved.id
    """  # noqa: S608 - 상수 조각뿐(입력 없음)
)


async def sweep_legacy_outbox(*, limit: int = 500) -> int:
    """옛 표의 대기 행을 옮기고 닫는다. 옮긴(닫은) 행 수."""
    from app.db import session as db_session

    async with db_session.engine.begin() as conn:
        result = await conn.execute(_SWEEP_LEGACY_SQL, {"limit": limit})
    return int(result.rowcount or 0)


# 발송이 끝난 알림 본문의 보존 기한 정리 주기(초)와 한 번에 처리할 최대 batch 수.
# planner(Dagster)가 멈춰 있어도 보존 기한이 지켜지도록 API worker가 직접 돈다.
BODY_RETENTION_INTERVAL_SECONDS = 3600.0
_BODY_RETENTION_MAX_BATCHES = 20
_OUTBOX_PURGE_BATCH = 500


async def purge_system_outbox() -> tuple[int, int]:
    """끝난 시스템 알림의 본문(30일)·행(90일) 보존 — migration 0117 기간 고정 함수. (비운 수, 지운 수)."""
    from app.db import session as db_session

    totals = [0, 0]
    for _ in range(_BODY_RETENTION_MAX_BATCHES):
        async with db_session.engine.begin() as conn:
            row = (
                await conn.execute(
                    text("SELECT purged, deleted FROM ops_console.purge_outbox_expired(:batch)"),
                    {"batch": _OUTBOX_PURGE_BATCH},
                )
            ).one()
        totals[0] += int(row.purged)
        totals[1] += int(row.deleted)
        if row.purged < _OUTBOX_PURGE_BATCH and row.deleted < _OUTBOX_PURGE_BATCH:
            break
    return totals[0], totals[1]


async def run_body_retention() -> int:
    """보존 기한이 지난 알림 본문을 정리한다. 실패는 다음 주기에 재시도하며 drain을 멈추지 않는다.

    일정 알림(`telegram_notifications`) 본문과 시스템 outbox(`ops_outbox`) 본문·행을 함께 정리한다.
    돌려주는 값은 일정 알림 정리 수다(시스템 outbox 수는 로그로 남긴다).
    """
    from app.db import session as db_session
    from app.services.telegram_notifications import purge_expired_bodies

    purged = 0
    try:
        for _ in range(_BODY_RETENTION_MAX_BATCHES):
            async with db_session.async_session_factory() as session:
                count = await purge_expired_bodies(session, limit=500)
            purged += count
            if count < 500:
                break
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        logger.warning("telegram notification body retention failed: %s", type(exc).__name__)
    try:
        cleared, deleted = await purge_system_outbox()
        if cleared or deleted:
            logger.info("telegram system outbox retention cleared=%s deleted=%s", cleared, deleted)
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        logger.warning("telegram system outbox retention failed: %s", type(exc).__name__)
    return purged


# 멈출 때 보내던 한 건을 기다리는 시간의 여유(전송 시한에 더한다). 결과를 DB에 적을 시간이다.
_STOP_MARGIN_SECONDS = 2.0


async def _pause(stop: asyncio.Event, seconds: float) -> None:
    """`seconds`만큼 쉰다. 멈춤 신호가 오면 바로 돌아온다."""
    with suppress(TimeoutError):
        await asyncio.wait_for(stop.wait(), timeout=seconds)


async def _drain_loop(interval: float, batch_size: int, stop: asyncio.Event) -> None:
    """멈춤 신호를 받으면 새 건을 집지 않고, 보내던 한 건의 결과까지 적은 뒤 끝낸다."""
    from app.services.telegram_notifications import drain_fair

    last_retention: float | None = None
    while not stop.is_set():
        if last_retention is None or time.monotonic() - last_retention >= (
            BODY_RETENTION_INTERVAL_SECONDS
        ):
            last_retention = time.monotonic()
            await run_body_retention()
        try:
            await sweep_legacy_outbox()
        except asyncio.CancelledError:
            raise
        except Exception:
            # 옛 표 이관이 실패해도(옛 표 삭제·권한·형식 위반 행) 새 outbox와 일정 알림 발송은 멈추지 않는다.
            logger.warning("telegram legacy outbox sweep 실패", exc_info=True)
        try:
            result = await process_system_outbox(batch_size, stopping=stop.is_set)
            # 사용자별 순번으로 한 바퀴 처리한다. 한 사용자의 backlog가 다른 사용자를 밀지 않는다.
            notified = await drain_fair(limit=batch_size, stopping=stop.is_set)
            # 어느 쪽이든 배치가 가득이면 즉시 한 번 더, 아니면 interval 대기. 시스템 outbox는 전송 한도에 걸려
            # 배치보다 적게 예약할 수 있다 — 그때는 interval 뒤 다시 본다.
            if result.claimed < send_limits(batch_size).batch and notified < batch_size:
                await _pause(stop, interval)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.warning("telegram outbox drain 실패", exc_info=True)
            await _pause(stop, interval)


@asynccontextmanager
async def telegram_outbox_worker_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """FastAPI lifespan — telegram outbox drain worker(단일 task) 시작/정리."""
    if not settings.pinvi_telegram_outbox_worker_enabled:
        yield
        return
    stop = asyncio.Event()
    task = asyncio.create_task(
        _drain_loop(
            settings.pinvi_telegram_outbox_drain_interval_seconds,
            settings.pinvi_telegram_outbox_batch_size,
            stop,
        ),
        name="telegram-outbox-drain",
    )
    app.state.telegram_outbox_worker = task
    try:
        yield
    finally:
        # 바로 취소하면 Telegram이 이미 받은 메시지의 결과를 적지 못해 같은 메시지가 다시 간다.
        stop.set()
        done, _ = await asyncio.wait(
            {task}, timeout=settings.pinvi_telegram_timeout_seconds + _STOP_MARGIN_SECONDS
        )
        if not done:
            logger.warning("telegram outbox worker가 제때 끝나지 않아 취소합니다")
            task.cancel()
        with suppress(asyncio.CancelledError):
            await task
        app.state.telegram_outbox_worker = None
