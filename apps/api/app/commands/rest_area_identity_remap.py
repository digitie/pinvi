"""Map 휴게소 정체 변화(Map ADR-136) 뒤 PinVi 여행·추천 POI를 새 휴게소 Feature로 옮긴다.

Map runbook(``docs/etl/rest-area-fuel-link.md`` §5) 4a(큐레이션 항목 옮기기) 뒤에 돈다. 입력은 Map이 낸
짝 파일이다(형식·만드는 법 ``docs/runbooks/rest-area-identity-remap.md``).

    python -m app.commands.rest_area_identity_remap --pairs pairs.json             # dry-run(기본)
    python -m app.commands.rest_area_identity_remap --pairs pairs.json --apply \\
        --expect-pairs 215 --expect-ambiguous 0 --expect-sha256 <dry-run의 sha256> \\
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


def check_expectations(args: argparse.Namespace, pairs: RestAreaPairs) -> str | None:
    """적용을 운영자가 검토한 파일에 묶는다 — 어긋나면 멈춤 사유, 맞으면 None(DB에 닿기 전에 본다)."""
    if args.expect_pairs is not None and len(pairs.pairs) != args.expect_pairs:
        return f"짝 수 {len(pairs.pairs)} != --expect-pairs {args.expect_pairs}"
    if args.expect_ambiguous is not None and len(pairs.ambiguous) != args.expect_ambiguous:
        return f"모호 수 {len(pairs.ambiguous)} != --expect-ambiguous {args.expect_ambiguous}"
    if args.expect_sha256 is not None and pairs.sha256 != args.expect_sha256.strip().lower():
        return f"짝 파일 sha256 {pairs.sha256} != --expect-sha256 {args.expect_sha256}"
    return None


async def _run(args: argparse.Namespace, pairs: RestAreaPairs) -> int:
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
        help="Map 적재 로그의 짝 수(운영 215). 다르면 아무것도 하지 않고 멈춘다. --apply에는 필수.",
    )
    parser.add_argument(
        "--expect-ambiguous",
        type=int,
        help="Map 적재 로그의 모호 수(운영 0). 다르면 멈춘다. --apply에는 필수 — 모호를 알고 적용한다.",
    )
    parser.add_argument(
        "--expect-sha256",
        help="dry-run이 출력한 짝 파일 sha256. --apply에는 필수 — 검토한 그 파일에만 적용한다.",
    )
    args = parser.parse_args(argv)
    if args.apply and (args.actor_user_id is None or not args.access_reason):
        parser.error("--apply에는 --actor-user-id와 --access-reason이 필요합니다.")
    if args.apply and (
        args.expect_pairs is None or args.expect_ambiguous is None or args.expect_sha256 is None
    ):
        parser.error(
            "--apply에는 --expect-pairs·--expect-ambiguous·--expect-sha256이 필요합니다"
            "(dry-run에서 검토한 값)."
        )
    try:
        pairs = parse_rest_area_pairs(Path(args.pairs).read_bytes())
        # dry-run 출력의 sha256을 --apply --expect-sha256으로 넘긴다.
        print(
            f"pairs sha256={pairs.sha256} pairs={len(pairs.pairs)} "
            f"ambiguous={len(pairs.ambiguous)}",
            file=sys.stderr,
        )
        mismatch = check_expectations(args, pairs)
        if mismatch is not None:
            print(f"멈춤: {mismatch} — 아무것도 하지 않았다.", file=sys.stderr)
            return 2
        return asyncio.run(_run(args, pairs))
    except (RestAreaPairsFileError, RestAreaRemapActorError) as exc:
        print(f"멈춤: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
