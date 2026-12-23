"""관리자 계정 목록 맞추기와 로그인 기록 — `docs/architecture/admin-login.md` §4.

계정의 정본은 관리 화면 웹의 저장소다. 여기에서는 웹이 보낸 목록에 `app.admin_accounts`를 맞춘다. 분리 전의
관리자(`legacy`)는 건드리지 않는다. mutate 함수는 commit하지 않는다.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime, timedelta

from sqlalchemy import func, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.ip_hash import client_ip_hash
from app.models.admin_account import AdminAccount, AdminAuthEvent
from app.schemas.admin_accounts import AdminAccountEntry, AdminAuthEventCreate

#: 이만큼까지 오래된 목록은 늦게 도착한 것으로 보고 거절한다. 더 오래됐으면 서버 시계가 되돌아간 것으로 보고
#: 받는다. 그러지 않으면 시계가 따라잡을 때까지 아무도 로그인하지 못한다.
STALE_WINDOW = timedelta(seconds=60)


class AdminAccountsStaleError(Exception):
    code = "ADMIN_ACCOUNTS_STALE"


class AdminAccountsConflictError(Exception):
    code = "ADMIN_ACCOUNTS_CONFLICT"


async def sync_admin_accounts(
    db: AsyncSession, *, accounts: Sequence[AdminAccountEntry], listed_at: datetime
) -> None:
    await db.execute(text("SELECT pg_advisory_xact_lock(hashtext('pinvi-admin-accounts'))"))
    latest = await db.scalar(
        select(func.max(AdminAccount.synced_at)).where(AdminAccount.legacy.is_(False))
    )
    if latest is not None and timedelta(0) < latest - listed_at <= STALE_WINDOW:
        raise AdminAccountsStaleError("더 새로운 계정 목록을 이미 받았습니다.")

    rows = [
        {
            "admin_id": account.id,
            "username": account.username,
            "roles": list(account.roles),
            "active": account.active,
            "legacy": False,
            "synced_at": listed_at,
        }
        for account in accounts
    ]
    statement = insert(AdminAccount).values(rows)
    written = await db.scalars(
        statement.on_conflict_do_update(
            index_elements=[AdminAccount.admin_id],
            set_={
                name: statement.excluded[name]
                for name in ("username", "roles", "active", "synced_at")
            },
            where=AdminAccount.legacy.is_(False),
        ).returning(AdminAccount.admin_id)
    )
    if len(written.all()) != len(rows):
        raise AdminAccountsConflictError("분리 전의 관리자와 ID가 같은 계정이 있습니다.")
    # 작업 기록이 가리키므로 지우지 않고 끈다.
    await db.execute(
        update(AdminAccount)
        .where(
            AdminAccount.legacy.is_(False),
            AdminAccount.active.is_(True),
            AdminAccount.admin_id.not_in([account.id for account in accounts]),
        )
        .values(active=False)
        .execution_options(synchronize_session=False)
    )


async def record_admin_auth_event(db: AsyncSession, *, event: AdminAuthEventCreate) -> None:
    admin_id = None
    if event.attempted_username:
        # 저장소를 새로 만든 적이 있으면 이름이 같은 꺼진 줄이 있을 수 있다.
        admin_id = await db.scalar(
            select(AdminAccount.admin_id)
            .where(
                AdminAccount.legacy.is_(False), AdminAccount.username == event.attempted_username
            )
            .order_by(AdminAccount.active.desc(), AdminAccount.synced_at.desc())
            .limit(1)
        )
    db.add(
        AdminAuthEvent(
            event_type=event.event_type,
            outcome=event.outcome,
            reason=event.reason,
            username=event.attempted_username,
            admin_id=admin_id,
            ip_hash=client_ip_hash(event.client_ip) if event.client_ip else None,
            user_agent=event.user_agent,
        )
    )
    await db.flush()


async def list_admin_auth_events(db: AsyncSession, *, limit: int) -> list[AdminAuthEvent]:
    return list(
        await db.scalars(
            select(AdminAuthEvent)
            .order_by(AdminAuthEvent.occurred_at.desc(), AdminAuthEvent.event_id.desc())
            .limit(limit)
        )
    )
