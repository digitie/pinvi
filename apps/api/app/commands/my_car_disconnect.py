"""내 차 연결을 여럿 끊는 명령 — `docs/integrations/my-car.md`의 "연결을 끊는 명령"."""

from __future__ import annotations

import argparse
import asyncio
from collections.abc import Sequence

from app.db import session as db_session
from app.middleware.api_call_logging import close_api_call_logs
from app.services.my_car import connected_users, disconnect_users


async def _run(*, only_not_allowed: bool, confirm: bool) -> int:
    """현대자동차의 토큰을 지우지 못한 연결 수."""
    try:
        async with db_session.async_session_factory() as db:
            users = await connected_users(db, only_not_allowed=only_not_allowed)
            if not confirm:
                print(f"연결이나 연결 시도가 있는 계정: {len(users)}개")
                print("끊지 않았습니다. 끊으려면 --confirm을 붙여 주세요.")
                return 0
            count, left = await disconnect_users(db, users)
            print(f"지운 연결: {count}개")
            return left
    finally:
        await close_api_call_logs()
        await db_session.engine.dispose()


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        prog="pinvi-my-car-disconnect",
        description="내 차 연결을 끊고 차 정보를 지운다.",
        allow_abbrev=False,
    )
    who = parser.add_mutually_exclusive_group(required=True)
    who.add_argument("--all", action="store_true", help="모든 계정")
    who.add_argument(
        "--not-allowed", action="store_true", help="허용 목록에 없는 계정(목록이 비면 모든 계정)"
    )
    parser.add_argument("--confirm", action="store_true", help="실제로 끊는다")
    args = parser.parse_args(argv)
    left = asyncio.run(_run(only_not_allowed=args.not_allowed, confirm=args.confirm))
    if left:
        raise SystemExit(
            f"현대자동차의 토큰을 지우지 못한 연결: {left}개. 우리 쪽 정보는 모두 지웠습니다."
        )


if __name__ == "__main__":
    main()
