"""PII 보존 기간 만료 후보 dry-run asset."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from dagster import Backoff, Field, RetryPolicy, asset
from sqlalchemy.ext.asyncio import AsyncConnection

from pinvi.etl.resources import PinviDatabaseResource
from pinvi.etl.sql.retention import LATEST_SCHEDULED_RETENTION_SQL as _LATEST_SCHEDULED_SQL
from pinvi.etl.sql.retention import PII_RETENTION_SUMMARY_SQL as _PII_RETENTION_SUMMARY_SQL

DEFAULT_USER_PII_GRACE_DAYS = 30
DEFAULT_SESSION_GRACE_DAYS = 30


@dataclass(frozen=True, slots=True)
class PiiRetentionCutoffs:
    generated_at: datetime
    user_pii_cutoff: datetime
    session_cutoff: datetime
    user_pii_grace_days: int
    session_grace_days: int

    def metadata(self) -> dict[str, Any]:
        return {
            "generated_at": self.generated_at.isoformat(),
            "user_pii_cutoff": self.user_pii_cutoff.isoformat(),
            "session_cutoff": self.session_cutoff.isoformat(),
            "user_pii_grace_days": self.user_pii_grace_days,
            "session_grace_days": self.session_grace_days,
        }


@dataclass(frozen=True, slots=True)
class PiiRetentionSummary:
    cutoffs: PiiRetentionCutoffs
    deleted_user_pii_candidates: int
    deleted_user_oauth_identity_candidates: int
    excluded_privileged_deleted_users: int
    expired_signup_verifications: int
    expired_password_reset_tokens: int
    old_revoked_sessions: int
    old_expired_sessions: int
    expired_oauth_login_states: int
    expired_mobile_oauth_exchanges: int

    @property
    def total_candidates(self) -> int:
        return (
            self.deleted_user_pii_candidates
            + self.deleted_user_oauth_identity_candidates
            + self.expired_signup_verifications
            + self.expired_password_reset_tokens
            + self.old_revoked_sessions
            + self.old_expired_sessions
            + self.expired_oauth_login_states
            + self.expired_mobile_oauth_exchanges
        )

    def result(self) -> dict[str, Any]:
        return {
            "dry_run": True,
            "total_candidates": self.total_candidates,
            "deleted_user_pii_candidates": self.deleted_user_pii_candidates,
            "expired_signup_verifications": self.expired_signup_verifications,
            "expired_password_reset_tokens": self.expired_password_reset_tokens,
            "old_revoked_sessions": self.old_revoked_sessions,
            "old_expired_sessions": self.old_expired_sessions,
        }

    def metadata(self) -> dict[str, Any]:
        return {
            **self.cutoffs.metadata(),
            **self.result(),
            "deleted_user_oauth_identity_candidates": (self.deleted_user_oauth_identity_candidates),
            "excluded_privileged_deleted_users": self.excluded_privileged_deleted_users,
            "expired_oauth_login_states": self.expired_oauth_login_states,
            "expired_mobile_oauth_exchanges": self.expired_mobile_oauth_exchanges,
        }


async def collect_pii_retention_summary(
    conn: AsyncConnection,
    *,
    now: datetime,
    user_pii_grace_days: int = DEFAULT_USER_PII_GRACE_DAYS,
    session_grace_days: int = DEFAULT_SESSION_GRACE_DAYS,
) -> PiiRetentionSummary:
    """파괴 작업 없이 PII 보존 기간 만료 후보만 집계합니다."""

    cutoffs = pii_retention_cutoffs(
        now=now,
        user_pii_grace_days=user_pii_grace_days,
        session_grace_days=session_grace_days,
    )
    row = (
        (
            await conn.execute(
                _PII_RETENTION_SUMMARY_SQL,
                {
                    "now": now,
                    "user_pii_cutoff": cutoffs.user_pii_cutoff,
                    "session_cutoff": cutoffs.session_cutoff,
                },
            )
        )
        .mappings()
        .one()
    )
    return pii_retention_summary_from_row(row, cutoffs=cutoffs)


def pii_retention_cutoffs(
    *,
    now: datetime,
    user_pii_grace_days: int = DEFAULT_USER_PII_GRACE_DAYS,
    session_grace_days: int = DEFAULT_SESSION_GRACE_DAYS,
) -> PiiRetentionCutoffs:
    return PiiRetentionCutoffs(
        generated_at=now,
        user_pii_cutoff=now - timedelta(days=user_pii_grace_days),
        session_cutoff=now - timedelta(days=session_grace_days),
        user_pii_grace_days=user_pii_grace_days,
        session_grace_days=session_grace_days,
    )


def pii_retention_summary_from_row(
    row: Mapping[str, Any],
    *,
    cutoffs: PiiRetentionCutoffs,
) -> PiiRetentionSummary:
    return PiiRetentionSummary(
        cutoffs=cutoffs,
        deleted_user_pii_candidates=_as_int(row["deleted_user_pii_candidates"]),
        deleted_user_oauth_identity_candidates=_as_int(
            row["deleted_user_oauth_identity_candidates"]
        ),
        excluded_privileged_deleted_users=_as_int(row["excluded_privileged_deleted_users"]),
        expired_signup_verifications=_as_int(row["expired_signup_verifications"]),
        expired_password_reset_tokens=_as_int(row["expired_password_reset_tokens"]),
        old_revoked_sessions=_as_int(row["old_revoked_sessions"]),
        old_expired_sessions=_as_int(row["old_expired_sessions"]),
        expired_oauth_login_states=_as_int(row["expired_oauth_login_states"]),
        expired_mobile_oauth_exchanges=_as_int(row["expired_mobile_oauth_exchanges"]),
    )


@asset(
    group_name="pinvi_retention",
    retry_policy=RetryPolicy(max_retries=3, delay=60, backoff=Backoff.EXPONENTIAL),
    # schema가 없으면 run config 없는 launch(스케줄·UI)에서 op_config가 None이 된다.
    config_schema={
        "user_pii_grace_days": Field(
            int, default_value=DEFAULT_USER_PII_GRACE_DAYS, is_required=False
        ),
        "session_grace_days": Field(
            int, default_value=DEFAULT_SESSION_GRACE_DAYS, is_required=False
        ),
    },
    description="PIPA/LBS 보존 기간 만료 후보를 dry-run metadata로 집계",
)
async def pinvi_pii_retention(  # type: ignore[no-untyped-def]
    context,
    db: PinviDatabaseResource,
) -> dict[str, Any]:
    current = datetime.now(UTC)
    user_pii_grace_days = int(
        context.op_config.get("user_pii_grace_days", DEFAULT_USER_PII_GRACE_DAYS)
    )
    session_grace_days = int(
        context.op_config.get("session_grace_days", DEFAULT_SESSION_GRACE_DAYS)
    )
    engine = db.create_engine()
    try:
        async with engine.connect() as conn:
            summary = await collect_pii_retention_summary(
                conn,
                now=current,
                user_pii_grace_days=user_pii_grace_days,
                session_grace_days=session_grace_days,
            )
            latest = (await conn.execute(_LATEST_SCHEDULED_SQL)).mappings().first()
    finally:
        await engine.dispose()

    context.add_output_metadata(summary.metadata())
    context.add_output_metadata(
        scheduled_retention_metadata(
            latest,
            today_kst=current.astimezone(ZoneInfo("Asia/Seoul")).date(),
            auto_execute_enabled=os.environ.get("PINVI_RETENTION_AUTO_EXECUTE_ENABLED", "")
            .strip()
            .lower()
            in {"1", "true", "yes", "on"},
        )
    )
    return summary.result()


def scheduled_retention_metadata(
    row: Mapping[str, Any] | None,
    *,
    today_kst: date | None = None,
    auto_execute_enabled: bool = False,
) -> dict[str, Any]:
    """마지막 예약 파기(ADR-083) 영수증을 metadata로. 알림을 태울 상태면 RuntimeError.

    - 마지막 예약 영수증이 `failed`면 실패.
    - 예약 실행을 켠 배포(`PINVI_RETENTION_AUTO_EXECUTE_ENABLED=true`)에서 마지막 예약 영수증이 없거나 2일 이상
      지났으면 실패 — worker가 멈춰도 조용히 지나가지 않게. 이 asset은 KST 05:30(예약 실행 04:45 뒤)에 돈다.
    """
    if row is None:
        if auto_execute_enabled:
            raise RuntimeError("예약 파기를 켰는데 예약 영수증이 하나도 없다 — API worker 확인")
        return {"scheduled_retention": "none"}
    schedule_date = row["schedule_date"]
    metadata = {
        "scheduled_retention_date": str(schedule_date),
        "scheduled_retention_mode": str(row["mode"]),
        "scheduled_retention_status": str(row["status"]),
    }
    if row["status"] == "failed":
        raise RuntimeError(f"예약 자동 파기 실패({schedule_date}) — /admin/retention 영수증 확인")
    if (
        auto_execute_enabled
        and today_kst is not None
        and schedule_date <= today_kst - timedelta(days=2)
    ):
        raise RuntimeError(f"예약 파기 영수증이 {schedule_date} 뒤로 없다 — API worker 확인")
    return metadata


def _as_int(value: Any) -> int:
    return int(value or 0)
