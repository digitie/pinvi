"""질문 관리의 권한, 버전, 복원과 조사 시점 조회를 실제 DB로 검증한다."""

import asyncio
from typing import Any
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import select

from app.models.audit import AdminAuditLog
from app.services.place_ai_questions import resolve_questions
from tests.integration._admin_web import add_admin_account, admin_headers

URL = "/admin/ai-places/questions"


async def test_admin_questions(client: Any, session_factory: Any) -> None:
    async with session_factory.begin() as db:
        admin = admin_headers(await add_admin_account(db))
        operator = admin_headers(await add_admin_account(db, roles=("operator",)))

    async def read(scope: str) -> dict[str, Any]:
        r = await client.get(URL, headers=admin, params={"scope": scope})
        assert r.status_code == 200, r.text
        return dict(r.json()["data"])

    async def prompt(code: str | None) -> str:
        async with session_factory() as db:
            return await resolve_questions(db, code)

    async def write(scope: str, revision: int, action: str, **kwargs: Any) -> None:
        r = await client.post(
            URL + "/" + scope,
            headers=admin,
            json=dict(revision=revision, action=action, reason="현장 확인", **kwargs),
        )
        assert r.status_code == 200, r.text
        assert r.json()["data"]["revision"] == revision + 1

    common = await read("common")
    assert common["revision"] == 0 and len(common["catalog"]) == 149
    assert "00000000" in await prompt(None)
    assert "대체 주차장" in await prompt("bad")
    assert "탕별" in await prompt("01020300")
    assert (await client.get(URL, headers=operator)).status_code == 404
    body = dict(revision=0, action="defaults", reason="점검")
    for suffix in ("", "/preview"):
        assert (
            await client.post(URL + "/common" + suffix, headers=operator, json=body)
        ).status_code == 404
    assert (await client.post(URL + "/99999999", headers=admin, json=body)).status_code == 422

    edit = common["questions"]
    edit[-1]["text"] = "출입구를 찾는 요령은?"
    await write("common", 0, "draft", questions=edit)
    assert "출입구를 찾는" not in await prompt(None)
    preview = await client.post(
        URL + "/common/preview",
        headers=admin,
        json=dict(revision=1, action="publish", questions=edit, reason="확인"),
    )
    assert preview.json()["data"]["affected"] == 149
    assert "출입구를 찾는" in preview.json()["data"]["prompt"]
    await write("common", 1, "publish", questions=edit)
    assert "출입구를 찾는" in await prompt("04010000")
    assert (await client.post(URL + "/common", headers=admin, json=body)).status_code == 409
    await write("common", 2, "defaults")
    assert "출입구를 찾는" not in await prompt(None)

    parent, child = "04010000", "04010100"
    child_data = await read(child)
    items = child_data["questions"]
    items[-1]["text"] = "어린이탕 대여는?"
    await write(child, 3, "publish", questions=items)
    parent_items = (await read(parent))["questions"]
    assert parent_items[-1]["text"] != "어린이탕 대여는?"
    parent_items[0]["text"] = "신규 정비 시간은?"
    await write(parent, 4, "publish", questions=parent_items)
    current = await read(child)
    assert current["questions"][0]["text"] == "신규 정비 시간은?"
    assert current["questions"][-1]["text"] == "어린이탕 대여는?"
    await write(child, 5, "inherit")
    assert (await read(child))["questions"] == parent_items
    await write(child, 6, "defaults")
    assert (await read(child))["questions"] == child_data["defaults"]
    await write(child, 7, "restore", restore_revision=4)
    assert (await read(child))["questions"] == items
    assert (await read(child))["history"][0]["action"] == "restore"
    async with session_factory() as db:
        audits = list(
            await db.scalars(
                select(AdminAuditLog)
                .where(AdminAuditLog.resource_type == "place_ai_questions")
                .order_by(AdminAuditLog.log_id)
            )
        )
        assert len(audits) == 8
        assert audits[-1].access_reason == "현장 확인"
        assert audits[-1].after_state["restore_revision"] == 4


async def test_concurrent_first_publication(client: Any, session_factory: Any) -> None:
    async with session_factory.begin() as db:
        admin = admin_headers(await add_admin_account(db))
    results = await asyncio.gather(
        *(
            client.post(
                URL + "/" + scope,
                headers=admin,
                json=dict(revision=0, action="defaults", reason="동시 처리"),
            )
            for scope in ("common", "01040000")
        )
    )
    assert sorted(r.status_code for r in results) == [200, 409]


async def test_question_migration_round_trip(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    from alembic.config import Config
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from alembic.script import ScriptDirectory
    from sqlalchemy import Connection, inspect, text

    from app.services import cache_target_final_boundary as boundary
    from tests.integration import test_cache_target_causal_canary as canary

    # 0125 당시에 생성된 감사 기록을 재현한다.
    monkeypatch.setattr(boundary, "_schema_revision", AsyncMock(return_value="20261229_0125"))

    await canary.test_final_boundary_appends_exact_audit_and_replays_only_exact_evidence(
        session_factory
    )

    def round_trip(conn: Connection) -> None:
        scripts = ScriptDirectory.from_config(Config("alembic.ini"))
        script = scripts.get_revision("20261229_0125")
        latest = scripts.get_revision("20270102_0126")
        assert script is not None and latest is not None
        audit = text(
            "SELECT transaction_id, schema_revision, evidence_sha256 FROM app.ktm_cache_target_boundary_audits"
        )
        original = conn.execute(audit).one()
        assert original.schema_revision == "20261229_0125"

        def columns() -> dict[str, Any]:
            return {c["name"]: c for c in inspect(conn).get_columns("trip_day_pois", schema="app")}

        with Operations.context(MigrationContext.configure(conn)):
            latest.module.downgrade()
            script.module.downgrade()
            assert conn.execute(audit).one() == original
            assert not inspect(conn).has_table("place_ai_question_revisions", schema="app")
            assert "is_private" not in columns()
            script.module.upgrade()
            latest.module.upgrade()
            assert conn.execute(audit).one() == original
            assert inspect(conn).has_table("place_ai_question_revisions", schema="app")
            assert (
                columns()["is_private"]["nullable"] and columns()["is_private"]["default"] is None
            )

    async with session_factory() as db:
        connection = await db.connection()
        await connection.run_sync(round_trip)


async def test_classification_admin_actions(
    client: Any, session_factory: Any, monkeypatch: Any
) -> None:
    from pydantic import SecretStr

    from app.core.config import settings
    from app.models.place_ai import PlaceAI
    from app.services.place_ai import now

    monkeypatch.setattr(settings, "place_ai_enabled", True)
    monkeypatch.setattr(settings, "place_ai_api_key", SecretStr("dummy"))
    async with session_factory.begin() as db:
        admin = admin_headers(await add_admin_account(db))
        operator = admin_headers(await add_admin_account(db, roles=("operator",)))
        db.add(
            PlaceAI(
                feature_id="private",
                updated_at=now(),
                policy={
                    "original_code": "01000000",
                    "corrected_code": "04010000",
                    "previous_code": None,
                    "private": True,
                },
            )
        )
    listing = (await client.get("/admin/ai-places", headers=admin)).json()["data"]
    assert listing["can_manage_questions"]
    assert len(listing["classification_options"]) == 149
    assert "refresh" not in listing["items"][0]["allowed_actions"]
    url = "/admin/ai-places/private/action"
    lock = dict(action="lock_classification", revision=0, reason="수정", code="01040000")
    assert (await client.post(url, headers=operator, json=lock)).status_code == 403
    assert (
        await client.post(url, headers=admin, json={**lock, "code": "99999999"})
    ).status_code == 422
    assert (
        await client.post(
            url, headers=admin, json=dict(action="refresh", revision=0, reason="확인")
        )
    ).status_code == 403
    locked = await client.post(url, headers=admin, json=lock)
    assert locked.json()["data"]["effective_code"] == "01040000"
    assert "undo_classification" not in locked.json()["data"]["allowed_actions"]
    unlocked = await client.post(
        url, headers=admin, json=dict(action="unlock_classification", revision=1, reason="해제")
    )
    assert unlocked.json()["data"]["effective_code"] == "04010000"
    undo = await client.post(
        url, headers=admin, json=dict(action="undo_classification", revision=2, reason="취소")
    )
    assert undo.json()["data"]["effective_code"] == "01000000"
    assert "undo_classification" not in undo.json()["data"]["allowed_actions"]


async def test_published_prompt_reaches_provider(
    client: Any, session_factory: Any, monkeypatch: Any
) -> None:
    import json
    from unittest.mock import AsyncMock

    import pytest
    from pydantic import SecretStr

    from app.core.config import settings
    from app.services import place_ai_provider as provider

    async with session_factory.begin() as db:
        admin = admin_headers(await add_admin_account(db))
    url = URL + "/04010000"
    current = (await client.get(URL + "?scope=04010000", headers=admin)).json()["data"]["questions"]
    current[0]["hidden"] = True
    current.insert(0, dict(id="custom_locker", text="물품 보관함 위치는?"))
    payload = dict(action="publish", revision=0, reason="방문 준비", questions=current)
    for invalid in (current + current, [*current, dict(id="custom_bad", text=" ", tools=True)]):
        assert (
            await client.post(url, headers=admin, json={**payload, "questions": invalid})
        ).status_code == 422
    assert (await client.post(url, headers=admin, json=payload)).status_code == 200
    async with session_factory() as db:
        questions = await resolve_questions(db, "04010100")
    # 유료 호출 직전의 실제 요청 문자열만 관찰한다.
    search = AsyncMock(side_effect=RuntimeError("요청 확인"))
    monkeypatch.setattr(settings, "place_ai_api_key", SecretStr("dummy"))
    monkeypatch.setattr(settings, "place_ai_model", "gpt-6-luna")
    monkeypatch.setattr(provider, "search_with_tool_sources", search)
    with pytest.raises(RuntimeError, match="요청 확인"):
        await provider.research_place(
            "온천",
            "서울",
            "infer",
            sorted(provider._FIELDS - {"classification"}),
            questions=questions,
            category_code="04010100",
        )
    search.assert_awaited_once()
    assert search.await_args is not None
    sent = json.loads(search.await_args.kwargs["prompt"].splitlines()[-1])["questions"]
    line = next(line for line in sent.splitlines() if line.startswith("현재 "))
    assert "04010100" in line and "물품 보관함" in line and current[1]["text"] not in line
    assert line.index("물품 보관함") < line.index("탕별")
    assert "대체 주차장" in sent and "박물관" in sent and "약국" in sent
