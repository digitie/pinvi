"""PinVi 앱 상태 패널 `GET {ops}/panels`(common ops-console-parity §2.5·§3.4 G9).

옛 `/admin/etl` 요약 카드(Email·Telegram outbox, PII 보존, 감사 보존, 위치 로그 archive dry-run)를 common
`OpsStatusPanel`로 낸다. 값·임계·tone은 PinVi가 정하고(`admin_etl.build_*_summary` 계산 그대로) 화면은 공용
`OpsStatusPanels`가 그린다. 패널 하나의 조회가 실패해도 나머지는 낸다 — 실패한 패널은 `unknown` + 값 null("확인 불가")이고
`meta.sources`에 `panel:<key>`를 `unavailable`로 싣는다(오류 원문 없음).

Telegram outbox는 0117부터 common `ops_console.ops_outbox`(channel `telegram`) + 일정 알림 전달 표다.
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Literal

from kortravelcommon.ops.models import (
    OpsPanelMetric,
    OpsSourceStatus,
    OpsStatusPanel,
    OpsStatusPanelList,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import session as db_session
from app.schemas.admin import (
    AdminAuditRetentionSummary,
    AdminEmailOutboxSummary,
    AdminLocationLogArchiveSummary,
    AdminPiiRetentionSummary,
    AdminTelegramOutboxSummary,
)
from app.services import admin_etl

_log = logging.getLogger("pinvi.ops_console.panels")

Tone = Literal["neutral", "info", "success", "warning", "destructive"]
State = Literal["ok", "warning", "error", "unknown"]


def _metric(
    key: str, label: str, value: float | None, *, tone: Tone | None = None, unit: str | None = None
) -> OpsPanelMetric:
    return OpsPanelMetric(key=key, label=label, value=value, unit=unit, tone=tone)


def _alarm(value: int, tone: Tone = "warning") -> Tone | None:
    return tone if value > 0 else None


def email_panel(summary: AdminEmailOutboxSummary, now: datetime) -> OpsStatusPanel:
    state: State = "warning" if summary.stuck_pending or summary.retry_exhausted else "ok"
    return OpsStatusPanel(
        key="email_outbox",
        label="Email outbox",
        state=state,
        checked_at=now,
        metrics=[
            _metric("pending_due", "due", summary.pending_due),
            _metric("pending_backoff", "backoff", summary.pending_backoff),
            _metric(
                "stuck_pending", "stuck", summary.stuck_pending, tone=_alarm(summary.stuck_pending)
            ),
            _metric(
                "retry_exhausted",
                "retry exhausted",
                summary.retry_exhausted,
                tone=_alarm(summary.retry_exhausted, "destructive"),
            ),
            _metric("failed", "failed", summary.failed),
            _metric("bounced", "bounced", summary.bounced),
            _metric("complained", "complained", summary.complained),
            _metric("delivery_delayed", "delivery delayed", summary.delivery_delayed),
        ],
        notes=[
            f"stuck 기준 {summary.stuck_threshold_minutes}분 · 최대 {summary.max_attempts}회 · "
            f"template 통계 {summary.template_window_hours}시간",
        ],
        details={
            "oldest_pending_scheduled_at": _iso(summary.oldest_pending_scheduled_at),
            "template_stats": [item.model_dump(mode="json") for item in summary.template_stats],
        },
    )


def telegram_panel(summary: AdminTelegramOutboxSummary, now: datetime) -> OpsStatusPanel:
    state: State = "warning" if summary.stuck_pending or summary.retry_exhausted else "ok"
    return OpsStatusPanel(
        key="telegram_outbox",
        label="Telegram outbox",
        state=state,
        checked_at=now,
        metrics=[
            _metric("pending_due", "due", summary.pending_due),
            _metric("pending_backoff", "backoff", summary.pending_backoff),
            _metric(
                "stuck_pending", "stuck", summary.stuck_pending, tone=_alarm(summary.stuck_pending)
            ),
            _metric(
                "retry_exhausted",
                "retry exhausted",
                summary.retry_exhausted,
                tone=_alarm(summary.retry_exhausted, "destructive"),
            ),
            _metric("sent", "sent", summary.sent),
            _metric("skipped", "skipped", summary.skipped),
            _metric("failed", "failed", summary.failed),
        ],
        notes=[
            f"stuck 기준 {summary.stuck_threshold_minutes}분 · 최대 {summary.max_attempts}회 · "
            f"분류 통계 {summary.category_window_hours}시간",
            "시스템 알림(ops_console.ops_outbox) + 일정 알림 전달",
        ],
        details={
            "oldest_pending_scheduled_at": _iso(summary.oldest_pending_scheduled_at),
            "category_stats": [item.model_dump(mode="json") for item in summary.category_stats],
        },
    )


def pii_panel(summary: AdminPiiRetentionSummary, now: datetime) -> OpsStatusPanel:
    return OpsStatusPanel(
        key="pii_retention",
        label="PII retention",
        state="ok",
        checked_at=now,
        metrics=[
            _metric("total_candidates", "candidates", summary.total_candidates, tone="info"),
            _metric(
                "deleted_user_pii_candidates", "deleted users", summary.deleted_user_pii_candidates
            ),
            _metric(
                "sessions", "sessions", summary.old_revoked_sessions + summary.old_expired_sessions
            ),
            _metric(
                "tokens",
                "tokens",
                summary.expired_signup_verifications + summary.expired_password_reset_tokens,
            ),
            _metric(
                "oauth",
                "OAuth",
                summary.expired_oauth_login_states + summary.expired_mobile_oauth_exchanges,
            ),
            _metric(
                "excluded_privileged_deleted_users",
                "privileged excluded",
                summary.excluded_privileged_deleted_users,
            ),
        ],
        notes=[
            f"dry-run · 사용자 {summary.user_pii_grace_days}일 · 세션 {summary.session_grace_days}일",
        ],
        details=summary.model_dump(mode="json"),
    )


def audit_panel(summary: AdminAuditRetentionSummary, now: datetime) -> OpsStatusPanel:
    return OpsStatusPanel(
        key="audit_retention",
        label="Audit retention",
        state="ok",
        checked_at=now,
        metrics=[
            _metric(
                "admin_audit_pii_over_retention",
                "append-only skip",
                summary.admin_audit_pii_over_retention,
            ),
            _metric("audit_retention_days", "retention", summary.audit_retention_days, unit="일"),
        ],
        notes=[f"dry-run · policy {summary.policy} · cutoff {_iso(summary.audit_cutoff)}"],
    )


def location_archive_panel(
    summary: AdminLocationLogArchiveSummary, now: datetime
) -> OpsStatusPanel:
    bridge_broken = summary.chain_bridge_required and summary.bridge_anchor_matches is False
    state: State = (
        "error"
        if bridge_broken
        else "warning"
        if summary.archive_blocked_by_pending_outbox
        else "ok"
    )
    bridge = (
        ("일치" if summary.bridge_anchor_matches else "불일치")
        if summary.chain_bridge_required
        else "불필요"
    )
    return OpsStatusPanel(
        key="location_log_archive",
        label="Location log archive",
        state=state,
        checked_at=now,
        metrics=[
            _metric("total_candidates", "candidates", summary.total_candidates),
            _metric("active_rows_after_cutoff", "active rows", summary.active_rows_after_cutoff),
            _metric(
                "pending_outbox_before_cutoff",
                "pending outbox(cutoff 전)",
                summary.pending_outbox_before_cutoff,
                tone=_alarm(summary.pending_outbox_before_cutoff),
            ),
            _metric("pending_outbox_total", "pending outbox", summary.pending_outbox_total),
        ],
        notes=[
            f"dry-run · 보존 {summary.location_retention_months}개월 · cutoff "
            f"{_iso(summary.archive_cutoff)}",
            f"chain bridge {bridge} · tail {summary.archive_tail_log_id or '—'} · head "
            f"{summary.active_head_log_id or '—'}",
            f"archive blocked {'yes' if summary.archive_blocked_by_pending_outbox else 'no'}",
        ],
        details={
            "purpose_stats": [item.model_dump(mode="json") for item in summary.purpose_stats],
        },
    )


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


_LABELS = {
    "email_outbox": "Email outbox",
    "telegram_outbox": "Telegram outbox",
    "pii_retention": "PII retention",
    "audit_retention": "Audit retention",
    "location_log_archive": "Location log archive",
}

PanelBuilder = Callable[[AsyncSession, datetime], Awaitable[OpsStatusPanel]]


async def _email(db: AsyncSession, now: datetime) -> OpsStatusPanel:
    return email_panel(await admin_etl.build_email_outbox_summary(db, now=now), now)


async def _telegram(db: AsyncSession, now: datetime) -> OpsStatusPanel:
    return telegram_panel(await admin_etl.build_telegram_outbox_summary(db, now=now), now)


async def _pii(db: AsyncSession, now: datetime) -> OpsStatusPanel:
    return pii_panel(await admin_etl.build_pii_retention_summary(db, now=now), now)


async def _audit(db: AsyncSession, now: datetime) -> OpsStatusPanel:
    return audit_panel(await admin_etl.build_audit_retention_summary(db, now=now), now)


async def _location(db: AsyncSession, now: datetime) -> OpsStatusPanel:
    return location_archive_panel(
        await admin_etl.build_location_log_archive_summary(db, now=now), now
    )


BUILDERS: dict[str, PanelBuilder] = {
    "email_outbox": _email,
    "telegram_outbox": _telegram,
    "pii_retention": _pii,
    "audit_retention": _audit,
    "location_log_archive": _location,
}


async def build_panels() -> tuple[OpsStatusPanelList, list[OpsSourceStatus]]:
    """패널마다 짧은 읽기 transaction 하나(실패가 다른 패널을 막지 않게)."""
    items: list[OpsStatusPanel] = []
    sources: list[OpsSourceStatus] = []
    for key, build in BUILDERS.items():
        now = datetime.now(UTC)
        try:
            async with AsyncSession(db_session.engine) as db:
                items.append(await build(db, now))
        except Exception as exc:  # 예외 원문은 공개하지 않는다.
            _log.warning("ops panel %s failed: %s", key, type(exc).__name__)
            items.append(_unavailable(key, now))
            sources.append(
                OpsSourceStatus(
                    name=f"panel:{key}",
                    status="unavailable",
                    checked_at=now,
                    reason="QUERY_FAILED",
                )
            )
    return OpsStatusPanelList(items=items), sources


def _unavailable(key: str, now: datetime) -> OpsStatusPanel:
    return OpsStatusPanel(
        key=key,
        label=_LABELS[key],
        state="unknown",
        checked_at=now,
        notes=["요약을 계산하지 못했습니다."],
    )
