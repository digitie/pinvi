"""수동 파기 실행 시험 도우미 — 실행 전에 같은 범위의 관리자 dry-run을 만들어 그 id로 실행한다(ADR-083 재리뷰).

수동 `POST /admin/retention/execute`는 24시간 안 같은 범위 관리자 dry-run의 `dry_run_id`와
`<확인 문구> <dry_run_id 앞 8자리>`를 요구한다. 기존 시험은 실행 경로 자체를 보므로 dry-run은 서비스로 바로 만든다
(감사 행을 더하지 않는다).
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import text


async def retention_execute(
    client: Any, *, json: dict[str, Any], cookies: Any, **kwargs: Any
) -> Any:
    from app.db import session as db_session
    from app.services.admin_retention import create_retention_dry_run

    async with db_session.async_session_factory() as db:
        actor = await db.scalar(
            text(
                "SELECT admin_id FROM app.admin_accounts WHERE active "
                "AND roles && ARRAY['admin', 'cpo'] ORDER BY synced_at DESC LIMIT 1"
            )
        )
        run = await create_retention_dry_run(
            db,
            actor_user_id=actor,
            scope=json.get("scope", "all"),
            access_reason="시험 dry-run",
        )
        await db.commit()
    body = dict(json)
    body["dry_run_id"] = str(run.run_id)
    body["confirm_phrase"] = f"{json['confirm_phrase']} {str(run.run_id)[:8]}"
    return await client.post("/admin/retention/execute", json=body, cookies=cookies, **kwargs)
