"""SQLAlchemy 2 declarative base + metadata.

`app` schema에만 한정. `feature` / `provider_sync`는 라이브러리 (ADR-003).
"""

from __future__ import annotations

from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase

NAMING_CONVENTION = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s",
    "pk": "pk_%(table_name)s",
}

metadata = MetaData(schema="app", naming_convention=NAMING_CONVENTION)


class Base(DeclarativeBase):
    metadata = metadata


# 모델 import — Alembic autogenerate에 필요.
# (각 모듈이 Base를 상속하면 metadata에 자동 등록됨)
from app.models import (  # noqa: E402,F401
    admin_account,
    attachment,
    audit,
    cache_target_sync,
    category_mapping,
    comment,
    companion,
    curated_plan,
    data_integrity,
    dsr,
    email_deliverability,
    email_queue,
    feature_reference_reconciliation,
    feature_suggestion,
    kasi,
    map_auth,
    mcp_token,
    moderation,
    oauth_identity,
    place_ai,
    place_ai_questions,
    poi,
    poi_place_detail,
    poi_research,
    rate_limit,
    security,
    session,
    share_link,
    storage_lifecycle,
    storage_settings,
    telegram_notification,
    telegram_target,
    trip,
    trip_day,
    trip_join,
    trip_telegram_target,
    user,
    user_consent,
    user_consent_event,
    user_email_verification,
    weather_location_link,
)
