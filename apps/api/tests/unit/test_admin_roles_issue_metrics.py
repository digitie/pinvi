"""관리자 셸 역할 형식 오류 보고(`POST /auth/me/roles-issues`) — 라벨 집합·본문 검사·상한·Origin."""

from __future__ import annotations

import json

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
from app.core.deps import get_current_user_id

ORIGIN = "http://localhost:12805"
PATH = "/auth/me/roles-issues"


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
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_current_user_id] = lambda: "00000000-0000-0000-0000-000000000001"
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://api.test")


async def test_endpoint_counts_once_and_returns_204(client: httpx.AsyncClient) -> None:
    before = _issue_count("unknown-role")
    response = await client.post(
        PATH, content=b'{"issues":["unknown-role"]}', headers={"origin": ORIGIN}
    )
    assert response.status_code == 204
    assert response.headers["cache-control"] == "no-store"
    assert _issue_count("unknown-role") == before + 1


async def test_endpoint_accepts_beacon_text_plain(client: httpx.AsyncClient) -> None:
    before = _issue_count("missing")
    response = await client.post(
        PATH,
        content=b'{"issues":["missing"]}',
        headers={"origin": ORIGIN, "content-type": "text/plain;charset=UTF-8"},
    )
    assert response.status_code == 204
    assert _issue_count("missing") == before + 1


@pytest.mark.parametrize("headers", [{}, {"origin": "https://evil.example"}, {"origin": "null"}])
async def test_endpoint_requires_allowed_origin(
    client: httpx.AsyncClient, headers: dict[str, str]
) -> None:
    before = _issue_count("too-many")
    response = await client.post(PATH, content=b'{"issues":["too-many"]}', headers=headers)
    assert response.status_code == 403
    assert _issue_count("too-many") == before


async def test_endpoint_rejects_bad_and_oversized_body(client: httpx.AsyncClient) -> None:
    bad = await client.post(PATH, content=b'{"issues":["other"]}', headers={"origin": ORIGIN})
    big = await client.post(
        PATH, content=b"{" + b" " * MAX_REPORT_BYTES + b"}", headers={"origin": ORIGIN}
    )
    assert bad.status_code == 400
    assert big.status_code == 400


async def test_endpoint_rate_limit_still_204(client: httpx.AsyncClient) -> None:
    before = _issue_count("invalid-entry")
    before_dropped = _dropped()
    statuses = [
        (
            await client.post(
                PATH, content=b'{"issues":["invalid-entry"]}', headers={"origin": ORIGIN}
            )
        ).status_code
        for _ in range(6)
    ]
    assert statuses == [204] * 6
    assert _issue_count("invalid-entry") == before + 5
    assert _dropped() == before_dropped + 1


async def test_endpoint_requires_login() -> None:
    app = FastAPI()
    app.include_router(router)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.test"
    ) as anonymous:
        response = await anonymous.post(
            PATH, content=b'{"issues":["missing"]}', headers={"origin": ORIGIN}
        )
    assert response.status_code == 401
