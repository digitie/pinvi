"""운영 동작 권한 회수 시 원장 확정·재전송을 막는다. 실제 DB와 Dagster는 사용하지 않는다."""

from __future__ import annotations

import asyncio
from contextlib import nullcontext
from dataclasses import replace
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, create_autospec

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from kortravelcommon.ops.action_store import ActionBegin, ActionRecord, ActionStore
from kortravelcommon.ops.live import DEFAULT_TOPICS, Principal

from app.api.v1.admin import ops
from app.services import ops_console_actions as actions
from app.services import ops_console_pipeline as pipe
from app.services import ops_dagster, ops_failures
from app.services.ops_console_live import ops_principal, ops_user

KEY = "f9cb61d6-bb70-4b55-9773-4bc51b453119"
RUN = "03f9a759-4685-4590-b762-bc419b00e496"
BASE = "/admin/ops/actions"
BODY = {
    "action": "run.force_terminate",
    "target": {"kind": "run", "id": RUN},
    "confirm_text": RUN[:8],
    "reason": "멈춘 실행을 강제 종료",
}


def _record() -> ActionRecord:
    now = datetime.now(UTC)
    return ActionRecord(
        actor="owner",
        action_id=KEY,
        action="run.force_terminate",
        target_kind="run",
        target_id=RUN,
        tier=3,
        reason=None,
        request_fingerprint="test",
        request_id=None,
        state="done",
        result="unknown",
        http_status=202,
        effect=None,
        reason_code=None,
        lease_until=None,
        created_at=now,
        updated_at=now,
        attempt=1,
        params={},
        dry_run=False,
        recovered_request_id=None,
    )


@pytest.fixture
def console(monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    app = FastAPI()
    app.include_router(ops.router)
    store = create_autospec(ActionStore, instance=True)
    user = SimpleNamespace(admin_id="owner", username="관리자", roles=frozenset({"admin"}))
    ctx = SimpleNamespace(
        app=app,
        user=user,
        scopes=frozenset({"ops:read"}),
        store=store,
        record=_record(),
        execute=AsyncMock(),
        probe=AsyncMock(),
    )
    app.dependency_overrides[ops_user] = lambda: user
    app.dependency_overrides[ops_principal] = lambda: Principal(sub="owner", scopes=ctx.scopes)
    monkeypatch.setattr(actions, "store", lambda: store)
    monkeypatch.setattr(actions, "execute", ctx.execute)
    monkeypatch.setattr(actions, "probe", ctx.probe)
    store.get.side_effect = lambda actor, key, *, allowed_actions: ctx.record
    return ctx


@pytest.mark.parametrize("result", ["accepted", "unknown"])
def test_revoked_force_permission_blocks_replay_lookup_and_recovery(
    console: SimpleNamespace, result: str
) -> None:
    console.record = replace(console.record, result=result)
    console.store.begin.return_value = ActionBegin("replay", console.record)
    headers = {"Idempotency-Key": KEY}
    with TestClient(console.app) as client:
        caps = "/admin/ops/capabilities"
        assert client.get(caps).json()["data"]["actions"] == sorted(actions.ACTIONS)
        replay = client.post(BASE, headers=headers, json=BODY)
        assert replay.headers["Idempotency-Replayed"] == "true"
        console.user.roles = frozenset({"operator"})
        assert client.get(caps).json()["data"]["actions"] == sorted(
            set(actions.ACTIONS) - {"run.force_terminate"}
        )
        assert client.post(BASE, headers=headers, json=BODY).status_code == 403
        assert client.get(f"{BASE}/{KEY}").status_code == 404
        assert client.post(f"{BASE}/{KEY}/recover", json=BODY).status_code == 404
    console.store.begin.assert_awaited_once()
    assert console.store.get.await_count == 2
    for call in console.store.get.await_args_list:
        assert call.kwargs["allowed_actions"] == frozenset(actions.ACTIONS) - {
            "run.force_terminate"
        }
    console.probe.assert_not_awaited()
    console.store.resolve_unknown.assert_not_awaited()
    console.store.reopen_for_recover.assert_not_awaited()
    console.execute.assert_not_awaited()


def test_no_read_permission_hides_all_actions_before_storage(console: SimpleNamespace) -> None:
    console.scopes = frozenset({"ops:logs"})
    caller = actions.access("owner", console.scopes, frozenset({"admin"}))
    assert not pipe.instigator_allowed_actions("sensor", "RUNNING", caller=caller)
    assert not ops_failures.failure_allowed_actions("open", caller=caller)
    with TestClient(console.app) as client:
        assert client.get("/admin/ops/capabilities").json()["data"] == {
            "ops_contract": 1,
            "capabilities": [],
            "topics": [],
            "actions": [],
        }
        denied = client.post(BASE, headers={"Idempotency-Key": KEY}, json=BODY)
        assert denied.status_code == 403
        assert client.get(f"{BASE}/{KEY}").status_code == 404
        assert client.post(f"{BASE}/{KEY}/recover", json=BODY).status_code == 404
    console.store.get.assert_not_awaited()
    console.store.begin.assert_not_awaited()
    console.execute.assert_not_awaited()


def test_actor_and_target_must_match_before_observation(console: SimpleNamespace) -> None:
    record = console.record
    with TestClient(console.app) as client:
        for changes in ({"actor": "other"}, {"target_kind": "job"}, {"tier": 1}, {"dry_run": True}):
            console.record = replace(record, **changes)
            assert client.get(f"{BASE}/{KEY}").status_code == 404
            assert client.post(f"{BASE}/{KEY}/recover", json=BODY).status_code == 404
    console.probe.assert_not_awaited()
    console.store.reopen_for_recover.assert_not_awaited()


def test_recovery_requires_new_confirmation_and_observes_before_resend(
    console: SimpleNamespace,
) -> None:
    console.probe.return_value = {"run_id": RUN, "status": "CANCELED"}
    console.store.resolve_unknown.return_value = replace(
        console.record, result="accepted", http_status=200
    )
    with TestClient(console.app) as client:
        url = f"{BASE}/{KEY}/recover"
        assert client.post(url, json={}).status_code == 422
        console.probe.assert_not_awaited()
        result = client.post(url, json=BODY)
        assert result.status_code == 200 and result.json()["data"]["result"] == "accepted"
    console.probe.assert_awaited_once()
    console.store.resolve_unknown.assert_awaited_once()
    console.store.reopen_for_recover.assert_not_awaited()
    console.execute.assert_not_awaited()


@pytest.mark.asyncio
async def test_revoked_permission_cannot_finalize_expired_lease(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    caller = actions.access("owner", frozenset({"ops:read"}), frozenset({"operator"}))
    store = actions.store()
    conn = Mock()
    conn.execute = AsyncMock(return_value=Mock())
    conn.execute.return_value.first.return_value = None
    monkeypatch.setattr(store, "_tx", lambda: nullcontext(conn))
    monkeypatch.setattr(actions, "store", lambda: store)
    assert await actions.lookup(caller, KEY) is None
    conn.execute.assert_awaited_once()
    query, params = conn.execute.await_args.args
    assert "action = ANY" in str(query).split("FOR UPDATE")[0]
    assert params["allowed_actions"] == sorted(set(actions.ACTIONS) - {"run.force_terminate"})
    assert params["actor"] == caller.actor and params["aid"] == KEY
    conn.scalar.assert_not_called()


def test_operator_can_recover_only_after_authorized_observation(console: SimpleNamespace) -> None:
    console.user.roles = frozenset({"operator"})
    console.record = replace(_record(), action="run.cancel", tier=2)
    console.probe.return_value = {"status": "STARTED"}
    console.store.resolve_unknown.return_value = None
    console.store.reopen_for_recover.return_value = "lease"
    console.execute.return_value = actions.Outcome("accepted", 202)
    console.store.complete.return_value = replace(console.record, result="accepted")
    with TestClient(console.app) as client:
        result = client.post(f"{BASE}/{KEY}/recover", json={"reason": "실행 상태를 확인하고 취소"})
        assert result.status_code == 202
    console.probe.assert_awaited_once()
    console.store.reopen_for_recover.assert_awaited_once()
    console.execute.assert_awaited_once()
    assert console.execute.await_args.args[0].action == "run.cancel"


def test_recovery_never_resends_redacted_failure_memo(console: SimpleNamespace) -> None:
    console.record = replace(
        _record(),
        action="failure.ack",
        tier=0,
        target_kind="signature",
        params={"memo": "[REDACTED]"},
    )
    console.probe.return_value = None
    with TestClient(console.app) as client:
        result = client.post(f"{BASE}/{KEY}/recover", json={})
        assert result.status_code == 409
        assert result.json()["code"] == "RECOVERY_NEEDS_OPERATOR"
    console.store.reopen_for_recover.assert_not_awaited()
    console.execute.assert_not_awaited()


def test_authorized_lookup_observes_without_resending(console: SimpleNamespace) -> None:
    console.probe.return_value = {"run_id": RUN, "status": "CANCELED"}
    console.store.resolve_unknown.return_value = replace(
        console.record, result="accepted", http_status=200
    )
    with TestClient(console.app) as client:
        result = client.get(f"{BASE}/{KEY}")
        assert result.status_code == 200 and result.json()["data"]["result"] == "accepted"
    console.probe.assert_awaited_once()
    console.store.resolve_unknown.assert_awaited_once()
    console.store.reopen_for_recover.assert_not_awaited()
    console.execute.assert_not_awaited()


def test_failure_submission_preserves_signature_and_original_fingerprint_body(
    console: SimpleNamespace,
) -> None:
    console.user.roles = frozenset({"operator"})
    console.store.begin.return_value = ActionBegin("new", None, "lease")
    console.execute.return_value = actions.Outcome("accepted", 200)
    console.store.complete.return_value = replace(
        _record(),
        action="failure.mute",
        tier=2,
        target_kind="signature",
        result="accepted",
        http_status=200,
        effect={"actor_name": "관리자"},
    )
    target = {"kind": "signature", "id": RUN}
    body = {"action": "failure.mute", "target": target, "reason": "공급자 점검 중"}
    with TestClient(console.app) as client:
        result = client.post(BASE, json=body, headers={"Idempotency-Key": KEY})
        assert result.status_code == 200 and result.json()["data"]["target"] == target
        assert "effect" not in result.json()["data"]  # 이름만 있으면 결과가 없는 것과 같다.
    assert console.store.begin.await_args.kwargs["actor_name"] == "관리자"
    stored = console.store.begin.await_args.kwargs["body"]
    assert stored["target"] == target and stored["params"] == {}
    assert console.execute.await_args.args[0].params == {"hours": 24}


def test_capabilities_follow_current_subject_and_registration(console: SimpleNamespace) -> None:
    console.scopes = frozenset({"ops:read", "ops:logs", "ops:metrics"})
    with TestClient(console.app) as client:
        url = "/admin/ops/capabilities"
        data = client.get(url).json()["data"]
        assert data["capabilities"] == [
            "overview",
            "dagster",
            "failures",
            "logs",
            "calls",
            "live",
            "resources",
            "panels",
            "dependencies",
            "collections",
        ]
        # `action`은 `ops:audit`가 있어야 온다. PinVi 화면은 쓰지 않아 아무에게도 주지 않는다.
        assert data["topics"] == sorted({spec.name for spec in DEFAULT_TOPICS} - {"action"})
        assert data["actions"] == sorted(actions.ACTIONS)
        console.user.admin_id = "other"
        assert client.get(url).json()["data"]["actions"] == []
        assert client.post(BASE, headers={"Idempotency-Key": KEY}, json=BODY).status_code == 403
        console.user.admin_id = "owner"
        console.user.roles = frozenset({"user"})
        assert client.get(url).json()["data"]["actions"] == []
    console.store.begin.assert_not_awaited()
    console.execute.assert_not_awaited()


@pytest.mark.parametrize(
    "fields",
    [
        {},
        {"hasMore": "false"},
        {"hasMore": True},
        {"hasMore": True, "cursor": 1},
        {"hasMore": True, "cursor": " "},
        {"hasMore": False, "events": None},
        {"hasMore": False, "events": [None]},
    ],
)
def test_malformed_event_page_fails_closed(
    console: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, fields: dict[str, object]
) -> None:
    detail = AsyncMock()
    page = AsyncMock(
        return_value={
            "logsForRun": {
                "__typename": "EventConnection",
                "events": [],
                **fields,
            }
        }
    )
    monkeypatch.setattr(pipe, "fetch_scoped_run", detail)
    monkeypatch.setattr(pipe, "dagster", page)
    with TestClient(console.app) as client:
        url = f"/admin/ops/dagster/runs/{RUN}/events"
        assert client.get(url).status_code == 404
        detail.assert_not_awaited()
        console.scopes = frozenset({"ops:read", "ops:logs"})
        result = client.get(url)
        assert result.status_code == 503
        assert result.json()["code"] == "DAGSTER_UNAVAILABLE"
    detail.assert_awaited_once_with(RUN)
    page.assert_awaited_once()


async def test_recovery_ignores_swapped_run(monkeypatch: pytest.MonkeyPatch) -> None:
    read = AsyncMock(
        return_value={
            "runOrError": {
                "__typename": "Run",
                "runId": "other",
                "status": "CANCELED",
                "repositoryOrigin": ops_dagster.repository_selector(),
            }
        }
    )
    monkeypatch.setattr(pipe, "dagster", read)
    assert await actions.probe(_record()) is None
    read.assert_awaited_once_with("KtOpsRunDetail", {"runId": RUN})


@pytest.mark.parametrize(
    ("expired", "shown"), [(True, ("done", "unknown")), (False, ("in_progress", None))]
)
def test_history_shows_who_acted_and_ends_a_lost_action(
    console: SimpleNamespace,
    monkeypatch: pytest.MonkeyPatch,
    expired: bool,
    shown: tuple[str, str | None],
) -> None:
    record = replace(
        console.record,
        state="in_progress",
        result=None,
        effect={"actor_name": "관리자"},
        lease_expired=expired,
    )
    monkeypatch.setattr(actions, "history", AsyncMock(return_value=([record], None)))
    with TestClient(console.app) as client:
        found = client.get(BASE, params={"target_kind": "run", "target_id": RUN}).json()
    (item,) = found["data"]["items"]
    assert (item["state"], item.get("result"), item["actor_name"]) == (*shown, "관리자")
    assert "effect" not in item


async def test_collections_are_read_ahead_without_holding_the_start(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    started, stopped = asyncio.Event(), asyncio.Event()

    async def warm() -> None:
        started.set()
        try:
            await asyncio.Event().wait()
        finally:
            stopped.set()

    monkeypatch.setattr(ops, "_collection_console", lambda _app: SimpleNamespace(warm=warm))
    monkeypatch.setattr(ops_dagster.state, "bridge_executor", object())
    async with ops.collections_warm_lifespan(FastAPI()):
        await asyncio.wait_for(started.wait(), 1)
    assert stopped.is_set()

    started.clear()
    monkeypatch.setattr(ops_dagster.state, "bridge_executor", None)
    async with ops.collections_warm_lifespan(FastAPI()):
        await asyncio.sleep(0)
    assert not started.is_set()
