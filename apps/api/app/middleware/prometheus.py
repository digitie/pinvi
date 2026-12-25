"""Prometheus HTTP metrics for FastAPI.

Route labels use FastAPI templates (for example ``/trips/{trip_id}``) instead of
raw URLs to keep Prometheus series cardinality bounded.
"""

from __future__ import annotations

import os
from collections.abc import Callable
from functools import lru_cache
from typing import Final, cast

from fastapi import HTTPException, Request
from kortravelcommon.pool_status import read_pool_status
from kortravelcommon.prometheus_http import HttpObservation, instrument_http, metric_route
from kortravelcommon.prometheus_multiprocess import SingleFlightRegistry, SingleFlightTimeout
from kortravelcommon.web.metrics_auth import bearer_metrics_dependency
from kortravelcommon.web.metrics_response import metrics_response
from prometheus_client import (
    CollectorRegistry,
    Counter,
    Gauge,
    Histogram,
    multiprocess,
)
from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from app.core.config import settings
from app.core.ops_console import publish_telemetry_metrics

UNKNOWN_ROUTE: Final[str] = "__unmatched__"

HTTP_REQUESTS_TOTAL = Counter(
    "pinvi_api_http_requests_total",
    "Total Pinvi API HTTP requests.",
    ("method", "route", "status_code"),
)
HTTP_REQUEST_DURATION_SECONDS = Histogram(
    "pinvi_api_http_request_duration_seconds",
    "Pinvi API HTTP request duration in seconds.",
    ("method", "route", "status_code"),
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0),
)
HTTP_REQUESTS_IN_PROGRESS = Gauge(
    "pinvi_api_http_requests_in_progress",
    "Pinvi API HTTP requests currently in progress.",
    ("method",),
    multiprocess_mode="livesum",
)
DB_POOL_CONNECTIONS = Gauge(
    "pinvi_api_db_pool_connections",
    "Pinvi SQLAlchemy DB pool connection counts by state.",
    ("state",),
    multiprocess_mode="livesum",
)


class PrometheusMetricsMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if not settings.pinvi_prometheus_metrics_enabled:
            return await call_next(request)
        if _is_excluded_path(request.url.path):
            return await call_next(request)

        def in_progress(method: str, delta: int) -> None:
            HTTP_REQUESTS_IN_PROGRESS.labels(method=method).inc(delta)

        def observe(sample: HttpObservation, response: Response | None) -> None:
            labels = {
                "method": sample.method,
                "route": _route_template(request),
                "status_code": str(sample.status_code),
            }
            HTTP_REQUESTS_TOTAL.labels(**labels).inc()
            HTTP_REQUEST_DURATION_SECONDS.labels(**labels).observe(sample.duration_seconds)

        return await instrument_http(
            request.method, lambda: call_next(request), observe, in_progress=in_progress
        )


#: `/metrics`에 거는 지표 전용 Bearer 토큰 확인. 설정한 토큰을 쓸 수 없으면 404, 요청의 토큰이 다르면 401이다.
metrics_access = bearer_metrics_dependency(lambda: settings.pinvi_metrics_token.get_secret_value())


async def prometheus_metrics() -> Response:
    if not settings.pinvi_prometheus_metrics_enabled:
        raise HTTPException(status_code=404)
    update_db_pool_metrics()
    publish_telemetry_metrics()
    directory = os.environ.get("PROMETHEUS_MULTIPROC_DIR")
    if not directory:
        return metrics_response()
    try:
        return await run_in_threadpool(_worker_response, directory)
    except SingleFlightTimeout:
        return Response(status_code=503)


def _is_excluded_path(path: str) -> bool:
    return path in settings.pinvi_prometheus_exclude_paths


def _route_template(request: Request) -> str:
    return metric_route(request.scope, unmatched=UNKNOWN_ROUTE)


@lru_cache(maxsize=1)
def _worker_registry(pid: int, directory: str) -> SingleFlightRegistry:
    """프로세스·디렉터리별로 겹치는 수집만 병합한다. 파일 수명은 진입점이 맡는다."""
    registry = CollectorRegistry()
    collector = cast(Callable[..., object], multiprocess.MultiProcessCollector)
    collector(registry, path=directory)
    return SingleFlightRegistry(registry, max_age_seconds=0)


def _worker_response(directory: str) -> Response:
    registry = _worker_registry(os.getpid(), directory)
    return metrics_response(cast(CollectorRegistry, registry))


def update_db_pool_metrics() -> None:
    """SQLAlchemy pool 상태를 scrape 직전에 gauge로 반영한다."""

    for state, value in _db_pool_snapshot().items():
        DB_POOL_CONNECTIONS.labels(state=state).set(value)


def _db_pool_snapshot() -> dict[str, float]:
    try:
        from app.db import session as db_session

        pool = db_session.engine.sync_engine.pool
    except Exception:
        pool = None

    status = read_pool_status(pool)
    return {
        "size": _pool_count(status.size),
        "checked_in": _pool_count(status.checkedin),
        "checked_out": _pool_count(status.checkedout),
        "overflow": _pool_count(status.overflow),
    }


def _pool_count(value: int | None) -> float:
    """관측 불가 항목만 0으로 갱신한다. 초기 풀의 음수 overflow는 원값을 쓴다."""
    if value is None:
        return 0.0
    try:
        return float(value)
    except OverflowError:
        return 0.0
