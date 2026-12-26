"""`{ops}/dependencies`·`{ops}/resources`(Docker 메타데이터) 통합 시험 — 옛 `/admin/system/*`를 대신한다."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from kortravelcommon.ops.models import OpsContainer, OpsResources, OpsSourceStatus
from kortravelcommon.ops.resource_reader import ResourceReader, Snapshot

from app.models.user import User
from app.services import ops_system


async def _create_user(session_factory: Any, *, roles: list[str]) -> uuid.UUID:
    async with session_factory() as db:
        user = User(
            email=f"ops_system_{uuid.uuid4().hex[:8]}@pinvi.test",
            password_hash="x",
            nickname="시스템",
            status="active",
            roles=roles,
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return user.user_id


def _docker_container(name: str, service: str) -> OpsContainer:
    return OpsContainer(
        sampled=False,
        name=name,
        container_id="abc123def456",
        image=f"{service}:latest-main",
        service=service,
        status_text="Up 1 minute (healthy)",
        host=ops_system.DOCKER_HOST,
        cpu_pct=None,
        mem_bytes=None,
        mem_limit_bytes=None,
        net_rx_bps=None,
        net_tx_bps=None,
        state="running",
        health="healthy",
    )


def _docker_ok(containers: list[OpsContainer]) -> ops_system.DockerSnapshot:
    return ops_system.DockerSnapshot(
        ops_system._status(
            "docker", "Docker", ok=True, detail=f"{len(containers)}개 container 수집", latency_ms=5
        ),
        containers,
    )


async def test_dependencies_report_label_latency_and_docker(
    client: Any, session_factory: Any, auth_cookies: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def fake_probe_http(
        _client: Any, *, name: str, label: str, base_url: str, path: str
    ) -> Any:
        del base_url, path
        if name == "kor_travel_map_api":
            return ops_system._status(
                name, label, ok=False, detail="HTTP 503", reason="HTTP_503", latency_ms=12
            )
        return ops_system._status(name, label, ok=True, detail="응답 정상", latency_ms=12)

    async def fake_docker() -> ops_system.DockerSnapshot:
        return _docker_ok([_docker_container("pinvi-api-latest", "pinvi-api")])

    monkeypatch.setattr(ops_system, "probe_http", fake_probe_http)
    monkeypatch.setattr(ops_system, "collect_docker", fake_docker)
    operator = await _create_user(session_factory, roles=["user", "operator"])

    resp = await client.get("/admin/ops/dependencies", cookies=auth_cookies(str(operator)))

    assert resp.status_code == 200, resp.text
    assert resp.headers["cache-control"] == "no-store"
    assert "localhost" not in resp.text
    items = {item["name"]: item for item in resp.json()["data"]["items"]}
    assert list(items) == [
        "pinvi_api",
        "postgres",
        "pinvi_web",
        "dagster",
        "kor_travel_map_api",
        "rustfs",
        "docker",
    ]
    assert items["postgres"]["status"] == "ok" and items["postgres"]["label"] == "DB"
    assert items["kor_travel_map_api"] == {
        **items["kor_travel_map_api"],
        "status": "unavailable",
        "reason": "HTTP_503",
        "detail": "HTTP 503",
        "latency_ms": 12,
    }
    assert items["docker"]["detail"] == "1개 container 수집"


async def test_resources_merge_docker_metadata_into_sampled_containers(
    client: Any, session_factory: Any, auth_cookies: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = datetime.now(UTC)

    async def fake_read(self: ResourceReader) -> Snapshot:
        sampled = OpsContainer(
            name="pinvi-api-latest",
            host=ops_system.DOCKER_HOST,
            cpu_pct=1.5,
            mem_bytes=100,
            mem_limit_bytes=None,
            net_rx_bps=None,
            net_tx_bps=None,
            state=None,
            health=None,
        )
        data = OpsResources(
            hosts=None,
            containers=[sampled],
            concurrency=None,
            run_queue=None,
            db=None,
            valkey=None,
        )
        return data, [OpsSourceStatus(name="prometheus", status="ok", checked_at=now)], now

    async def fake_docker() -> ops_system.DockerSnapshot:
        return _docker_ok(
            [
                _docker_container("pinvi-api-latest", "pinvi-api"),
                _docker_container("other-app", "other"),
            ]
        )

    monkeypatch.setattr(ResourceReader, "read", fake_read)
    monkeypatch.setattr(ops_system, "collect_docker", fake_docker)
    admin = await _create_user(session_factory, roles=["user", "admin"])

    resp = await client.get("/admin/ops/resources", cookies=auth_cookies(str(admin)))

    assert resp.status_code == 200, resp.text
    body = resp.json()
    containers = body["data"]["containers"]
    assert [c["name"] for c in containers] == ["pinvi-api-latest", "other-app"]
    api = containers[0]
    assert api["sampled"] is True and api["cpu_pct"] == 1.5
    assert (api["image"], api["service"], api["status_text"], api["health"]) == (
        "pinvi-api:latest-main",
        "pinvi-api",
        "Up 1 minute (healthy)",
        "healthy",
    )
    assert containers[1]["sampled"] is False and containers[1]["cpu_pct"] is None
    sources = {s["name"]: s["status"] for s in body["meta"]["sources"]}
    assert sources == {"prometheus": "ok", "docker": "ok"}


async def test_system_reads_are_hidden_from_non_operators(
    client: Any, session_factory: Any, auth_cookies: Any
) -> None:
    user = await _create_user(session_factory, roles=["user"])
    for path in ("/admin/ops/dependencies", "/admin/ops/resources", "/admin/ops/panels"):
        resp = await client.get(path, cookies=auth_cookies(str(user)))
        assert resp.status_code == 404, path
    for path in ("/admin/system/summary", "/admin/system/detail"):
        resp = await client.get(path, cookies=auth_cookies(str(user)))
        assert resp.status_code == 404, path


def test_merge_keeps_unsampled_and_foreign_host_containers() -> None:
    foreign = OpsContainer(
        name="pinvi-api-latest",
        host="odroid",
        cpu_pct=None,
        mem_bytes=None,
        mem_limit_bytes=None,
        net_rx_bps=None,
        net_tx_bps=None,
        state=None,
        health=None,
    )
    docker = [_docker_container("pinvi-api-latest", "pinvi-api")]
    merged = ops_system.merge_containers([foreign], docker)
    assert merged is not None
    assert merged[0].image is None  # 다른 호스트 표본에는 이 socket의 메타데이터를 붙이지 않는다
    assert merged[1].name == "pinvi-api-latest" and merged[1].sampled is False
    assert ops_system.merge_containers(None, []) is None
