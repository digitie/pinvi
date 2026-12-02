"""Map 휴게소 정체 변화(Map ADR-136) 뒤 PinVi 여행·추천 POI를 새 휴게소 Feature로 옮긴다.

Map runbook(``docs/etl/rest-area-fuel-link.md`` §5) 4a(큐레이션 항목 옮기기) 뒤에 돈다. 입력은 Map이 낸
짝 파일이다(형식·만드는 법 ``docs/runbooks/rest-area-identity-remap.md``).

    python -m app.commands.rest_area_identity_remap --pairs pairs.json             # dry-run(기본)
    python -m app.commands.rest_area_identity_remap --pairs pairs.json --apply \\
        --actor-user-id <admin uuid> --access-reason "T-REST-AREA-IDENTITY PinVi POI 재매핑"

dry-run은 같은 잠금·분류를 거친 뒤 rollback한다. 출력은 JSON 한 개다.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import uuid
from pathlib import Path

from app.db import session as db_session
from app.services.rest_area_identity_remap import (
    RestAreaPairs,
    RestAreaPairsFileError,
    RestAreaRemapActorError,
    parse_rest_area_pairs,
    run_rest_area_identity_remap,
)


async def _run(args: argparse.Namespace, pairs: RestAreaPairs) -> int:
    if args.expect_pairs is not None and len(pairs.pairs) != args.expect_pairs:
        print(
            f"짝 수 {len(pairs.pairs)} != --expect-pairs {args.expect_pairs} — 멈춘다.",
            file=sys.stderr,
        )
        return 2
    try:
        async with db_session.async_session_factory() as session:
            report = await run_rest_area_identity_remap(
                session,
                pairs,
                apply=args.apply,
                actor_user_id=args.actor_user_id,
                access_reason=args.access_reason,
            )
            if args.apply:
                await session.commit()
            else:
                await session.rollback()
    finally:
        await db_session.engine.dispose()
    print(json.dumps(report.as_dict(), ensure_ascii=False, indent=2, sort_keys=True))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Map 휴게소 옛→새 UUID 짝 파일로 PinVi POI 참조를 옮긴다(기본 dry-run)."
    )
    parser.add_argument("--pairs", required=True, help="Map이 낸 짝 파일(JSON) 경로")
    parser.add_argument("--apply", action="store_true", help="실제로 쓴다(없으면 dry-run)")
    parser.add_argument("--actor-user-id", type=uuid.UUID, help="감사 기록 행위자(활성 admin)")
    parser.add_argument("--access-reason", help="감사 기록 사유")
    parser.add_argument(
        "--expect-pairs",
        type=int,
        help="Map 적재 로그의 짝 수(운영 215). 다르면 아무것도 하지 않고 멈춘다.",
    )
    args = parser.parse_args(argv)
    if args.apply and (args.actor_user_id is None or not args.access_reason):
        parser.error("--apply에는 --actor-user-id와 --access-reason이 필요합니다.")
    try:
        pairs = parse_rest_area_pairs(Path(args.pairs).read_bytes())
        return asyncio.run(_run(args, pairs))
    except (RestAreaPairsFileError, RestAreaRemapActorError) as exc:
        print(f"멈춤: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
