"""FastAPI 진입점.

자세히는 `docs/api/README.md` + `docs/conventions/coding-style.md` §2.4.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from kortravelcommon.ops.request_log import RequestLogMiddleware
from kortravelcommon.service_tokens import service_key_problems

from app import __version__
from app.api.v1 import api_router
from app.api.v1.admin.ops import collections_warm_lifespan
from app.api.v1.telegram_planner import planner_keys
from app.clients.kakao_local import kakao_local_client_lifespan
from app.clients.kor_travel_forest import kor_travel_forest_client_lifespan
from app.clients.kor_travel_geo import kor_travel_geo_client_lifespan
from app.clients.kor_travel_map import kor_travel_map_client_lifespan
from app.clients.kor_travel_map_admin import kor_travel_map_admin_client_lifespan
from app.clients.kor_travel_map_curation import (
    curation_cutover_mapping_service_client_lifespan,
    curation_snapshot_service_client_lifespan,
)
from app.clients.kor_travel_map_feature_request import feature_request_service_client_lifespan
from app.clients.kor_travel_transport import kor_travel_transport_client_lifespan
from app.clients.kor_travel_weather import kor_travel_weather_client_lifespan
from app.clients.kor_travel_weather_detail import kor_travel_weather_detail_client_lifespan
from app.clients.naver_local import naver_local_client_lifespan
from app.core.config import settings
from app.core.errors import http_exception_handler, validation_exception_handler
from app.core.logging import configure_logging, get_logger
from app.core.openapi import install_openapi
from app.core.ops_console import ops_telemetry_lifespan, request_client_key, request_sink
from app.middleware.admin_proxy import AdminProxyMiddleware
from app.middleware.geofence import GeofenceMiddleware, validate_geofence_configuration
from app.middleware.location_audit import LocationAuditMiddleware
from app.middleware.prometheus import (
    PrometheusMetricsMiddleware,
    metrics_access,
    prometheus_metrics,
)
from app.middleware.rate_limit import RateLimitMiddleware, rate_limit_config_warnings
from app.middleware.request_id import RequestIdMiddleware, StructlogRequestContextMiddleware
from app.middleware.security_headers import (
    SecurityHeadersMiddleware,
    security_headers_exception_handler,
)
from app.services.cache_target_sync_worker import cache_target_sync_worker_lifespan
from app.services.email_deliverability import email_config_warnings
from app.services.email_service import email_outbox_worker_lifespan
from app.services.encyclopedia import load_index
from app.services.feature_reference_reconciliation_worker import (
    feature_reference_reconciliation_worker_lifespan,
)
from app.services.ferry_ports import ferry_ports_lifespan
from app.services.fuel_unobserved import fuel_unobserved_lifespan
from app.services.landslide_notices import landslide_notices_lifespan
from app.services.location_audit import location_audit_outbox_worker_lifespan
from app.services.m05_activation_anchor import verify_m05_activation_database_anchor
from app.services.ops_console_bridge import ops_dagster_lifespan
from app.services.ops_console_live import ops_live_lifespan
from app.services.poi_research import poi_research_lifespan
from app.services.retention_scheduler import retention_schedule_worker_lifespan
from app.services.telegram_outbox import telegram_outbox_worker_lifespan


@asynccontextmanager
async def _background_workers(app: FastAPI) -> AsyncIterator[None]:
    async with (
        email_outbox_worker_lifespan(app),
        location_audit_outbox_worker_lifespan(app),
        telegram_outbox_worker_lifespan(app),
        poi_research_lifespan(app),
        # 90일 넘게 유가 자료에 없는 주유소 목록(6시간마다).
        fuel_unobserved_lifespan(app),
        ferry_ports_lifespan(app),
        cache_target_sync_worker_lifespan(app),
        feature_reference_reconciliation_worker_lifespan(app),
        # ADR-083 — 보존기한 파기 예약 실행(기본 꺼짐, 켜도 관리자 승인 24시간 뒤부터 실제 파기).
        retention_schedule_worker_lifespan(app),
    ):
        yield


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    configure_logging()
    await verify_m05_activation_database_anchor()
    log = get_logger("startup")
    log.info(
        "pinvi.api.start",
        version=__version__,
        environment=settings.pinvi_environment,
    )
    if problem := settings.admin_proxy_problem():
        log.error("pinvi.admin_login.unavailable", reason=problem)
    if key_problems := service_key_problems(planner_keys()):
        log.error("pinvi.telegram_planner.key_unusable", reasons=key_problems)
    for warning in validate_geofence_configuration():
        log.warning("pinvi.geofence.config_warning", warning=warning)
    for warning in email_config_warnings():
        log.warning("pinvi.email.config_warning", warning=warning)
    for warning in rate_limit_config_warnings():
        log.warning("pinvi.rate_limit.config_warning", warning=warning)
    # kor-travel-map OpenAPI HTTP client (ADR-026/027) — feature read/batch 경로.
    # 레거시 in-process Protocol stub(etl_bridge)은 T-175에서 제거됨.
    # admin client(T-180)는 사용자 제안 승인 시 `/v1/admin/features*` change API 호출.
    async with (
        # 공용 운영 콘솔 관측 기록(요청 로그·system 로그 큐, 보존 삭제) — 가장 먼저 열고 가장 나중에 닫는다.
        ops_telemetry_lifespan(app),
        # 공용 운영 콘솔 `WS {ops}/live` hub(원장 tailer는 구독자가 있을 때만 돈다).
        ops_live_lifespan(app),
        # Dagster GraphQL client(프로세스 수명)와 브리지 leader task(§6.1) — live hub 뒤에 연다(휘발 run 로그).
        ops_dagster_lifespan(app),
        # Dagster client가 열린 뒤에 둔다.
        collections_warm_lifespan(app),
        kor_travel_map_client_lifespan(app),
        kor_travel_map_admin_client_lifespan(app),
        feature_request_service_client_lifespan(app),
        curation_snapshot_service_client_lifespan(app),
        curation_cutover_mapping_service_client_lifespan(app),
        kor_travel_geo_client_lifespan(app),
        # ADR-068 — 날씨 유일 소스(T-362/T-363/T-364, 구 kor-travel-map 경로는
        # T-365에서 제거됨). T-368(지도 marker) flag가 꺼져 있어도 client는 항상
        # 준비해 둔다 — httpx.AsyncClient 하나 생성뿐이라 비용이 없다.
        kor_travel_weather_client_lifespan(app),
        # ADR-086 — 열어서 보는 장소 날씨 상세(weather service 표면). token이 없으면 client 없이(기능 꺼짐) 기동한다.
        kor_travel_weather_detail_client_lifespan(app),
        # ADR-086 — 주유소 상세 가격 비교·이력. 설정이 없으면 client 없이(기능 꺼짐) 기동한다.
        kor_travel_transport_client_lifespan(app),
        # ADR-088 — 숲·산 장소. 설정이 없으면 client 없이 기동하고 Map만 쓴다.
        kor_travel_forest_client_lifespan(app),
        # forest와 geo client가 열린 뒤에 둔다. 기본은 꺼져 있다.
        landslide_notices_lifespan(app),
        kakao_local_client_lifespan(app),
        naver_local_client_lifespan(app),
        _background_workers(app),
    ):
        app.state.enckc = await asyncio.to_thread(load_index)
        yield
    log.info("pinvi.api.stop")


app = FastAPI(
    title="Pinvi API",
    version=__version__,
    description="Pinvi v2 backend — `app` schema 소유. `feature` schema는 kor-travel-map.",
    lifespan=lifespan,
    # 운영에서는 문서 화면을 두지 않는다. `/openapi.json`은 남긴다.
    docs_url=None if settings.pinvi_environment == "production" else "/docs",
    redoc_url=None if settings.pinvi_environment == "production" else "/redoc",
)

app.add_middleware(LocationAuditMiddleware)
app.add_middleware(RateLimitMiddleware)
app.add_middleware(GeofenceMiddleware)
# common ops console §9: structlog 결박·요청 로그는 요청 ID 미들웨어 안쪽(같은 request id를 읽는다).
app.add_middleware(StructlogRequestContextMiddleware)
app.add_middleware(
    RequestLogMiddleware,
    sink=request_sink,
    client_key=request_client_key(),
    sample_rate=settings.pinvi_ops_request_log_sample_rate,
    slow_ms=settings.pinvi_ops_request_log_slow_ms,
)
app.add_middleware(RequestIdMiddleware)
app.add_middleware(PrometheusMetricsMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.pinvi_cors_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["ETag", "Retry-After", "X-Request-ID"],
)
app.add_middleware(SecurityHeadersMiddleware)
# 접속 주소와 관리자 표시를 정하므로 가장 바깥에 둔다.
app.add_middleware(AdminProxyMiddleware)

app.add_exception_handler(HTTPException, http_exception_handler)
app.add_exception_handler(RequestValidationError, validation_exception_handler)
# Unhandled errors → 500 carrying baseline security headers. Registered as a handler
# (not caught in SecurityHeadersMiddleware) so ServerErrorMiddleware still re-raises:
# the traceback is logged by the server and exception-propagation tests keep working. (#343)
app.add_exception_handler(Exception, security_headers_exception_handler)

if settings.pinvi_prometheus_metrics_enabled:
    app.add_api_route(
        settings.pinvi_prometheus_metrics_path,
        prometheus_metrics,
        methods=["GET"],
        dependencies=[Depends(metrics_access)],
        include_in_schema=False,
    )

app.include_router(api_router)
install_openapi(app)
