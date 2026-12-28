"""Telegram 알림 대상 CRUD + verify — `docs/integrations/telegram.md` §6. T-106.

bot token 원본은 저장하지 않는다(§1). 현 단계는 Pinvi 시스템 봇만 지원하며,
사용자는 봇을 자기 chat에 추가한 뒤 `telegram_chat_id`만 등록한다. `verify`는
시스템 봇 토큰으로 `getChat`을 호출해 chat 타입/제목 스냅샷을 채운다.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.telegram import TelegramClient, TelegramError
from app.middleware.rate_limit import rate_limit_bucket_hash
from app.models.rate_limit import RateLimitBucket
from app.models.telegram_target import TelegramTarget
from app.models.trip_telegram_target import TripTelegramTarget
from app.models.user import User

SYSTEM_TOKEN_REF = "system"  # noqa: S105 - token이 아니라 ref 이름(설정 키)
MAX_TARGETS_PER_TRIP = 3


class TelegramTargetError(Exception):
    code = "TELEGRAM_ERROR"


class TelegramTargetNotFoundError(TelegramTargetError):
    code = "RESOURCE_NOT_FOUND"


class TripTargetLimitError(TelegramTargetError):
    """trip별 연결 한도(≤3) 초과."""

    code = "MAX_TARGETS_REACHED"


class TripTargetConflictError(TelegramTargetError):
    """이미 연결된 target."""

    code = "ALREADY_LINKED"


class TelegramTargetVerifyError(TelegramTargetError):
    """verify(getChat) 실패. `telegram_code`는 client §5 분류, `status_code`는 응답용."""

    def __init__(
        self,
        message: str,
        *,
        telegram_code: str,
        status_code: int,
        retry_after: int | None = None,
    ) -> None:
        self.telegram_code = telegram_code
        self.status_code = status_code
        self.retry_after = retry_after
        super().__init__(message)


_STATUS_BY_CODE: dict[str, int] = {
    "missing_chat_id": 422,
    "invalid_chat": 422,
    "invalid_topic": 422,
    "bot_forbidden": 403,
    "rate_limited": 429,
    "network_error": 503,
    "unknown_error": 502,
}


def _verify_error(exc: TelegramError) -> TelegramTargetVerifyError:
    status_code = _STATUS_BY_CODE.get(exc.code, 502)
    return TelegramTargetVerifyError(
        f"telegram verify 실패: {exc.code}",
        telegram_code=exc.code,
        status_code=status_code,
        retry_after=exc.retry_after,
    )


async def list_targets(db: AsyncSession, *, user_id: uuid.UUID) -> Sequence[TelegramTarget]:
    rows = await db.execute(
        select(TelegramTarget)
        .where(TelegramTarget.user_id == user_id, TelegramTarget.deleted_at.is_(None))
        .order_by(TelegramTarget.is_default.desc(), TelegramTarget.created_at.desc())
    )
    return rows.scalars().all()


async def get_target(
    db: AsyncSession, *, target_id: uuid.UUID, user_id: uuid.UUID
) -> TelegramTarget:
    row = await db.scalar(
        select(TelegramTarget)
        .where(
            TelegramTarget.id == target_id,
            TelegramTarget.user_id == user_id,
            TelegramTarget.deleted_at.is_(None),
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if row is None:
        raise TelegramTargetNotFoundError("telegram target을 찾을 수 없습니다.")
    return row


async def _lock_owner(db: AsyncSession, user_id: uuid.UUID) -> None:
    # 첫 등록과 기존 대화방 선택이 동시에 들어와도 기본 대상은 하나만 둔다.
    await db.execute(select(User.user_id).where(User.user_id == user_id).with_for_update())


def _require_verified(target: TelegramTarget) -> None:
    if not target.is_enabled or not target.last_verified_at:
        raise TelegramTargetVerifyError(
            "대화방을 먼저 다시 확인해 주세요.", telegram_code="unverified", status_code=422
        )


async def select_default(
    db: AsyncSession, *, target_id: uuid.UUID, user_id: uuid.UUID
) -> TelegramTarget:
    await _lock_owner(db, user_id)
    target = await get_target(db, target_id=target_id, user_id=user_id)
    _require_verified(target)
    if not target.is_default:
        await _clear_default(db, user_id=user_id)
        target.is_default = True
        await db.flush()
    return target


def _disable_forbidden_target(target: TelegramTarget) -> None:
    # 차단 전 세대로 예약한 전송은 재검증 뒤에도 실행할 수 없다.
    target.is_enabled = False
    target.last_send_status = "failed:bot_forbidden"
    target.generation = uuid.uuid4()


async def send_test_message(
    client: TelegramClient, token: str, chat_id: str, thread_id: str | None
) -> None:
    """테스트는 고정 문구만 전송하며 사용자나 여행 정보를 포함하지 않는다."""
    try:
        await client.send_to_target(
            token,
            chat_id,
            "Pinvi 알림 연결 테스트입니다. 이 대화방에서 알림을 받을 수 있습니다.",
            thread_id=thread_id,
            parse_mode=None,
        )
    except TelegramError as exc:
        raise _verify_error(exc) from exc


async def test_delivery(
    db: AsyncSession,
    *,
    target_id: uuid.UUID,
    user_id: uuid.UUID,
    bot_token: str | None,
    client: TelegramClient,
) -> None:
    target = await get_target(db, target_id=target_id, user_id=user_id)
    _require_verified(target)
    if not bot_token:
        raise TelegramTargetVerifyError(
            "봇이 설정되지 않았습니다.", telegram_code="unavailable", status_code=503
        )
    # 같은 방의 별칭이나 앞에 0을 붙인 표기로 새 제한 버킷을 만들지 못하게 한다.
    if not re.fullmatch(r"-?[1-9][0-9]*", target.telegram_chat_id):
        raise TelegramTargetVerifyError(
            "테스트 전송에는 숫자 대화방 ID가 필요합니다.",
            telegram_code="invalid_chat",
            status_code=422,
        )
    # 계정과 대화방 각각 분당 3회. 같은 방을 다시 등록해도 제한이 유지된다.
    start = datetime.now(UTC).replace(second=0, microsecond=0)
    name = "telegram_test"
    for key in (f"user:{user_id}", f"chat:{target.telegram_chat_id}"):
        stmt = (
            insert(RateLimitBucket)
            .values(
                bucket_hash=rate_limit_bucket_hash(name, key),
                window_start=start,
                limit_name=name,
                count=1,
                expires_at=start + timedelta(minutes=2),
            )
            .on_conflict_do_update(
                index_elements=[RateLimitBucket.bucket_hash, RateLimitBucket.window_start],
                set_={"count": RateLimitBucket.count + 1},
            )
            .returning(RateLimitBucket.count)
        )
        if (await db.execute(stmt)).scalar_one() > 3:
            raise TelegramTargetVerifyError(
                "잠시 후 다시 시도해 주세요.",
                telegram_code="rate_limited",
                status_code=429,
                retry_after=60,
            )
    try:
        await send_test_message(
            client, bot_token, target.telegram_chat_id, target.telegram_message_thread_id
        )
    except TelegramTargetVerifyError as exc:
        if exc.telegram_code == "bot_forbidden":
            _disable_forbidden_target(target)
            await db.flush()
        raise


async def _clear_default(db: AsyncSession, *, user_id: uuid.UUID) -> None:
    await db.execute(
        update(TelegramTarget)
        .where(
            TelegramTarget.user_id == user_id,
            TelegramTarget.deleted_at.is_(None),
            TelegramTarget.is_default.is_(True),
        )
        .values(is_default=False)
    )


async def _apply_verify(
    target: TelegramTarget,
    *,
    bot_token: str | None,
    client: TelegramClient | None,
) -> None:
    """시스템 봇 토큰이 설정돼 있으면 getChat으로 스냅샷을 채운다. 실패는 raise."""
    if not bot_token or client is None:
        return  # dev/미설정: 미검증 상태로 둔다.
    try:
        info = await client.verify_target(bot_token, target.telegram_chat_id)
    except TelegramError as exc:
        raise _verify_error(exc) from exc
    target.telegram_chat_type = info.get("telegram_chat_type")
    target.title_snapshot = info.get("title_snapshot")
    target.generation = uuid.uuid4()
    target.last_verified_at = datetime.now(UTC)
    target.last_send_status = "ok"
    target.is_enabled = True


async def create_target(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    telegram_chat_id: str,
    telegram_label: str | None,
    telegram_message_thread_id: str | None,
    is_default: bool,
    bot_token: str | None,
    client: TelegramClient | None,
) -> TelegramTarget:
    if is_default:
        await _lock_owner(db, user_id)
        await _clear_default(db, user_id=user_id)
    target = TelegramTarget(
        user_id=user_id,
        telegram_bot_token_ref=SYSTEM_TOKEN_REF,
        telegram_chat_id=telegram_chat_id,
        telegram_label=telegram_label,
        telegram_message_thread_id=telegram_message_thread_id,
        is_default=is_default,
    )
    # 등록 시 verify(§6.1) — 실패하면 persist하지 않는다.
    await _apply_verify(target, bot_token=bot_token, client=client)
    db.add(target)
    await db.flush()
    return target


async def verify_existing(
    db: AsyncSession,
    *,
    target_id: uuid.UUID,
    user_id: uuid.UUID,
    bot_token: str | None,
    client: TelegramClient | None,
) -> TelegramTarget:
    target = await get_target(db, target_id=target_id, user_id=user_id)
    try:
        await _apply_verify(target, bot_token=bot_token, client=client)
    except TelegramTargetVerifyError as exc:
        # 재검증 실패는 기록만 하고(§5 bot_forbidden→is_enabled=false) raise.
        if exc.telegram_code == "bot_forbidden":
            _disable_forbidden_target(target)
        else:
            target.last_send_status = f"failed:{exc.telegram_code}"
        await db.flush()
        raise
    await db.flush()
    return target


async def delete_target(db: AsyncSession, *, target_id: uuid.UUID, user_id: uuid.UUID) -> None:
    target = await get_target(db, target_id=target_id, user_id=user_id)
    target.generation = uuid.uuid4()
    target.deleted_at = datetime.now(UTC)
    target.is_enabled = False
    await db.flush()


# --- trip ↔ target 연결 (§6.5/6.6) -----------------------------------------


async def list_trip_targets(
    db: AsyncSession, *, trip_id: uuid.UUID, user_id: uuid.UUID
) -> Sequence[TelegramTarget]:
    """trip에 연결된(소유자의 살아있는) target 목록."""
    rows = await db.execute(
        select(TelegramTarget)
        .join(TripTelegramTarget, TripTelegramTarget.telegram_target_id == TelegramTarget.id)
        .where(
            TripTelegramTarget.trip_id == trip_id,
            TelegramTarget.user_id == user_id,
            TelegramTarget.deleted_at.is_(None),
        )
        .order_by(TripTelegramTarget.created_at)
    )
    return rows.scalars().all()


async def link_trip_target(
    db: AsyncSession, *, trip_id: uuid.UUID, target_id: uuid.UUID, user_id: uuid.UUID
) -> TelegramTarget:
    """trip에 user 소유 target을 연결한다(≤3, 중복 금지). target 미존재 시 404."""
    target = await get_target(db, target_id=target_id, user_id=user_id)

    existing = await db.scalar(
        select(TripTelegramTarget).where(
            TripTelegramTarget.trip_id == trip_id,
            TripTelegramTarget.telegram_target_id == target_id,
        )
    )
    if existing is not None:
        raise TripTargetConflictError("이미 연결된 대상입니다.")

    count = await db.scalar(
        select(func.count())
        .select_from(TripTelegramTarget)
        .join(TelegramTarget, TelegramTarget.id == TripTelegramTarget.telegram_target_id)
        .where(TripTelegramTarget.trip_id == trip_id, TelegramTarget.deleted_at.is_(None))
    )
    if (count or 0) >= MAX_TARGETS_PER_TRIP:
        raise TripTargetLimitError("여행당 최대 3개 대상까지 연결할 수 있습니다.")

    db.add(TripTelegramTarget(trip_id=trip_id, telegram_target_id=target_id))
    await db.flush()
    return target


async def unlink_trip_target(db: AsyncSession, *, trip_id: uuid.UUID, target_id: uuid.UUID) -> None:
    """trip↔target 연결을 해제한다(연결 row 없으면 404). target 자체는 삭제하지 않음."""
    link = await db.scalar(
        select(TripTelegramTarget).where(
            TripTelegramTarget.trip_id == trip_id,
            TripTelegramTarget.telegram_target_id == target_id,
        )
    )
    if link is None:
        raise TelegramTargetNotFoundError("연결을 찾을 수 없습니다.")
    await db.delete(link)
    await db.flush()
