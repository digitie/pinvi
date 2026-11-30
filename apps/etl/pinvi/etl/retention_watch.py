"""예약 자동 파기(ADR-083) 영수증 판정 — Dagster에 의존하지 않는 순수 함수.

`pinvi_pii_retention` asset(KST 05:30, 예약 04:45 뒤)이 이 판정으로 실패(run failure sensor 알림)와 정보성 알림(system
outbox)을 낸다. API 통합 시험이 실제 DB의 영수증으로 같은 함수를 돌린다.

판정은 **kill switch와 예약 실행이 모두 켜져 있을 때만** 한다(꺼진 배포에서는 경보를 내지 않는다).

- **승인이 유효할 때**(무장):
  - 가장 최근 예약 날짜(KST 어제 이후)의 범위별 영수증 중 `failed`가 있고, 그 뒤 같은 범위의 성공한 실행(관리자 수동
    포함)이 없으면 실패. 범위마다 따로 본다 — PII 실패가 같은 날 위치 성공에 가려지지 않는다(재리뷰 B1).
- **승인과 상관없이**: 마지막 예약 영수증이 2일 이상 지났거나 영수증이 하나도 없으면 실패(worker 멈춤) — worker는
  승인 전에도 매일 dry-run 영수증을 남긴다(운영 재리뷰 — 승인이 없을 때의 멈춤도 잡는다).
- **승인이 없을 때**: 승인·예약 실행 없이 예약 dry-run만 `PENDING_APPROVAL_ALARM_DAYS`일 연속 쌓였으면 실패 — 자동
  무효화(파기 로직 버전·기간 변경, 영수증 공백, 범위 급증, 승인자 권한 상실, 스위치를 내린 채 기동)로 파기가 멈췄는데
  아무도 재승인하지 않은 상태다(재리뷰 M-a).
- 최근 `AUTO_REVOCATION_LOOKBACK_DAYS`일 안의 자동 무효화는 영수증마다 한 번 정보성 알림을 낸다.

결정적 상태라 재시도해도 같은 답이다 — asset은 `Failure(allow_retries=False)`로 RetryPolicy를 건너뛴다.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any

PENDING_APPROVAL_ALARM_DAYS = 3
AUTO_REVOCATION_LOOKBACK_DAYS = 7
NOTICE_CATEGORY = "retention_approval_revoked"

_REVOCATION_REASONS = {
    "switch_off": "스위치를 내린 채 API가 떴다",
    "receipt_gap": "예약 영수증이 하루 넘게 빠졌다",
    "params_changed": "보존 기간 파라미터가 승인 때와 다르다",
    "app_changed": "파기 로직 버전·범주가 승인 때와 다르다(파기 동작이 바뀐 배포)",
    "scope_grew": "실행 시점 후보가 승인 범위보다 급증했다",
    "approver_lost_role": "승인자가 admin·cpo 권한을 잃었다",
}


@dataclass(frozen=True, slots=True)
class RetentionWatch:
    metadata: dict[str, Any]
    alarm: str | None = None
    notices: tuple[dict[str, Any], ...] = field(default_factory=tuple)


def pending_since(today_kst: date) -> date:
    """`SCHEDULED_RETENTION_STATE_SQL`의 `:pending_since` — 오늘을 포함한 최근 N일의 첫날."""
    return today_kst - timedelta(days=PENDING_APPROVAL_ALARM_DAYS - 1)


def judge_scheduled_retention(
    rows: Sequence[Mapping[str, Any]],
    state: Mapping[str, Any] | None,
    revocations: Sequence[Mapping[str, Any]] = (),
    *,
    today_kst: date,
    execute_enabled: bool,
    auto_execute_enabled: bool,
) -> RetentionWatch:
    switched_on = execute_enabled and auto_execute_enabled
    approved = bool(state is not None and state["approved"])
    armed = switched_on and approved
    metadata: dict[str, Any] = {"scheduled_retention_armed": armed}
    if not rows:
        metadata["scheduled_retention"] = "none"
    else:
        schedule_date = rows[0]["schedule_date"]
        metadata["scheduled_retention_date"] = str(schedule_date)
        metadata["scheduled_retention_scopes"] = {
            str(row["scope"]): f"{row['mode']}:{row['status']}" for row in rows
        }
    if not switched_on:
        return RetentionWatch(metadata=metadata)
    pending_days = int(state["pending_dry_run_days"] or 0) if state is not None else 0
    metadata["scheduled_retention_pending_dry_run_days"] = pending_days
    notices = tuple(_notice(row) for row in revocations)
    return RetentionWatch(
        metadata=metadata,
        alarm=_alarm(rows, armed=armed, pending_days=pending_days, today_kst=today_kst),
        notices=notices,
    )


def _alarm(
    rows: Sequence[Mapping[str, Any]], *, armed: bool, pending_days: int, today_kst: date
) -> str | None:
    if not rows:
        # 스위치가 켜졌는데 예약 영수증이 하나도 없다 — worker가 한 번도 돌지 않았다. 켠 직후 첫 점검(기동 약 10분 뒤)
        # 전에 이 판정이 돌면 한 번 나고 다음 날 사라진다.
        return "스위치가 켜졌는데 예약 파기 영수증이 하나도 없다 — API worker 확인"
    schedule_date: date = rows[0]["schedule_date"]
    if armed:
        failed = sorted(
            str(row["scope"]) for row in rows if row["status"] == "failed" and not row["resolved"]
        )
        if failed and schedule_date >= today_kst - timedelta(days=1):
            return f"예약 자동 파기 실패({schedule_date}, 범위 {', '.join(failed)}) — /admin/retention 영수증 확인"
    # 승인 여부와 상관없이 worker는 매일 영수증(실행 또는 dry-run)을 남긴다 — 2일 넘게 없으면 멈춘 것이다.
    if schedule_date <= today_kst - timedelta(days=2):
        return f"예약 파기 영수증이 {schedule_date} 뒤로 없다 — API worker 확인"
    if not armed and pending_days >= PENDING_APPROVAL_ALARM_DAYS:
        return (
            f"예약 파기가 승인 없이 dry-run만 {pending_days}일째 — /admin/retention에서 확인·재승인하거나 "
            "스위치를 내린다"
        )
    return None


def _notice(row: Mapping[str, Any]) -> dict[str, Any]:
    reason = str(row["approval_revoked_reason"] or "unknown")
    label = _REVOCATION_REASONS.get(reason, reason)
    revoked_at = row["approval_revoked_at"]
    text = (
        f"[PinVi] 예약 파기 승인이 자동으로 풀렸다 — {label}. 다시 승인할 때까지 dry-run만 남긴다 "
        "(/admin/retention)."
    )
    return {
        "audience": "admin",
        "text": text,
        "kind": NOTICE_CATEGORY,
        "retention_run_id": str(row["run_id"]),
        "reason": reason,
        "revoked_at": revoked_at.isoformat()
        if hasattr(revoked_at, "isoformat")
        else str(revoked_at),
    }
