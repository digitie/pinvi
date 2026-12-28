"""동행 참여 처리. 모든 쓰기는 이메일 초대·탈퇴와 같은 여행 행부터 잠근다."""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from kortravelcommon.hash_chain import sha256_hex
from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import generate_opaque_token
from app.models.companion import TripCompanion
from app.models.trip import Trip
from app.models.trip_join import TripJoinInvite, TripJoinRequest
from app.models.user import User
from app.schemas.trip_join import (
    InviteRole,
    InviteStatus,
    JoinInvite,
    JoinInviteCreated,
    JoinInviteInput,
    JoinInvites,
    JoinPreview,
    JoinRequest,
)
from app.services.push_outbox import enqueue_system
from app.services.realtime_broker import realtime_broker
from app.services.telegram_outbox import enqueue_user_notification


def _email_hash(token: str, email: str) -> str:
    # DB에 없는 초대 원문으로 링크마다 다르게 바인딩한다.
    return sha256_hex(f"{token}:{email.strip().lower()}")


async def _trip(
    db: AsyncSession, trip_id: uuid.UUID, *, lock: bool, owner: uuid.UUID | None = None
) -> Trip:
    stmt = select(Trip).where(Trip.trip_id == trip_id, Trip.deleted_at.is_(None))
    if lock:
        stmt = stmt.with_for_update()
    trip = await db.scalar(stmt)
    if trip is None:
        raise HTTPException(404, "여행 또는 초대를 찾을 수 없습니다.")
    if owner is not None and trip.owner_user_id != owner:
        raise HTTPException(403, "여행 소유자만 초대를 관리할 수 있습니다.")
    return trip


async def create_invite(
    db: AsyncSession, trip_id: uuid.UUID, actor: uuid.UUID, body: JoinInviteInput
) -> JoinInviteCreated:
    await _trip(db, trip_id, lock=True, owner=actor)
    token = generate_opaque_token(32)
    invite = TripJoinInvite(
        trip_id=trip_id,
        created_by_user_id=actor,
        role=body.role,
        mode=body.mode,
        max_uses=body.max_uses,
        token_hash=sha256_hex(token),
        email_hash=_email_hash(token, body.email) if body.email else None,
        expires_at=datetime.now(UTC) + timedelta(days=body.expires_in_days),
    )
    db.add(invite)
    await db.commit()
    return JoinInviteCreated(
        **JoinInvite.model_validate(invite).model_dump(),
        url=f"{settings.pinvi_web_base_url.rstrip('/')}/join/{trip_id}/{token}",
    )


async def list_invites(db: AsyncSession, trip_id: uuid.UUID, actor: uuid.UUID) -> JoinInvites:
    await _trip(db, trip_id, lock=False, owner=actor)
    scope = (TripJoinInvite.trip_id == trip_id, TripJoinInvite.created_by_user_id == actor)
    invites = await db.scalars(
        select(TripJoinInvite).where(*scope).order_by(TripJoinInvite.created_at.desc())
    )
    rows = await db.execute(
        select(TripJoinRequest, TripJoinInvite, User.nickname, TripCompanion)
        .join(TripJoinInvite, TripJoinInvite.invite_id == TripJoinRequest.invite_id)
        .join(User, User.user_id == TripJoinRequest.user_id)
        .outerjoin(
            TripCompanion,
            and_(
                TripCompanion.trip_id == trip_id,
                TripCompanion.joined_at.is_(None),
                TripCompanion.user_id.is_(None),
                func.lower(TripCompanion.invited_email) == func.lower(User.email),
            ),
        )
        .where(
            *scope,
            TripJoinInvite.revoked_at.is_(None),
            TripJoinInvite.expires_at > datetime.now(UTC),
            TripJoinInvite.used_count < TripJoinInvite.max_uses,
            TripJoinRequest.status == "pending",
            User.is_active.is_(True),
            User.deleted_at.is_(None),
            User.email_verified_at.is_not(None),
            User.status == "active",
            User.user_id != actor,
            ~select(TripCompanion.companion_id)
            .correlate(User)
            .where(
                TripCompanion.trip_id == trip_id,
                TripCompanion.user_id == User.user_id,
                TripCompanion.joined_at.is_not(None),
            )
            .exists(),
        )
        .order_by(TripJoinRequest.created_at)
    )
    return JoinInvites(
        invites=[JoinInvite.model_validate(i) for i in invites],
        requests=[
            JoinRequest(
                request_id=r.request_id,
                invite_id=r.invite_id,
                nickname=nickname or "여행자",
                role=_role(invite, pending),
                created_at=r.created_at,
            )
            for r, invite, nickname, pending in rows
        ],
    )


async def _cancel_pending(db: AsyncSession, invite: TripJoinInvite) -> None:
    await db.execute(
        update(TripJoinRequest)
        .where(TripJoinRequest.invite_id == invite.invite_id, TripJoinRequest.status == "pending")
        .values(status="cancelled", resolved_at=datetime.now(UTC))
    )


async def revoke_invite(
    db: AsyncSession, trip_id: uuid.UUID, actor: uuid.UUID, invite_id: uuid.UUID
) -> None:
    await _trip(db, trip_id, lock=True, owner=actor)
    invite = await db.scalar(
        select(TripJoinInvite).where(
            TripJoinInvite.trip_id == trip_id,
            TripJoinInvite.invite_id == invite_id,
            TripJoinInvite.created_by_user_id == actor,
        )
    )
    if invite is None:
        raise HTTPException(404, "초대를 찾을 수 없습니다.")
    if invite.revoked_at is None:
        invite.revoked_at = datetime.now(UTC)
        await _cancel_pending(db, invite)
        await db.commit()


def _require_live(invite: TripJoinInvite | None) -> TripJoinInvite:
    if invite is None or invite.revoked_at is not None or invite.expires_at <= datetime.now(UTC):
        raise HTTPException(404, "사용할 수 없는 초대입니다.")
    return invite


async def _by_token(
    db: AsyncSession, trip_id: uuid.UUID, token: str, *, lock: bool
) -> tuple[Trip, TripJoinInvite]:
    trip = await _trip(db, trip_id, lock=lock)
    invite = await db.scalar(
        select(TripJoinInvite).where(
            TripJoinInvite.trip_id == trip_id,
            TripJoinInvite.token_hash == sha256_hex(token),
            TripJoinInvite.created_by_user_id == trip.owner_user_id,
        )
    )
    return trip, _require_live(invite)


async def _account(db: AsyncSession, user_id: uuid.UUID, *, lock: bool) -> User:
    stmt = select(User).where(
        User.user_id == user_id,
        User.is_active.is_(True),
        User.deleted_at.is_(None),
        User.status == "active",
    )
    if lock:
        stmt = stmt.with_for_update(read=True)
    user = await db.scalar(stmt.execution_options(populate_existing=True))
    if user is None:
        raise HTTPException(403, "참여할 수 없는 계정입니다.")
    return user


async def _companion(db: AsyncSession, trip: Trip, user: User) -> TripCompanion | None:
    # 다른 사용자의 가입 행은 이메일이 같아도 연결하지 않는다.
    return await db.scalar(
        select(TripCompanion)
        .where(
            TripCompanion.trip_id == trip.trip_id,
            or_(
                TripCompanion.user_id == user.user_id,
                and_(
                    TripCompanion.user_id.is_(None),
                    TripCompanion.joined_at.is_(None),
                    func.lower(TripCompanion.invited_email) == user.email.strip().lower(),
                ),
            ),
        )
        .order_by(TripCompanion.user_id.is_not(None).desc())
        .limit(1)
    )


def _role(invite: TripJoinInvite, member: TripCompanion | None) -> InviteRole:
    if member is not None:
        if member.joined_at is not None:
            return "viewer" if member.role == "viewer" else "editor"
        if member.role == "viewer":
            return "viewer"
    return invite.role


async def _state(
    db: AsyncSession,
    trip: Trip,
    invite: TripJoinInvite,
    token: str,
    user: User | None,
    member: TripCompanion | None,
) -> InviteStatus:
    if user is not None:
        if user.user_id == trip.owner_user_id:
            return "owner"
        if member is not None and member.joined_at is not None:
            return "joined"
        if user.email_verified_at is None or (
            invite.email_hash is not None and invite.email_hash != _email_hash(token, user.email)
        ):
            return "wrong_account"
        state = await db.scalar(
            select(TripJoinRequest.status).where(
                TripJoinRequest.invite_id == invite.invite_id,
                TripJoinRequest.user_id == user.user_id,
                TripJoinRequest.status.in_(("pending", "declined")),
            )
        )
        if state == "declined":
            return "declined"
        if state == "pending" and invite.used_count < invite.max_uses:
            return "pending"
    return "full" if invite.used_count >= invite.max_uses else "available"


async def _admit(
    db: AsyncSession,
    trip: Trip,
    invite: TripJoinInvite,
    user: User,
    member: TripCompanion | None,
    request: TripJoinRequest,
    actor: uuid.UUID,
) -> None:
    # 승인 시점의 계정과 잔여 인원으로 판정한다. 이미 참여한 계정의 역할은 그대로 둔다.
    _require_live(invite)
    if user.email_verified_at is None or user.user_id == trip.owner_user_id:
        raise HTTPException(403, "참여할 수 없는 계정입니다.")
    if invite.used_count >= invite.max_uses or (member and member.joined_at is not None):
        raise HTTPException(409, "인원이 마감되었거나 이미 참여한 계정입니다.")
    now = datetime.now(UTC)
    role = _role(invite, member)
    if member is None:
        member = TripCompanion(trip_id=trip.trip_id, invited_at=now)
        db.add(member)
    member.user_id = user.user_id
    member.invited_email = None
    member.invited_nickname = user.nickname
    member.joined_at = now
    member.joined_by_link = True
    member.role = role
    invite.used_count += 1
    request.status = "approved"
    request.resolved_at = now
    db.add(request)
    await db.flush()
    # 다른 링크에 남은 대기 요청으로 탈퇴 후 재등록되지 않게 한다.
    await db.execute(
        update(TripJoinRequest)
        .where(
            TripJoinRequest.status == "pending",
            TripJoinRequest.user_id == user.user_id,
            TripJoinRequest.invite_id.in_(
                select(TripJoinInvite.invite_id).where(TripJoinInvite.trip_id == trip.trip_id)
            ),
        )
        .values(status="cancelled", resolved_at=now)
    )
    if invite.used_count == invite.max_uses:
        await _cancel_pending(db, invite)
    await db.commit()
    realtime_broker.publish_event_nowait(
        trip_id=trip.trip_id,
        event_type="trip.member_changed",
        actor_user_id=actor,
        payload={"action": "added", "companion_id": str(member.companion_id)},
    )


async def preview_or_join(
    db: AsyncSession, trip_id: uuid.UUID, token: str, actor: uuid.UUID | None, *, join: bool
) -> JoinPreview:
    trip, invite = await _by_token(db, trip_id, token, lock=join)
    user = await _account(db, actor, lock=join) if actor else None
    member = await _companion(db, trip, user) if user else None
    status = await _state(db, trip, invite, token, user, member)
    if join:
        if user is None or status in ("wrong_account", "declined"):
            raise HTTPException(403, "이 계정으로 참여할 수 없는 초대입니다.")
        if status == "full":
            raise HTTPException(409, "초대 인원이 마감되었습니다.")
        if status == "available":
            request = TripJoinRequest(
                invite_id=invite.invite_id, user_id=user.user_id, status="pending"
            )
            if invite.mode == "group":
                db.add(request)
                await db.commit()
                status = "pending"
            else:
                await _admit(db, trip, invite, user, member, request, user.user_id)
                status = "joined"
    return JoinPreview(
        trip_id=trip.trip_id,
        title=trip.title,
        start_date=trip.start_date,
        end_date=trip.end_date,
        role=_role(invite, member),
        mode=invite.mode,
        status=status,
        email_bound=invite.email_bound,
        expires_at=invite.expires_at,
    )


async def decide_request(
    db: AsyncSession, trip_id: uuid.UUID, actor: uuid.UUID, request_id: uuid.UUID, *, approve: bool
) -> None:
    trip = await _trip(db, trip_id, lock=True, owner=actor)
    row = (
        await db.execute(
            select(TripJoinRequest, TripJoinInvite)
            .join(TripJoinInvite, TripJoinInvite.invite_id == TripJoinRequest.invite_id)
            .where(
                TripJoinRequest.request_id == request_id,
                TripJoinInvite.trip_id == trip_id,
                TripJoinInvite.created_by_user_id == actor,
                TripJoinInvite.mode == "group",
            )
        )
    ).one_or_none()
    if row is None:
        raise HTTPException(404, "참여 요청을 찾을 수 없습니다.")
    request, invite = row
    _require_live(invite)
    if request.status != "pending":
        raise HTTPException(409, "이미 처리된 요청입니다.")
    await enqueue_system(
        db,
        user_id=request.user_id,
        category="trip_join_approved" if approve else "trip_join_declined",
        source_id=request_id,
        trip=trip,
    )
    await enqueue_user_notification(
        db,
        category="trip_join_approved" if approve else "trip_join_declined",
        user_id=request.user_id,
        text=f"[{trip.title}] 여행 동행 참여 요청이 {'승인' if approve else '거절'}되었습니다.",
    )
    if not approve:
        request.status = "declined"
        request.resolved_at = datetime.now(UTC)
        await db.commit()
        return
    user = await _account(db, request.user_id, lock=True)
    member = await _companion(db, trip, user)
    await _admit(db, trip, invite, user, member, request, actor)


async def decline_join(db: AsyncSession, trip_id: uuid.UUID, token: str, actor: uuid.UUID) -> None:
    trip, invite = await _by_token(db, trip_id, token, lock=True)
    if invite.mode == "group":
        cancelled = await db.scalar(
            update(TripJoinRequest)
            .where(
                TripJoinRequest.invite_id == invite.invite_id,
                TripJoinRequest.user_id == actor,
                TripJoinRequest.status == "pending",
            )
            .values(status="cancelled", resolved_at=datetime.now(UTC))
            .returning(TripJoinRequest.request_id)
        )
        if cancelled is None:
            raise HTTPException(409, "취소할 대기 요청이 없습니다. 참여 상태를 다시 확인해 주세요.")
    elif invite.email_hash is not None:
        user = await _account(db, actor, lock=True)
        status = await _state(db, trip, invite, token, user, await _companion(db, trip, user))
        if status == "wrong_account":
            raise HTTPException(403, "초대받은 이메일을 인증한 계정으로 로그인해 주세요.")
        if status == "available":
            db.add(
                TripJoinRequest(
                    invite_id=invite.invite_id,
                    user_id=actor,
                    status="declined",
                    resolved_at=datetime.now(UTC),
                )
            )
    await db.commit()
