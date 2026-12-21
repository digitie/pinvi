"""관리자 셸 역할 형식 오류 보고(`POST /auth/me/roles-issues`) — 라벨 집합·본문 검사·상한·Origin."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from prometheus_client import REGISTRY

from app.api.v1.admin_roles_issues import router
from app.core import admin_roles_issue_metrics as metrics
from app.core.admin_roles_issue_metrics import (
    ADMIN_ROLES_ISSUE_KINDS,
    MAX_REPORT_BYTES,
    AdminRolesIssueLimiter,
    parse_admin_roles_issue_report,
    record_admin_roles_issues,
)
from app.core.config import settings
from app.core.deps import get_current_user_id, get_db

ORIGIN = "http://localhost:12805"
PATH = "/auth/me/roles-issues"
# 웹 세션 cookie(값은 인증 dependency를 대체하므로 무엇이든 된다). 모바일 Bearer만 있는 요청은 403이다.
WEB = {"origin": ORIGIN, "cookie": "pinvi_access=t"}


class _FakeDb:
    """`select(User.roles)` 한 번만 답하는 세션 대역. 트랜잭션이 없어 release는 아무것도 하지 않는다."""

    def __init__(self, roles: list[str] | None) -> None:
        self.roles = roles

    async def scalar(self, _statement: Any) -> list[str] | None:
        return self.roles

    def in_transaction(self) -> bool:
        return False


def _app(roles: list[str] | None) -> FastAPI:
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_current_user_id] = lambda: "00000000-0000-0000-0000-000000000001"

    async def fake_db() -> AsyncIterator[_FakeDb]:
        yield _FakeDb(roles)

    app.dependency_overrides[get_db] = fake_db
    return app


def _issue_count(issue: str) -> float:
    value = REGISTRY.get_sample_value("pinvi_web_admin_roles_issues_total", {"issue": issue})
    return value or 0.0


def _dropped() -> float:
    value = REGISTRY.get_sample_value("pinvi_web_admin_roles_issue_reports_dropped_total")
    return value or 0.0


def test_issue_kinds_match_common_closed_set() -> None:
    # 공용 `AdminRolesIssue`(@kor-travel/ui/admin-identity)와 같은 다섯 값. 바뀌면 경보·web도 함께 본다.
    assert ADMIN_ROLES_ISSUE_KINDS == (
        "missing",
        "not-array",
        "invalid-entry",
        "unknown-role",
        "too-many",
    )


def test_all_issue_children_are_exported_from_zero() -> None:
    for issue in ADMIN_ROLES_ISSUE_KINDS:
        assert (
            REGISTRY.get_sample_value("pinvi_web_admin_roles_issues_total", {"issue": issue})
            is not None
        )


@pytest.mark.parametrize(
    "raw",
    [
        b"",
        b"not json",
        b"[]",
        b'"unknown-role"',
        b"{}",
        b'{"issues": []}',
        b'{"issues": "unknown-role"}',
        b'{"issues": ["other"]}',
        b'{"issues": ["unknown-role", 1]}',
        b'{"issues": ["Unknown-Role"]}',
        json.dumps({"issues": ["missing"] * 6}).encode(),
        b'{"issues": ["missing"], "pad": "' + b"x" * MAX_REPORT_BYTES + b'"}',
    ],
)
def test_parse_rejects_values_outside_closed_set(raw: bytes) -> None:
    assert parse_admin_roles_issue_report(raw) is None


def test_parse_dedupes_and_ignores_other_keys() -> None:
    raw = json.dumps(
        {"issues": ["unknown-role", "too-many", "unknown-role"], "roles": ["secret"], "url": "/x"}
    ).encode()
    assert parse_admin_roles_issue_report(raw) == ("unknown-role", "too-many")


def test_limiter_caps_per_subject_and_total() -> None:
    clock = [0.0]
    limiter = AdminRolesIssueLimiter(total=7, per_subject=5, now=lambda: clock[0])
    assert [limiter.admit("u1") for _ in range(6)] == [True] * 5 + [False]
    assert [limiter.admit("u2") for _ in range(3)] == [True, True, False]
    clock[0] = 60.0
    assert limiter.admit("u1") is True


def test_limiter_caps_subject_count() -> None:
    limiter = AdminRolesIssueLimiter(total=100, max_subjects=2, now=lambda: 0.0)
    assert limiter.admit("a") and limiter.admit("b")
    assert limiter.admit("c") is False
    assert limiter.admit("a") is True


def test_record_counts_issue_and_dropped() -> None:
    limiter = AdminRolesIssueLimiter(total=1, now=lambda: 0.0)
    before_issue = _issue_count("not-array")
    before_dropped = _dropped()
    assert record_admin_roles_issues(("not-array",), "u", limiter=limiter) is True
    assert record_admin_roles_issues(("not-array",), "u", limiter=limiter) is False
    assert _issue_count("not-array") == before_issue + 1
    assert _dropped() == before_dropped + 1


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> httpx.AsyncClient:
    monkeypatch.setattr(metrics, "_limiter", AdminRolesIssueLimiter())
    monkeypatch.setattr(settings, "pinvi_cors_allowed_origins", [ORIGIN])
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=_app(["user", "operator"])), base_url="http://api.test"
    )


async def test_endpoint_counts_once_and_returns_204(client: httpx.AsyncClient) -> None:
    before = _issue_count("unknown-role")
    response = await client.post(PATH, content=b'{"issues":["unknown-role"]}', headers=WEB)
    assert response.status_code == 204
    assert response.headers["cache-control"] == "no-store"
    assert _issue_count("unknown-role") == before + 1


async def test_endpoint_accepts_beacon_text_plain(client: httpx.AsyncClient) -> None:
    before = _issue_count("missing")
    response = await client.post(
        PATH,
        content=b'{"issues":["missing"]}',
        headers={**WEB, "content-type": "text/plain;charset=UTF-8"},
    )
    assert response.status_code == 204
    assert _issue_count("missing") == before + 1


@pytest.mark.parametrize(
    "headers",
    [
        {"cookie": "pinvi_access=t"},
        {"cookie": "pinvi_access=t", "origin": "https://evil.example"},
        {"cookie": "pinvi_access=t", "origin": "null"},
        # 모바일 Bearer만(웹 세션 cookie 없음)은 관리자 셸이 아니다.
        {"origin": ORIGIN, "authorization": "Bearer t"},
    ],
)
async def test_endpoint_requires_allowed_origin(
    client: httpx.AsyncClient, headers: dict[str, str]
) -> None:
    before = _issue_count("too-many")
    response = await client.post(PATH, content=b'{"issues":["too-many"]}', headers=headers)
    assert response.status_code == 403
    assert _issue_count("too-many") == before


async def test_endpoint_rejects_bad_and_oversized_body(client: httpx.AsyncClient) -> None:
    bad = await client.post(PATH, content=b'{"issues":["other"]}', headers=WEB)
    big = await client.post(PATH, content=b"{" + b" " * MAX_REPORT_BYTES + b"}", headers=WEB)
    assert bad.status_code == 400
    assert big.status_code == 400


async def test_endpoint_rate_limit_still_204(client: httpx.AsyncClient) -> None:
    before = _issue_count("invalid-entry")
    before_dropped = _dropped()
    statuses = [
        (await client.post(PATH, content=b'{"issues":["invalid-entry"]}', headers=WEB)).status_code
        for _ in range(6)
    ]
    assert statuses == [204] * 6
    assert _issue_count("invalid-entry") == before + 5
    assert _dropped() == before_dropped + 1


@pytest.mark.parametrize("roles", [["user"], [], None])
async def test_endpoint_does_not_count_public_users(
    monkeypatch: pytest.MonkeyPatch, roles: list[str] | None
) -> None:
    # 공개 가입 일반 사용자가 Origin을 직접 써서 경보를 거짓으로 울리지 못한다 — 204로 받고 세지 않는다.
    monkeypatch.setattr(metrics, "_limiter", AdminRolesIssueLimiter())
    monkeypatch.setattr(settings, "pinvi_cors_allowed_origins", [ORIGIN])
    before = _issue_count("unknown-role")
    before_dropped = _dropped()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=_app(roles)), base_url="http://api.test"
    ) as public:
        response = await public.post(PATH, content=b'{"issues":["unknown-role"]}', headers=WEB)
    assert response.status_code == 204
    assert _issue_count("unknown-role") == before
    assert _dropped() == before_dropped


async def test_endpoint_counts_unknown_server_roles(monkeypatch: pytest.MonkeyPatch) -> None:
    # 서버에 모르는 역할만 있는 계정(DB 불일치)도 운영 신호라 센다.
    monkeypatch.setattr(metrics, "_limiter", AdminRolesIssueLimiter())
    monkeypatch.setattr(settings, "pinvi_cors_allowed_origins", [ORIGIN])
    before = _issue_count("unknown-role")
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=_app(["superuser"])), base_url="http://api.test"
    ) as staff:
        response = await staff.post(PATH, content=b'{"issues":["unknown-role"]}', headers=WEB)
    assert response.status_code == 204
    assert _issue_count("unknown-role") == before + 1


async def test_endpoint_requires_login() -> None:
    app = FastAPI()
    app.include_router(router)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.test"
    ) as anonymous:
        response = await anonymous.post(PATH, content=b'{"issues":["missing"]}', headers=WEB)
    assert response.status_code == 401


def test_common_counters_keep_document_semantics() -> None:
    from kortravelcommon.web.admin_roles_issues_metrics import admin_roles_issue_counters

    counters = admin_roles_issue_counters("pinvi_web")
    assert counters.issues is metrics.ADMIN_ROLES_ISSUES_TOTAL
    assert counters.reports_dropped is metrics.ADMIN_ROLES_ISSUE_REPORTS_DROPPED_TOTAL
    limiter = AdminRolesIssueLimiter(now=lambda: 0.0)
    issue = "unknown-role"
    name = "pinvi_web_admin_roles_issues_total"
    before = REGISTRY.get_sample_value(name, {"issue": issue})
    assert before is not None
    for _ in range(2):
        assert record_admin_roles_issues((issue,), "same-subject", limiter=limiter)
    assert REGISTRY.get_sample_value(name, {"issue": issue}) == before + 2
