"""Map이 중복 장소를 합친 뒤 PinVi 여행과 추천 여행의 장소 참조를 옮기거나 되돌린다.

    python -m app.commands.feature_merge_remap --pairs pairs.json            # 미리보기(기본)
    python -m app.commands.feature_merge_remap --pairs pairs.json --apply \\
        --expect-pairs <짝 수> --expect-sha256 <pairs_sha256> \\
        --actor-user-id <관리자 UUID> --access-reason "<사유>"
    python -m app.commands.feature_merge_remap --rollback <request_id>       # 되돌리기 미리보기
    python -m app.commands.feature_merge_remap --rollback <request_id> --apply \\
        --expect-rows <recorded_rows> --actor-user-id <관리자 UUID> --access-reason "<사유>"

모두 한 transaction이다. 출력은 JSON 한 개이고, 멈추면 종료 코드 2이며 아무것도 바꾸지 않는다.
되돌릴 항목이 하나도 없으면 JSON을 낸 뒤 까닭을 알리고 종료 코드 3으로 끝난다.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import uuid
from pathlib import Path
from typing import Any

from app.db import session as db_session
from app.services.feature_merge_remap import (
    MERGE_PROFILE,
    parse_merge_pairs,
    rollback_merge_remap,
)
from app.services.rest_area_identity_remap import (
    RestAreaPairs,
    RestAreaPairsFileError,
    RestAreaRemapActorError,
    run_rest_area_identity_remap,
)


class ExpectationError(ValueError):
    """검토한 값과 다르다."""


def nothing_to_roll_back(result: dict[str, Any]) -> str | None:
    """되돌릴 항목이 하나도 없을 때의 안내. 있으면 ``None``."""
    if result["restorable"] or result["edited"]:
        return None
    if result["already_restored"] == result["recorded_rows"]:
        return "되돌릴 것이 없습니다: 모두 이미 앞 값입니다."
    return (
        "되돌릴 것이 없습니다: 다른 장소로 바뀌었거나 지운 항목뿐입니다. "
        "이어서 옮긴 실행이 있으면 나중 것부터 되돌리세요."
    )


async def _run(args: argparse.Namespace, pairs: RestAreaPairs | None) -> dict[str, Any]:
    try:
        async with db_session.async_session_factory() as session:
            result: dict[str, Any]
            if pairs is not None:
                moved = await run_rest_area_identity_remap(
                    session,
                    pairs,
                    apply=args.apply,
                    actor_user_id=args.actor_user_id,
                    access_reason=args.access_reason,
                    profile=MERGE_PROFILE,
                )
                result = moved.as_dict()
            else:
                undone = await rollback_merge_remap(
                    session,
                    args.rollback,
                    apply=args.apply,
                    actor_user_id=args.actor_user_id,
                    access_reason=args.access_reason,
                )
                if undone.recorded_rows == 0:
                    raise ExpectationError("그 request_id로 옮긴 기록이 없습니다.")
                if args.apply and undone.recorded_rows != args.expect_rows:
                    raise ExpectationError(
                        f"기록 수 {undone.recorded_rows} != --expect-rows {args.expect_rows}"
                    )
                result = undone.as_dict()
            if args.apply:
                await session.commit()
            else:
                await session.rollback()
            return result
    finally:
        await db_session.engine.dispose()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Map이 합친 장소의 짝으로 PinVi 장소 참조를 옮기거나 되돌린다(기본 미리보기)."
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--pairs", type=Path, help="Map이 낸 짝 파일(JSON) 경로")
    mode.add_argument("--rollback", type=uuid.UUID, help="되돌릴 실행의 request_id")
    parser.add_argument("--apply", action="store_true", help="실제로 쓴다(없으면 미리보기)")
    parser.add_argument("--actor-user-id", type=uuid.UUID, help="감사 기록 행위자(켜진 관리자)")
    parser.add_argument("--access-reason", help="감사 기록 사유")
    parser.add_argument("--expect-pairs", type=int, help="짝 수. 옮길 때 필수")
    parser.add_argument("--expect-sha256", help="pairs_sha256. 옮길 때 필수")
    parser.add_argument("--expect-rows", type=int, help="기록 수. 되돌릴 때 필수")
    args = parser.parse_args(argv)
    if args.apply and (args.actor_user_id is None or not (args.access_reason or "").strip()):
        parser.error("--apply에는 --actor-user-id와 --access-reason이 필요합니다.")
    if args.apply and args.pairs and (args.expect_pairs is None or not args.expect_sha256):
        parser.error("옮길 때는 --expect-pairs와 --expect-sha256이 필요합니다.")
    if args.apply and args.rollback and args.expect_rows is None:
        parser.error("되돌릴 때는 --expect-rows가 필요합니다.")
    try:
        pairs = parse_merge_pairs(args.pairs.read_bytes()) if args.pairs else None
        if pairs is not None:
            if args.expect_pairs is not None and args.expect_pairs != len(pairs.pairs):
                raise ExpectationError(
                    f"짝 수 {len(pairs.pairs)} != --expect-pairs {args.expect_pairs}"
                )
            if args.expect_sha256 and args.expect_sha256 != pairs.sha256:
                raise ExpectationError(f"pairs_sha256 {pairs.sha256}이 --expect-sha256과 다릅니다.")
        result = asyncio.run(_run(args, pairs))
    except (RestAreaPairsFileError, RestAreaRemapActorError, ExpectationError) as exc:
        print(f"멈춤: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))
    if args.rollback and (notice := nothing_to_roll_back(result)):
        print(notice, file=sys.stderr)
        return 3
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
