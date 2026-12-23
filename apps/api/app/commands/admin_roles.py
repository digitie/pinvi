"""일반 계정에 남은 관리자 권한을 빼고 되돌리는 명령 — `docs/architecture/admin-login.md` §5."""

from __future__ import annotations

import argparse
import asyncio
from collections.abc import Sequence

from app.db import session as db_session
from app.services.admin_role_transition import (
    RESTORE_ACTION,
    REVOKE_ACTION,
    AdminRoleTransitionError,
    apply_changes,
    plan_restore,
    plan_revoke,
)


async def _run(args: argparse.Namespace) -> None:
    revoke = args.command == "revoke-legacy"
    try:
        async with db_session.async_session_factory() as db:
            changes = await (plan_revoke(db) if revoke else plan_restore(db))
            print(f"바꿀 계정: {len(changes)}개")
            if not args.confirm:
                print("바꾸지 않았습니다. 바꾸려면 --confirm을 붙여 주세요.")
                return
            await apply_changes(
                db, changes, action=REVOKE_ACTION if revoke else RESTORE_ACTION, username=args.by
            )
            await db.commit()
            print(f"바꾼 계정: {len(changes)}개")
    finally:
        await db_session.engine.dispose()


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        prog="pinvi-admin-roles", description="일반 계정에 남은 관리자 권한을 빼거나 되돌린다."
    )
    parser.add_argument("command", choices=("revoke-legacy", "restore-legacy"))
    parser.add_argument("--by", required=True, help="작업하는 관리자의 아이디(관리 화면 계정)")
    parser.add_argument("--confirm", action="store_true", help="실제로 바꾼다")
    try:
        asyncio.run(_run(parser.parse_args(argv)))
    except AdminRoleTransitionError as exc:
        raise SystemExit(str(exc)) from None


if __name__ == "__main__":
    main()
