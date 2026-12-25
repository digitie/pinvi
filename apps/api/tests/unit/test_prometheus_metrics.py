"""Prometheus metrics middleware tests."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import FastAPI, Response
from fastapi.testclient import TestClient
from kortravelcommon.testing.prometheus import (
    assert_counter_preinitialized,
    assert_rules_metrics_exposed,
)
from pydantic import SecretStr

from app.core import admin_roles_issue_metrics
from app.core.config import settings
from app.middleware.prometheus import PrometheusMetricsMiddleware, prometheus_metrics
from app.services import realtime_metrics


def _client() -> TestClient:
    app = FastAPI()
    app.add_middleware(PrometheusMetricsMiddleware)

    @app.get("/items/{item_id}")
    async def read_item(item_id: str) -> dict[str, str]:
        return {"item_id": item_id}

    app.add_api_route("/metrics", prometheus_metrics, methods=["GET"], include_in_schema=False)
    return TestClient(app)


def test_prometheus_metrics_endpoint_emits_route_template_labels(
    monkeypatch,
) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(settings, "pinvi_prometheus_metrics_enabled", True)
    monkeypatch.setattr(settings, "pinvi_prometheus_exclude_paths", ["/metrics"])
    client = _client()

    response = client.get("/items/abc")
    assert response.status_code == 200

    metrics = client.get("/metrics")
    assert metrics.status_code == 200
    assert metrics.headers["content-type"].startswith("text/plain")
    rules = Path(__file__).resolve().parents[4] / "infra/prometheus/alerts.yml"
    assert_rules_metrics_exposed(rules, metrics.text)
    assert "pinvi_api_http_requests_total" in metrics.text
    assert 'route="/items/{item_id}"' in metrics.text
    assert 'status_code="200"' in metrics.text
    assert "pinvi_api_http_request_duration_seconds_bucket" in metrics.text
    assert "pinvi_api_db_pool_connections" in metrics.text
    assert 'state="checked_out"' in metrics.text


def test_probe_responses_are_not_counted_as_requests(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    """점검이 503을 받아도 서버 오류 경보가 세는 지표에는 들어가지 않는다."""
    monkeypatch.setattr(settings, "pinvi_prometheus_metrics_enabled", True)
    default = (
        type(settings)
        .model_fields["pinvi_prometheus_exclude_paths"]
        .get_default(call_default_factory=True)
    )
    monkeypatch.setattr(settings, "pinvi_prometheus_exclude_paths", default)
    app = FastAPI()
    app.add_middleware(PrometheusMetricsMiddleware)

    async def unavailable() -> Response:
        return Response(status_code=503)

    for path in ("/health", "/health/db", "/readyz", "/probe-control"):
        app.add_api_route(path, unavailable, methods=["GET"])
    app.add_api_route("/metrics", prometheus_metrics, methods=["GET"])
    with TestClient(app) as client:
        for path in ("/health", "/health/db", "/readyz", "/probe-control"):
            assert client.get(path).status_code == 503
        text = client.get("/metrics").text

    assert 'route="/probe-control"' in text
    for path in ("/health", "/health/db", "/readyz"):
        assert f'route="{path}"' not in text


def test_prometheus_metrics_endpoint_can_be_disabled(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(settings, "pinvi_prometheus_metrics_enabled", False)
    client = _client()

    response = client.get("/metrics")

    assert response.status_code == 404


def test_prometheus_metrics_endpoint_exports_websocket_metrics(
    monkeypatch,
) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(settings, "pinvi_prometheus_metrics_enabled", True)
    monkeypatch.setattr(settings, "pinvi_prometheus_exclude_paths", ["/metrics"])
    realtime_metrics.record_ws_connection_rejected(reason="token_missing")
    client = _client()

    response = client.get("/metrics")

    assert response.status_code == 200
    assert "pinvi_api_ws_connections_total" in response.text
    assert 'reason="token_missing"' in response.text


def test_prefixed_routes_and_unknown_methods_are_bounded(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    from fastapi import APIRouter

    monkeypatch.setattr(settings, "pinvi_prometheus_metrics_enabled", True)
    app = FastAPI()
    app.add_middleware(PrometheusMetricsMiddleware)
    router = APIRouter()

    @router.get("/places/{place_id}")
    async def place(place_id: str) -> str:
        return place_id

    app.include_router(router, prefix="/v1")
    app.add_api_route("/metrics", prometheus_metrics, methods=["GET"])
    with TestClient(app) as client:
        assert client.get("/v1/places/private-id?token=private-key").status_code == 200
        assert client.request("X-NONCE", "/missing/private-id").status_code == 404
        body = client.get("/metrics").text
    assert 'route="/v1/places/{place_id}"' in body
    assert 'method="other",route="__unmatched__",status_code="404"' in body
    assert all(raw not in body for raw in ("private-id", "private-key", "X-NONCE"))


def test_multiprocess_scrape_reads_each_new_snapshot(monkeypatch, tmp_path) -> None:  # type: ignore[no-untyped-def]
    from prometheus_client.core import GaugeMetricFamily

    from app.middleware import prometheus

    seen = []

    class Collector:
        def __init__(self, registry, *, path):
            self.path = path
            registry.register(self)

        def collect(self):
            seen.append(self.path)
            yield GaugeMetricFamily("test_snapshot", "수집 순서", value=len(seen))

    monkeypatch.setattr(prometheus.multiprocess, "MultiProcessCollector", Collector)
    monkeypatch.setattr(settings, "pinvi_prometheus_metrics_enabled", True)
    prometheus._worker_registry.cache_clear()
    try:
        with _client() as client:
            for name in ("a", "a", "b"):
                monkeypatch.setenv("PROMETHEUS_MULTIPROC_DIR", str(tmp_path / name))
                response = client.get("/metrics")
                assert response.status_code == 200
                assert f"test_snapshot {len(seen)}.0" in response.text
        assert seen == [str(tmp_path / name) for name in ("a", "a", "b")]
    finally:
        prometheus._worker_registry.cache_clear()


def test_slow_multiprocess_scrape_returns_503_to_waiter(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    from prometheus_client.core import GaugeMetricFamily

    from app.middleware import prometheus

    started, release = Event(), Event()

    class SlowCollector:
        def collect(self):
            started.set()
            assert release.wait(timeout=5)
            yield GaugeMetricFamily("slow_snapshot", "수집 완료", value=1)

    registry = prometheus.SingleFlightRegistry(
        SlowCollector(), max_age_seconds=0, wait_seconds=0.05
    )
    monkeypatch.setattr(prometheus, "_worker_registry", lambda pid, directory: registry)
    monkeypatch.setattr(settings, "pinvi_prometheus_metrics_enabled", True)
    monkeypatch.setenv("PROMETHEUS_MULTIPROC_DIR", "test-multiprocess")
    with _client() as client, ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(client.get, "/metrics")
        try:
            assert started.wait(timeout=5)
            waiter = client.get("/metrics")
            assert waiter.status_code == 503
            assert waiter.content == b""
            assert not first.done()
        finally:
            release.set()
        response = first.result(timeout=5)
        assert response.status_code == 200
        assert "slow_snapshot 1.0" in response.text
        assert client.get("/metrics").status_code == 200


def test_admin_issue_series_exist_in_fresh_scrape() -> None:
    from subprocess import check_output
    from sys import executable

    # 다른 시험의 전역 카운터 값이 최초 0 표본을 대신하지 않도록 격리한다.
    payload = check_output(
        [
            executable,
            "-c",
            "import os; os.environ.pop('PROMETHEUS_MULTIPROC_DIR', None); "
            "from app.core import admin_roles_issue_metrics; "
            "from prometheus_client import generate_latest; "
            "import sys; sys.stdout.buffer.write(generate_latest())",
        ]
    )
    assert_counter_preinitialized(
        payload,
        "pinvi_web_admin_roles_issues_total",
        {"issue": admin_roles_issue_metrics.ADMIN_ROLES_ISSUE_KINDS},
    )


TOKEN = "t" * 32


@pytest.mark.parametrize(
    ("configured", "header", "expected"),
    [
        (TOKEN, f"Bearer {TOKEN}", 200),
        (TOKEN, None, 401),
        (TOKEN, f"Bearer {TOKEN}x", 401),
        (TOKEN, f"Basic {TOKEN}", 401),
        ("", None, 404),
        ("", "Bearer ", 404),
        ("t" * 31, "Bearer " + "t" * 31, 404),
        ("t" * 20 + " " + "t" * 20, "Bearer " + "t" * 20 + " " + "t" * 20, 404),
    ],
)
def test_app_metrics_need_the_metrics_token(
    monkeypatch: pytest.MonkeyPatch, configured: str, header: str | None, expected: int
) -> None:
    from app.main import app

    monkeypatch.setattr(settings, "pinvi_metrics_token", SecretStr(configured))
    client = TestClient(app)
    response = client.get("/metrics", headers={"Authorization": header} if header else {})
    assert response.status_code == expected
    if expected == 200:
        assert "pinvi_api_http_requests_total" in response.text
    else:
        assert "pinvi_api" not in response.text
    if expected == 401:
        assert response.headers["www-authenticate"] == "Bearer"


def test_cors_exposes_response_headers() -> None:
    from app.main import app

    origin = settings.pinvi_cors_allowed_origins[0]
    response = TestClient(app).get("/health", headers={"Origin": origin})
    exposed = response.headers["access-control-expose-headers"].lower()
    assert {"etag", "retry-after", "x-request-id"} <= set(exposed.split(", "))
    assert response.headers["x-request-id"]
