"""FastAPI v1 라우터 모음."""

from fastapi import APIRouter

from app.api.v1 import (
    admin_roles_issues,
    auth,
    features,
    geo,
    healthz,
    mobile,
    notice_plans,
    oauth,
    poi_place_details,
    poi_weather,
    pois,
    public,
    search,
    storage,
    telegram_notifications,
    telegram_planner,
    telegram_targets,
    transport,
    trip_telegram_targets,
    trip_weather,
    trips,
    users,
    weather_markers,
    ws,
)
from app.api.v1.admin import admin_router
from app.mcp.server import router as mcp_router
from app.webhooks import resend as resend_webhook

api_router = APIRouter()
api_router.include_router(healthz.router)
api_router.include_router(auth.router)
api_router.include_router(admin_roles_issues.router)
api_router.include_router(oauth.router)
api_router.include_router(users.router)
api_router.include_router(mobile.router)
api_router.include_router(telegram_targets.router)
api_router.include_router(telegram_notifications.router)
api_router.include_router(telegram_planner.router)
api_router.include_router(trip_telegram_targets.router)
api_router.include_router(trips.router)
api_router.include_router(trip_weather.router)
api_router.include_router(pois.router)
api_router.include_router(poi_weather.router)
api_router.include_router(poi_place_details.router)
api_router.include_router(ws.router)
api_router.include_router(notice_plans.router)
api_router.include_router(public.router)
api_router.include_router(features.router)
api_router.include_router(weather_markers.router)
api_router.include_router(transport.router)
api_router.include_router(geo.geo_router)
api_router.include_router(geo.regions_router)
api_router.include_router(search.router)
api_router.include_router(storage.router)
api_router.include_router(mcp_router)
api_router.include_router(resend_webhook.router)
api_router.include_router(admin_router)
