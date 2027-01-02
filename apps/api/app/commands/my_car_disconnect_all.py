"""내 차 연결을 모두 끊는 명령 — `docs/integrations/my-car.md`의 "암호화 키 바꾸기"."""

from __future__ import annotations

import argparse
import asyncio
from collections.abc import Sequence

from app.db import session as db_session
from app.middleware.api_call_logging import close_api_call_logs
from app.services.my_car import count_connections, disconnect_all


async def _run(*, confirm: bool) -> int:
    """현대자동차의 토큰을 지우지 못한 연결 수."""
    try:
        async with db_session.async_session_factory() as db:
            if not confirm:
                print(f"끊을 연결: {await count_connections(db)}개")
                print("끊지 않았습니다. 끊으려면 --confirm을 붙여 주세요.")
                return 0
            count, left = await disconnect_all(db)
            print(f"지운 연결: {count}개")
            return left
    finally:
        await close_api_call_logs()
        await db_session.engine.dispose()


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        prog="pinvi-my-car-disconnect-all",
        description="모든 사용자의 내 차 연결을 끊고 차 정보를 지운다.",
        allow_abbrev=False,
    )
    parser.add_argument("--confirm", action="store_true", help="실제로 끊는다")
    left = asyncio.run(_run(confirm=parser.parse_args(argv).confirm))
    if left:
        raise SystemExit(
            f"현대자동차의 토큰을 지우지 못한 연결: {left}개. 우리 쪽 정보는 모두 지웠습니다."
        )


if __name__ == "__main__":
    main()
