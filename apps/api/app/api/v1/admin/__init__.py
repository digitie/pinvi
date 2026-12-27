"""Admin API 라우터 — RBAC + audit chain."""

from fastapi import APIRouter

from app.api.v1.admin import (
    abuse,
    accounts,
    ai_places,
    api_checks,
    audit,
    backup,
    category_mappings,
    dedup_review,
    dsr,
    emails,
    etl,
    feature_reference_reconciliations,
    feature_requests,
    features,
    files,
    grafana,
    incidents,
    integrity,
    mcp_tokens,
    moderation,
    notice_plans,
    ops,
    pois,
    provider_sync,
    rbac,
    reset,
    retention,
    rustfs,
    seed,
    settings,
    stats,
    storage_retention,
    storage_uploads,
    trips,
    users,
)
from app.api.v1.admin.dev_safety import is_dev_safety_route_enabled

admin_router = APIRouter()
admin_router.include_router(accounts.router)
admin_router.include_router(abuse.router)
admin_router.include_router(api_checks.router)
admin_router.include_router(users.router)
admin_router.include_router(trips.router)
admin_router.include_router(pois.router)
admin_router.include_router(features.router)
admin_router.include_router(ai_places.router)
admin_router.include_router(feature_requests.router)
admin_router.include_router(feature_reference_reconciliations.router)
admin_router.include_router(category_mappings.router)
admin_router.include_router(dedup_review.router)
admin_router.include_router(provider_sync.router)
admin_router.include_router(integrity.router)
admin_router.include_router(files.router)
admin_router.include_router(grafana.router)
admin_router.include_router(incidents.router)
admin_router.include_router(dsr.router)
admin_router.include_router(moderation.router)
admin_router.include_router(audit.router)
admin_router.include_router(stats.router)
admin_router.include_router(emails.router)
admin_router.include_router(backup.router)
admin_router.include_router(mcp_tokens.router)
admin_router.include_router(rbac.router)
admin_router.include_router(rustfs.router)
admin_router.include_router(notice_plans.router)
admin_router.include_router(etl.router)
admin_router.include_router(ops.router)
admin_router.include_router(retention.router)
admin_router.include_router(storage_retention.router)
admin_router.include_router(storage_uploads.router)
admin_router.include_router(settings.router)

if is_dev_safety_route_enabled():
    admin_router.include_router(seed.router)
    admin_router.include_router(reset.router)
