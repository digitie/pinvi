"""관리 웹 프록시를 거친 역할 형식 오류 보고의 권한·수신·집계 계약."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
from fastapi import FastAPI, Request
from kortravelcommon.web.admin_roles_issues_metrics import admin_roles_issue_counters
from prometheus_client import REGISTRY
from pydantic import SecretStr

from app.api.v1.admin.accounts import roles_issue_router
from app.core import admin_roles_issue_metrics as metrics
from app.core.config import settings
from app.core.deps import get_db
from app.middleware.admin_proxy import LEGACY_ACCOUNT_HEADER, SECRET_HEADER, AdminProxyMiddleware
from app.models.admin_account import AdminAccount
from tests.integration._admin_web import admin_headers

PATH = "/admin/roles-issues"
ORIGIN = "https://admin.example.test"
PUBLIC = "https://web.example.test"
ADMIN_ID = uuid.UUID(int=1)


class _FakeDb:
    """실제 프록시·권한 검사로 받은 관리자 ID에 해당하는 계정 한 건만 돌려준다."""

    def __init__(self) -> None:
        self.sessions = 0
        self.admin_id = ADMIN_ID
        self.roles = ["operator"]
        self.active = True
        self.exists = True

    async def scalar(self, _statement: Any) -> AdminAccount | None:
        if not self.exists:
            return None
        return AdminAccount(
            admin_id=self.admin_id, username="op", roles=self.roles, active=self.active
        )

    def in_transaction(self) -> bool:
        return False


@pytest.fixture
def db() -> _FakeDb:
    return _FakeDb()


@pytest.fixture
async def client(db: _FakeDb, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[httpx.AsyncClient]:
    monkeypatch.setattr(settings, "pinvi_admin_web_origin", ORIGIN)
    monkeypatch.setattr(settings, "pinvi_cors_allowed_origins", [PUBLIC])
    app = FastAPI()
    app.add_middleware(AdminProxyMiddleware)
    # 실제 등록과 같은 공용 라우터를 매번 만들어 시험 사이에 상한과 중복 기록을 공유하지 않는다.
    app.include_router(roles_issue_router(), prefix="/admin")

    async def fake_db(request: Request) -> AsyncIterator[_FakeDb]:
        db.sessions += 1
        db.admin_id = getattr(request.state, "admin_id", None) or ADMIN_ID
        yield db

    app.dependency_overrides[get_db] = fake_db
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://api.test",
        headers={"origin": ORIGIN, **admin_headers(ADMIN_ID)},
    ) as http:
        yield http


def _issue_count(issue: str) -> float:
    value = REGISTRY.get_sample_value("pinvi_web_admin_roles_issues_total", {"issue": issue})
    assert value is not None
    return value


def _dropped() -> float:
    value = REGISTRY.get_sample_value("pinvi_web_admin_roles_issue_reports_dropped_total")
    assert value is not None
    return value


def _counts() -> tuple[float, ...]:
    return (*(_issue_count(issue) for issue in metrics.ADMIN_ROLES_ISSUE_KINDS), _dropped())


def test_common_counters_and_closed_labels() -> None:
    assert metrics.ADMIN_ROLES_ISSUE_KINDS == (
        "missing",
        "not-array",
        "invalid-entry",
        "unknown-role",
        "too-many",
    )
    counters = admin_roles_issue_counters("pinvi_web")
    assert counters.issues is metrics.ADMIN_ROLES_ISSUES_TOTAL
    assert counters.reports_dropped is metrics.ADMIN_ROLES_ISSUE_REPORTS_DROPPED_TOTAL
    assert len(_counts()) == 6


@pytest.mark.parametrize("origin", [None, PUBLIC, ORIGIN])
async def test_broken_proxy_precedes_origin_and_session(
    client: httpx.AsyncClient, db: _FakeDb, monkeypatch: pytest.MonkeyPatch, origin: str | None
) -> None:
    monkeypatch.setattr(settings, "pinvi_admin_proxy_secret", SecretStr(""))
    del client.headers["origin"]
    headers = {"origin": origin} if origin is not None else {}
    before = _counts()
    response = await client.post(PATH, headers=headers, json={"issues": ["missing"]})
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "ADMIN_LOGIN_UNAVAILABLE"
    assert db.sessions == 0
    assert _counts() == before


@pytest.mark.parametrize("origin", [None, PUBLIC, ORIGIN])
@pytest.mark.parametrize("forged", [False, True])
async def test_untrusted_proxy_hides_route_before_origin_and_session(
    client: httpx.AsyncClient, db: _FakeDb, origin: str | None, forged: bool
) -> None:
    del client.headers["origin"]
    del client.headers[SECRET_HEADER]
    headers = {"origin": origin} if origin is not None else {}
    if forged:
        headers[SECRET_HEADER] = "x" * 40
    before = _counts()
    response = await client.post(PATH, headers=headers, json={"issues": ["missing"]})
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "RESOURCE_NOT_FOUND"
    assert db.sessions == 0
    assert _counts() == before


@pytest.mark.parametrize("origin", [None, "", "null", "*", PUBLIC, ORIGIN + "/", ORIGIN + ".evil"])
async def test_origin_precedes_account_lookup(
    client: httpx.AsyncClient, db: _FakeDb, origin: str | None
) -> None:
    del client.headers["origin"]
    before = _counts()
    headers = {"origin": origin} if origin is not None else {}
    response = await client.post(PATH, headers=headers, json={"issues": ["missing", "future"]})
    assert response.status_code == 403
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["error"]["code"] == "ADMIN_ROLES_ISSUE_ORIGIN_NOT_ALLOWED"
    assert db.sessions == 0
    assert _counts() == before


async def test_repeated_origin_is_not_trusted(client: httpx.AsyncClient, db: _FakeDb) -> None:
    response = await client.post(PATH, headers=[("origin", ORIGIN)] * 2, content=b"{}")
    assert response.status_code == 403
    assert db.sessions == 0


async def test_combined_surface_uses_web_origins_only_when_admin_origin_unset(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "pinvi_admin_web_origin", "")
    data = {"issues": ["missing"]}
    assert (await client.post(PATH, json=data)).status_code == 403
    assert (await client.post(PATH, headers={"origin": PUBLIC}, json=data)).status_code == 204
    monkeypatch.setattr(settings, "pinvi_cors_allowed_origins", [])
    assert (await client.post(PATH, headers={"origin": PUBLIC}, json=data)).status_code == 403


@pytest.mark.parametrize("role", ["admin", "operator", "cpo"])
async def test_server_grant_allows_reporting_even_if_the_client_lost_roles(
    client: httpx.AsyncClient, db: _FakeDb, role: str
) -> None:
    db.roles = [role]
    before = _issue_count("missing")
    response = await client.post(PATH, json={"issues": ["missing"], "roles": []})
    assert response.status_code == 204
    assert _issue_count("missing") == before + 1


@pytest.mark.parametrize("reason", ["public", "conflict", "missing", "inactive", "no-role"])
async def test_untrusted_actor_cannot_report(
    client: httpx.AsyncClient, db: _FakeDb, reason: str
) -> None:
    if reason == "public":
        del client.headers[SECRET_HEADER]
        client.headers["authorization"] = "Bearer unrelated"
    elif reason == "conflict":
        client.headers[LEGACY_ACCOUNT_HEADER] = str(uuid.UUID(int=2))
    elif reason == "missing":
        db.exists = False
    elif reason == "inactive":
        db.active = False
    else:
        db.roles = []
    before = _counts()
    response = await client.post(PATH, json={"issues": ["missing", "future"], "roles": ["admin"]})
    assert response.status_code == 404
    assert _counts() == before


@pytest.mark.parametrize(
    "raw",
    [
        b"",
        b"not json",
        b"[]",
        b'"unknown-role"',
        b"{}",
        b'{"issues":[]}',
        b'{"issues":"unknown-role"}',
        b'{"issues":["unknown-role",1]}',
        b'{"issues":["Unknown-Role"]}',
        b'{"issues":["missing","__proto__"]}',
        b'{"issues":["missing","' + b"x" * 33 + b'"]}',
        b'{"issues":[' + b'"missing",' * 16 + b'"missing"]}',
    ],
)
async def test_invalid_report_is_rejected_as_a_whole(client: httpx.AsyncClient, raw: bytes) -> None:
    before = _counts()
    response = await client.post(PATH, content=raw)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert response.headers["cache-control"] == "no-store"
    assert _counts() == before


async def test_body_bound_and_beacon(client: httpx.AsyncClient) -> None:
    raw = (b'{"issues":[' + b'"missing",' * 15 + b'"missing"]}').ljust(512)
    before = _counts()
    for declared, body in [("513", raw), ("1", raw + b" ")]:
        response = await client.post(PATH, headers={"content-length": declared}, content=body)
        assert response.status_code == 400
    assert _counts() == before
    response = await client.post(PATH, content=raw, headers={"content-type": "text/plain"})
    assert response.status_code == 204
    assert response.content == b""
    assert response.headers["cache-control"] == "no-store"
    assert _issue_count("missing") == before[0] + 1


async def test_unknown_issue_counts_only_as_dropped(client: httpx.AsyncClient) -> None:
    before = _counts()
    for issues in [["future-kind"], ["future-kind", "missing", "missing"]]:
        response = await client.post(PATH, json={"issues": issues, "url": "/x", "roles": ["op"]})
        assert response.status_code == 204
    assert _counts() == (before[0] + 1, *before[1:-1], before[-1] + 2)
    assert (
        REGISTRY.get_sample_value("pinvi_web_admin_roles_issues_total", {"issue": "future-kind"})
        is None
    )


async def test_dedup_uses_verified_account_and_kind(client: httpx.AsyncClient) -> None:
    before = _counts()
    for i in range(6):
        response = await client.post(PATH, json={"issues": ["missing"], "subject": str(i)})
        assert response.status_code == 204
    await client.post(PATH, json={"issues": ["missing", "not-array"]})
    await client.post(PATH, headers=admin_headers(uuid.UUID(int=2)), json={"issues": ["missing"]})
    assert _counts() == (before[0] + 2, before[1] + 1, *before[2:])


async def test_worker_limit_is_silent(client: httpx.AsyncClient) -> None:
    before = _counts()
    for i in range(1, 32):
        response = await client.post(
            PATH, headers=admin_headers(uuid.UUID(int=i)), json={"issues": ["missing"]}
        )
        assert response.status_code == 204
    assert _counts() == (before[0] + 30, *before[1:-1], before[-1] + 1)
