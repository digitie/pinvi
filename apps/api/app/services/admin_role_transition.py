"""일반 계정에 남은 관리자 권한을 빼고 되돌린다 — `docs/architecture/admin-login.md` §5.

새 버전은 이 권한을 읽지 않는다. 이전 버전으로 되돌릴 길을 닫는 일이라, 새 관리자 계정으로 로그인한 기록이 있는
관리자의 이름으로만 한다. 뺀 권한은 작업 기록에 남고 되돌릴 때 그 기록을 읽는다. commit하지 않는다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import any_, literal, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import PRIVILEGED_ROLES
from app.models.admin_account import AdminAccount, AdminAuthEvent
from app.models.audit import AdminAuditLog
from app.models.user import User
from app.services.admin_audit import append_admin_audit
from app.services.auth_session import revoke_active_user_sessions

REVOKE_ACTION = "user.legacy_roles_revoke"
RESTORE_ACTION = "user.legacy_roles_restore"
_REASON = "관리자 로그인 분리(ADR-089)"


class AdminRoleTransitionError(Exception):
    pass


@dataclass(frozen=True, slots=True)
class RoleChange:
    user: User
    before: list[str]
    after: list[str]


async def _actor(db: AsyncSession, username: str) -> AdminAccount:
    actor = await db.scalar(
        select(AdminAccount).where(
            AdminAccount.legacy.is_(False),
            AdminAccount.active.is_(True),
            AdminAccount.username == username,
        )
    )
    if actor is None or "admin" not in actor.roles:
        raise AdminRoleTransitionError("켜져 있고 admin 권한이 있는 관리자 계정이 아닙니다.")
    logged_in = await db.scalar(
        select(AdminAuthEvent.event_id)
        .where(
            AdminAuthEvent.admin_id == actor.admin_id,
            AdminAuthEvent.event_type == "login",
            AdminAuthEvent.outcome == "succeeded",
        )
        .limit(1)
    )
    if logged_in is None:
        raise AdminRoleTransitionError(
            "이 관리자 계정으로 로그인한 기록이 없습니다. 관리 화면에 먼저 로그인해 주세요."
        )
    return actor


async def plan_revoke(db: AsyncSession) -> list[RoleChange]:
    users = await db.scalars(
        select(User)
        .where(or_(*(literal(role) == any_(User.roles) for role in sorted(PRIVILEGED_ROLES))))
        .order_by(User.user_id)
        .with_for_update()
    )
    return [
        RoleChange(
            user=user,
            before=list(user.roles),
            after=[role for role in user.roles if role not in PRIVILEGED_ROLES] or ["user"],
        )
        for user in users
    ]


async def plan_restore(db: AsyncSession) -> list[RoleChange]:
    latest = await db.scalars(
        select(AdminAuditLog)
        .where(AdminAuditLog.action.in_((REVOKE_ACTION, RESTORE_ACTION)))
        .distinct(AdminAuditLog.resource_id)
        .order_by(AdminAuditLog.resource_id, AdminAuditLog.log_id.desc())
    )
    changes = []
    for row in latest:
        if row.action != REVOKE_ACTION or row.resource_id is None:
            continue
        user = await db.scalar(
            select(User).where(User.user_id == uuid.UUID(row.resource_id)).with_for_update()
        )
        removed = [
            role for role in (row.before_state or {}).get("roles", []) if role in PRIVILEGED_ROLES
        ]
        # 그 사이에 탈퇴한 사용자에게는 돌려주지 않는다.
        if user is None or user.deleted_at is not None or user.status != "active" or not removed:
            continue
        after = [*user.roles, *(role for role in removed if role not in user.roles)]
        changes.append(RoleChange(user=user, before=list(user.roles), after=after))
    return changes


async def apply_changes(
    db: AsyncSession, changes: list[RoleChange], *, action: str, username: str
) -> None:
    actor = await _actor(db, username)
    request_id = uuid.uuid4()
    for change in changes:
        change.user.roles = change.after
        # 토큰에는 역할이 없지만 이미 연 세션은 옛 권한으로 열었다. 다시 로그인하게 한다.
        change.user.access_token_version = (change.user.access_token_version or 0) + 1
        await revoke_active_user_sessions(db, user_id=change.user.user_id)
        await append_admin_audit(
            db,
            actor_user_id=actor.admin_id,
            action=action,
            resource_type="user",
            resource_id=str(change.user.user_id),
            before_state={"roles": change.before},
            after_state={"roles": change.after},
            access_reason=_REASON,
            target_pii_fields=None,
            ip_hash_input="",
            user_agent=None,
            request_id=request_id,
        )
