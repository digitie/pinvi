"""`pinvi-deploy-check` — Manager와 맞춘 출력과 종료 코드."""

from __future__ import annotations

import json

import httpx
import pytest
from pydantic import SecretStr

from app.commands import deploy_check
from app.core.config import settings
from tests.unit.test_kor_travel_map_admin_client import _client, _ops_meta
from tests.unit.test_kor_travel_map_ops_projection import _dataset_grid

TOKEN = "ops-read-token-that-must-not-leak"


def _run(monkeypatch, capsys, handler) -> tuple[int, dict[str, object]]:  # type: ignore[no-untyped-def]
    methods: list[str] = []

    def record(request: httpx.Request) -> httpx.Response:
        methods.append(request.method)
        return handler(request)

    monkeypatch.setattr(
        deploy_check,
        "create_kor_travel_map_admin_client",
        lambda _settings: _client(record, ops_read_token=TOKEN),
    )
    code = deploy_check.main()
    out, err = capsys.readouterr()
    assert set(methods) <= {"GET"}
    assert TOKEN not in out + err
    return code, json.loads(out)


def _healthy(request: httpx.Request) -> httpx.Response:
    if request.url.path == "/v1/ops/datasets":
        return httpx.Response(200, json={"data": _dataset_grid(), "meta": _ops_meta()})
    return httpx.Response(503, json={})


@pytest.mark.parametrize(("secret", "problem"), [(None, None), ("short", "invalid")])
def test_success_prints_both_screens(monkeypatch, capsys, secret, problem) -> None:
    if secret is not None:
        monkeypatch.setattr(settings, "pinvi_admin_proxy_secret", SecretStr(secret))
    code, result = _run(monkeypatch, capsys, _healthy)
    assert code == 0
    assert set(result) == {"etl_summary", "provider_sync", "admin_login"}
    assert result["provider_sync"]["data"]["total"] == 1
    assert result["etl_summary"]["data"]["kor_travel_map"]["status"] == "degraded"
    assert result["admin_login"] == problem


def _refuse(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError(f"no route to {request.url}")


@pytest.mark.parametrize(
    ("handler", "fault"),
    [
        (_refuse, "map_unreachable"),
        (lambda _: httpx.Response(502, text="private body"), "map_unreachable"),
        (lambda _: httpx.Response(401, json={}), "map_denied"),
        (lambda _: httpx.Response(403, json={}), "map_denied"),
        (lambda _: httpx.Response(404, json={}), "map_contract"),
        (lambda _: httpx.Response(200, text="private body"), "map_contract"),
        (lambda _: httpx.Response(200, json={"data": {}, "meta": _ops_meta()}), "map_contract"),
    ],
)
def test_map_failure_names_only_the_kind(monkeypatch, capsys, handler, fault) -> None:
    code, result = _run(monkeypatch, capsys, handler)
    assert (code, result) == (3, {"fault": fault, "admin_login": None})


def test_slow_map_is_cut(monkeypatch, capsys) -> None:
    monkeypatch.setattr(deploy_check, "_TIMEOUT_SECONDS", 0.0)
    assert _run(monkeypatch, capsys, _healthy)[1]["fault"] == "map_unreachable"
