"""Admin retention execution service (T-276)."""

from __future__ import annotations

import json
import logging
import uuid
from contextlib import suppress
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.schemas.admin import (
    AdminAuditRetentionSummary,
    AdminLocationLogArchiveSummary,
    AdminPiiRetentionSummary,
    AdminRecordRetentionSummary,
    AdminRetentionRun,
    AdminRetentionSummary,
)
from app.services import rustfs_admin
from app.services.admin_etl import (
    build_audit_retention_summary,
    build_location_log_archive_summary,
    build_pii_retention_summary,
)
from app.services.admin_sorts import (
    AdminRetentionRunSort,
    SortOrder,
    admin_retention_run_order_sql,
)
from app.services.attachment_retention import retention_status
from app.services.record_retention import (
    build_record_retention_summary,
    execute_location_archive_purge,
    execute_record_retention,
    execute_withdrawn_content,
    purge_processed_location_outbox,
)
from app.services.retention_guard import (
    age_guarded_growth,
    app_fingerprint,
    retention_params,
    scope_growth,
)

RetentionScope = Literal["all", "pii", "location"]
RetentionTrigger = Literal["admin", "schedule"]

KST = ZoneInfo("Asia/Seoul")
#: 수동 실행이 가리킬 수 있는 dry-run의 최대 나이(재리뷰 — 승인 없는 수동 경로도 최근 숫자를 보고 실행한다).
MANUAL_DRY_RUN_MAX_AGE = timedelta(hours=24)


class RetentionExecutionError(Exception):
    code = "RETENTION_EXECUTION_ERROR"

    def __init__(self, message: str, *, run_id: uuid.UUID | None = None) -> None:
        super().__init__(message)
        #: 실제로 파괴 작업을 시도한 run의 id. kill-switch/confirm-phrase/동시실행 precheck처럼
        #: run을 만들기도 전에 막힌 경우는 `None`이다 — 그래도 라우트는 admin_audit_log 행을 남긴다
        #: (T-342). "누가 언제 시도했는가"는 막혔더라도 감사 가치가 있다 — 특히 kill-switch가
        #: 반복적으로 우회 시도되는지 같은 신호는 실행이 성공했는지와 무관하게 중요하다.
        self.run_id = run_id


class RetentionKillSwitchDisabledError(RetentionExecutionError):
    code = "RETENTION_KILL_SWITCH_DISABLED"


class RetentionConfirmPhraseError(RetentionExecutionError):
    code = "RETENTION_CONFIRM_PHRASE_INVALID"


class RetentionPrecheckError(RetentionExecutionError):
    code = "RETENTION_PRECHECK_FAILED"


class RetentionDryRunInvalidError(RetentionPrecheckError):
    """수동 실행이 가리킨 dry-run이 없거나, 오래됐거나(24시간), 범위·기간·앱 버전이 지금과 다르다."""

    code = "RETENTION_DRY_RUN_INVALID"


class RetentionScopeGrewError(RetentionPrecheckError):
    """실행 시점 후보가 승인·dry-run 스냅샷보다 급증했다(`retention_guard.scope_growth`). 재확인이 필요하다."""

    code = "RETENTION_SCOPE_GREW"

    def __init__(self, message: str, *, grew: list[str]) -> None:
        super().__init__(message)
        self.grew = grew


logger = logging.getLogger(__name__)

#: 동시 execute 방지용 advisory lock (T-343). `admin_audit.py`의 감사 체인 락과 다른 네임스페이스를
#: 쓴다 — 서로 무관한 두 직렬화를 하나로 묶으면 관계없는 admin 작업까지 서로 기다리게 된다.
_RETENTION_EXECUTE_LOCK_NAMESPACE = 0x52544E58  # "RTNX"
_RETENTION_EXECUTE_LOCK_RESOURCE = 0x45584543  # "EXEC"


async def build_retention_summary(
    db: AsyncSession,
    *,
    now: datetime | None = None,
    page_size: int = 10,
) -> AdminRetentionSummary:
    current = now or datetime.now(UTC)
    settings = get_settings()
    pii = await build_pii_retention_summary(db, now=current)
    audit = await build_audit_retention_summary(db, now=current)
    location = await build_location_log_archive_summary(db, now=current)
    record = await build_record_retention_summary(
        db, now=current, user_pii_cutoff=pii.user_pii_cutoff
    )
    return AdminRetentionSummary(
        generated_at=current,
        execute_enabled=settings.pinvi_retention_execute_enabled,
        # 실제 확인 문구는 `<이 값> <dry-run id 앞 8자리>`다 — 직전 dry-run을 가리켜야만 실행된다(재리뷰).
        confirm_phrase=settings.pinvi_retention_execute_confirm_phrase,
        pii_retention=pii,
        audit_retention=audit,
        location_log_archive=location,
        record_retention=record,
        schedule_approved_at=await db.scalar(
            text(
                "SELECT max(approved_at) FROM app.retention_runs "
                "WHERE trigger = 'schedule' AND status = 'approved' "
                "AND approval_revoked_at IS NULL"
            )
        ),
        auto_execute_enabled=bool(
            settings.pinvi_retention_execute_enabled
            and getattr(settings, "pinvi_retention_auto_execute_enabled", False)
        ),
        latest_runs=await list_retention_runs(db, page_size=page_size),
    )


async def list_retention_runs(
    db: AsyncSession,
    *,
    page_size: int = 20,
    sort: AdminRetentionRunSort | None = None,
    order: SortOrder = "asc",
) -> list[AdminRetentionRun]:
    rows = (
        await db.execute(
            text(
                f"SELECT {_RUN_COLUMNS} FROM app.retention_runs "  # noqa: S608 - 고정 컬럼
                f"ORDER BY {admin_retention_run_order_sql(sort, order)} LIMIT :page_size"
            ),
            {"page_size": page_size},
        )
    ).mappings()
    return [_run_from_row(row) for row in rows]


async def create_retention_dry_run(
    db: AsyncSession,
    *,
    actor_user_id: uuid.UUID | None,
    scope: RetentionScope,
    access_reason: str,
    now: datetime | None = None,
    trigger: RetentionTrigger = "admin",
    schedule_date: date | None = None,
) -> AdminRetentionRun:
    current = now or datetime.now(UTC)
    pii, audit, location, record = await _collect_candidates(db, scope=scope, now=current)
    trash = await _trash_purge_candidates(db) if scope in ("all", "pii") else None
    snapshot = _candidate_snapshot(pii, audit, location, record, scope=scope, trash=trash)
    row = (
        (
            await db.execute(
                _INSERT_RUN_SQL,
                {
                    "mode": "dry_run",
                    "scope": scope,
                    "status": "dry_run",
                    "candidate_snapshot": _json(snapshot),
                    "result": _json({"dry_run": True}),
                    "kill_switch_enabled": False,
                    "confirm_phrase": None,
                    "access_reason": access_reason,
                    "actor_user_id": actor_user_id,
                    "trigger": trigger,
                    "schedule_date": schedule_date,
                    "started_at": None,
                    "completed_at": current,
                    "error_message": None,
                },
            )
        )
        .mappings()
        .one()
    )
    return _run_from_row(row)


async def execute_retention(
    db: AsyncSession,
    *,
    actor_user_id: uuid.UUID | None,
    scope: RetentionScope,
    access_reason: str,
    confirm_phrase: str | None,
    now: datetime | None = None,
    trigger: RetentionTrigger = "admin",
    schedule_date: date | None = None,
    audit_actor_user_id: uuid.UUID | None = None,
    dry_run_id: uuid.UUID | None = None,
    baseline_snapshot: dict[str, Any] | None = None,
) -> tuple[AdminRetentionRun, list[str]]:
    """파기 실행. 관리자 실행은 직전 dry-run과 그 id가 든 확인 문구가, 예약 실행(ADR-083)은 승인한 dry-run이 연다.

    - kill-switch는 두 경로 모두에 걸린다 — 끄면 예약 실행도 멈춘다.
    - `dry_run_id`(관리자 라우트는 늘 준다): 24시간 안의 같은 범위 관리자 dry-run이어야 하고, 확인 문구는
      `<설정 문구> <dry-run id 앞 8자리>`다. 그 스냅샷이 범위 비교 기준이 된다.
    - `baseline_snapshot`(예약 실행): 승인한 dry-run 스냅샷. 기간·앱 버전이 다르거나 후보가 급증하면 실행하지 않는다.
    """
    current = now or datetime.now(UTC)
    settings = get_settings()
    if not settings.pinvi_retention_execute_enabled:
        raise RetentionKillSwitchDisabledError("retention execute kill-switch is disabled")
    if trigger == "admin":
        expected = settings.pinvi_retention_execute_confirm_phrase
        if dry_run_id is not None:
            expected = f"{expected} {str(dry_run_id)[:8]}"
            baseline_snapshot = await _manual_dry_run_baseline(
                db, dry_run_id=dry_run_id, scope=scope, now=current
            )
        if confirm_phrase != expected:
            raise RetentionConfirmPhraseError("retention execute confirm phrase mismatch")

    pii, audit, location, record = await _collect_candidates(db, scope=scope, now=current)
    _assert_location_precheck(location, scope=scope)
    trash = await _trash_purge_candidates(db) if scope in ("all", "pii") else None
    snapshot = _candidate_snapshot(pii, audit, location, record, scope=scope, trash=trash)
    if baseline_snapshot is not None:
        _assert_same_basis(baseline_snapshot, snapshot)
        grew = scope_growth(baseline_snapshot, snapshot, scope=scope)
        if grew:
            raise RetentionScopeGrewError(
                "retention candidates grew beyond the approved snapshot: " + ", ".join(grew),
                grew=grew,
            )
        noted = age_guarded_growth(baseline_snapshot, snapshot, scope=scope)
        if noted:
            logger.warning("retention.age_guarded_scope_grew items=%s", ", ".join(noted))
    await _assert_no_concurrent_execution(db)
    # 영수증 행은 **파괴적 작업과 같은 트랜잭션에 두지 않는다**(T-338). 같이 두면 실패 시 라우트의
    # `rollback()`이 작업과 함께 영수증까지 지워, "무엇을 시도했고 어디서 멈췄는가"가 남지 않는다.
    # 먼저 독립적으로 커밋해 두면 이후 어떤 롤백에도 살아남는다.
    run = (
        (
            await db.execute(
                _INSERT_RUN_SQL,
                {
                    "mode": "execute",
                    "scope": scope,
                    "status": "executing",
                    "candidate_snapshot": _json(snapshot),
                    "result": _json({}),
                    "kill_switch_enabled": True,
                    "confirm_phrase": confirm_phrase,
                    "access_reason": access_reason,
                    "actor_user_id": actor_user_id,
                    "trigger": trigger,
                    "schedule_date": schedule_date,
                    "started_at": current,
                    "completed_at": None,
                    "error_message": None,
                },
            )
        )
        .mappings()
        .one()
    )
    run_id = run["run_id"]
    await db.commit()

    try:
        # 이 트랜잭션의 세션을 `pg_stat_activity`에서 찾을 수 있게 이름을 붙인다(T-344). 이전에는
        # runbook §5.2가 "실행 중인지 확인한다"고만 적고 그걸 확인할 수단이 없었다 — 이 GUC가 그 수단
        # 이다. `is_local=true`라 이 트랜잭션이 끝나면 세션의 다음 트랜잭션(예: 실패 복구용
        # rollback+commit)에는 남지 않는다.
        #
        # "pinvi-retention-execute:" (25자) + UUID(36자) = 61자. PostgreSQL `application_name`은
        # NAMEDATALEN 기본값상 63바이트에서 잘리므로(`test_session_timeout_settings.py`와 같은 방식
        # 으로 `test_admin_retention_diagnostics.py`가 실측 확인한다) 여유가 2바이트뿐이지만, run_id가
        # UUID 고정 길이라 넘칠 일이 없다.
        await db.execute(
            text("SELECT set_config('application_name', :name, true)"),
            {"name": f"pinvi-retention-execute:{run_id}"},
        )
        # 파괴 트랜잭션은 다른 요청의 잠금을 오래 기다리지 않는다(ADR-083) — 기다리다 실패하면 영수증이 failed가
        # 되고 다음 실행이 다시 시도한다. 사용자 요청을 줄 세우는 것보다 낫다.
        await db.execute(text("SELECT set_config('lock_timeout', '5s', true)"))
        result: dict[str, Any] = {}
        avatar_storage_keys: list[str] = []
        if scope in ("all", "pii") and pii is not None:
            # 탈퇴 회원 콘텐츠(ADR-083)는 익명화 **전에** 처리한다 — 같은 후보 기준을 같은 스냅샷으로 본다.
            result["withdrawn_content"] = await execute_withdrawn_content(
                db,
                now=current,
                user_pii_cutoff=pii.user_pii_cutoff,
                audit_actor_user_id=audit_actor_user_id
                if audit_actor_user_id is not None
                else actor_user_id,
            )
            pii_result, avatar_storage_keys = await _execute_pii_retention(db, pii=pii, now=current)
            result["pii"] = pii_result
            result["records"] = await execute_record_retention(
                db, now=current, user_pii_cutoff=pii.user_pii_cutoff
            )
        if scope in ("all", "location"):
            location_result: dict[str, Any] = dict(
                await _execute_location_archive(db, location=location, run_id=run_id)
            )
            location_result.update(
                await execute_location_archive_purge(db, now=current, run_id=run_id)
            )
            result["location"] = location_result
        if audit:
            result["skipped_admin_audit_pii_over_retention"] = audit.admin_audit_pii_over_retention
        # 실제로 지우거나 바꾼 건수의 합 — 0111 downgrade 거부 판정이 읽는다(파기한 실행만 센다).
        result["destroyed_total"] = destroyed_total(result)
        row = (
            (
                await db.execute(
                    _UPDATE_RUN_SQL,
                    {
                        "run_id": run_id,
                        "status": "completed",
                        "result": _json(result),
                        "completed_at": datetime.now(UTC),
                        "error_message": None,
                    },
                )
            )
            .mappings()
            .one()
        )
        return _run_from_row(row), avatar_storage_keys
    except Exception as exc:
        # **`BaseException`으로 넓히지 않는다.** 취소(`CancelledError`)를 잡고 나서 `await`를 하면
        # 두 가지 중 하나가 일어나는데 둘 다 좋지 않다 — 취소 스코프 안이면 그 `await`가 즉시
        # 되던져져 원래 예외를 가리고, 아니면 종료 중에 DB I/O를 기다리며 셧다운을 지연시킨다.
        # 얻는 것도 없다: 이 배포에서 `CancelledError`는 클라이언트 끊김으로도(uvicorn이
        # `disconnected` 플래그만 세운다) SIGTERM으로도(graceful timeout 미설정 → cancel 없음)
        # 발생하지 않는다. 취소 중 영수증이 남지 않는 것은 알려진 한계이며 그렇게 문서화한다.
        await record_retention_run_failure(db, run_id, exc)
        # 여기 도달했다는 것은 run이 이미 만들어졌다는 뜻이다 — `run_id`를 실어 올려보낸다.
        # 라우트가 이 값으로 admin_audit_log에 "무엇을 시도하다 실패했는가"를 남긴다(T-342).
        if isinstance(exc, RetentionExecutionError):
            exc.run_id = run_id
            raise
        raise RetentionExecutionError(str(exc), run_id=run_id) from exc
    finally:
        # 트랜잭션이 살아 있을 때만 되돌린다. 실패 경로에서는 `record_retention_run_failure`가 이미
        # rollback+commit으로 트랜잭션을 끝냈으므로, 여기서 문장을 실행하면 **새 트랜잭션이 열리고
        # 아무도 닫지 않는다** — 세션이 `idle in transaction`으로 반환된다.
        # 애초에 이 GUC는 `is_local=true`라 트랜잭션이 끝나면 함께 사라진다. 이 블록은 성공 경로에서
        # 커밋 전에 창을 좁히는 방어일 뿐이다.
        if db.in_transaction():
            with suppress(Exception):
                await db.execute(
                    text("SELECT set_config('app.retention_location_delete_allowed', 'off', true)")
                )


async def record_retention_run_failure(
    db: AsyncSession, run_id: uuid.UUID, exc: BaseException
) -> None:
    """실패 사실을 영수증에 남긴다. **호출부의 트랜잭션을 끝낸다.**

    먼저 rollback하는 것이 이 함수의 핵심이고, 두 가지가 동시에 해소된다.

    1. 원인이 DB 오류면 트랜잭션이 abort 상태라 어떤 문장도 실행되지 않는다. rollback이 그것을 푼다.
    2. `completed` UPDATE가 **성공한 뒤** 실패하면 그 행에 `FOR NO KEY UPDATE` 락이 남아 있다.
       그 상태에서 별도 세션으로 같은 행을 UPDATE하면 **무기한 블록된다** — 대기 그래프에 간선이
       하나뿐이라 PostgreSQL이 deadlock으로 탐지하지 못하고, 이 프로세스에는 `lock_timeout`도
       `statement_timeout`도 설정돼 있지 않다. rollback이 락을 먼저 놓아 그 창을 없앤다.

    그 뒤 commit해야 호출부의 `rollback()`을 견딘다(T-338). 즉 이 함수는 실패 경로에서 파괴적
    작업의 폐기와 영수증 보존을 **한 세션 안에서** 끝낸다 — 두 번째 커넥션이 필요 없어진다.

    **계약**: 이 함수는 호출부의 트랜잭션을 끝내고, 그 부작용으로 **세션의 모든 ORM 인스턴스가
    만료된다**(SQLAlchemy rollback 규약). 이 라우트에서는 RBAC가 적재한 `admin: User`가 해당하는데
    호출 이후 그것을 읽는 코드가 없어 지금은 무해하다. 이 함수를 부른 뒤 ORM 속성을 읽으면 새
    SELECT가 나가거나(새 트랜잭션) 세션이 닫힌 뒤라면 예외가 난다.

    실패해도 예외를 올리지 않는다. 원래 예외를 가리는 것이 더 나쁘기 때문이다. 다만 조용히 넘기지는
    않는다 — 영수증을 못 남긴 사실 자체가 기록돼야 한다.
    """
    try:
        await db.rollback()
        outcome = await db.execute(
            _FAIL_RUN_SQL,
            {
                "run_id": run_id,
                "result": _json({"error": type(exc).__name__}),
                "completed_at": datetime.now(UTC),
                "error_message": str(exc)[:1000],
            },
        )
        await db.commit()
        if outcome.rowcount == 0:  # type: ignore[attr-defined]  # CursorResult에는 있다
            # 가드가 막았다 = 이 run은 이미 종결 상태다. 거의 확실히 커밋 ack 유실이며, 파괴 작업은
            # **실제로 수행됐다**. 조용히 넘기면 영수증과 예외가 어긋난 채로 아무도 모른다.
            logger.error(
                "retention run %s: 실패를 기록하려 했으나 이미 종결 상태다 "
                "(커밋 ack 유실 가능성 — 작업은 수행됐을 수 있다)",
                run_id,
            )
    except Exception:
        logger.exception("retention run %s 실패 영수증을 남기지 못했다", run_id)


async def _collect_candidates(
    db: AsyncSession,
    *,
    scope: RetentionScope,
    now: datetime,
) -> tuple[
    AdminPiiRetentionSummary | None,
    AdminAuditRetentionSummary | None,
    AdminLocationLogArchiveSummary | None,
    AdminRecordRetentionSummary,
]:
    pii = await build_pii_retention_summary(db, now=now) if scope in ("all", "pii") else None
    audit = await build_audit_retention_summary(db, now=now) if scope in ("all", "pii") else None
    location = (
        await build_location_log_archive_summary(db, now=now)
        if scope in ("all", "location")
        else None
    )
    user_pii_cutoff = (pii or await build_pii_retention_summary(db, now=now)).user_pii_cutoff
    record = await build_record_retention_summary(db, now=now, user_pii_cutoff=user_pii_cutoff)
    return pii, audit, location, record


async def _trash_purge_candidates(db: AsyncSession) -> dict[str, int]:
    """휴지통 자동 영구 삭제(예약 실행이 `attachment_retention`으로 이어 하는 단계) 대상 — 이용자가 직접 버린 여행 포함."""
    status = await retention_status(db)
    return {
        "expired_trips": int(status.get("expired_trips") or 0),
        "eligible_attachments": int(status.get("eligible_attachments") or 0),
        "expired_uploads": int(status.get("expired_uploads") or 0),
    }


def _candidate_snapshot(
    pii: AdminPiiRetentionSummary | None,
    audit: AdminAuditRetentionSummary | None,
    location: AdminLocationLogArchiveSummary | None,
    record: AdminRecordRetentionSummary | None,
    *,
    scope: RetentionScope,
    trash: dict[str, int] | None = None,
) -> dict[str, Any]:
    return {
        "scope": scope,
        "params": retention_params(get_settings()),
        "app": app_fingerprint(),
        "trash_purge": trash,
        "pii_retention": None if pii is None else pii.model_dump(mode="json"),
        "audit_retention": None if audit is None else audit.model_dump(mode="json"),
        "location_log_archive": None if location is None else location.model_dump(mode="json"),
        "record_retention": None if record is None else record.model_dump(mode="json"),
    }


def _assert_location_precheck(
    location: AdminLocationLogArchiveSummary | None,
    *,
    scope: RetentionScope,
) -> None:
    if scope not in ("all", "location") or location is None:
        return
    if location.archive_blocked_by_pending_outbox:
        raise RetentionPrecheckError("location archive blocked by pending location_audit_outbox")
    if location.bridge_anchor_matches is False:
        raise RetentionPrecheckError("location archive chain bridge anchor mismatch")


async def _assert_no_concurrent_execution(db: AsyncSession) -> None:
    """동시에 두 execute가 파괴 작업을 진행하지 못하게 한다(T-343).

    "실행 중인 run이 있는지 조회 후 없으면 진행"은 그 자체로 경합 조건이다 — 두 요청이 거의 동시에
    조회하면 둘 다 "없음"을 보고 통과한다. 조회 없이 걸리는 `pg_try_advisory_xact_lock`으로 조회+판정
    구간을 직렬화해 그 경합을 없앤다.

    락은 **이 함수가 끝난 뒤 첫 커밋까지만** 필요하다(xact-scoped라 자동 해제된다). 그 뒤로는 커밋된
    `executing` 행 자체가 다음 요청의 조회에서 보이므로 락이 없어도 안전하다 — 그래서 이 함수가
    실행 전체를 락으로 감쌀 필요가 없다.

    non-blocking(`_try_`)을 쓰는 이유: 두 관리자가 거의 동시에 버튼을 누른 경우, 뒤쳐진 쪽을 몇 초
    기다리게 하는 것보다 **즉시 409로 알리고 재시도를 안내**하는 것이 낫다 — 대기시켜도 어차피 먼저
    커밋한 쪽이 이겨서 뒤쪽은 정확히 같은 409를 받는다.
    """
    acquired = await db.scalar(
        text("SELECT pg_try_advisory_xact_lock(:namespace, :resource)"),
        {
            "namespace": _RETENTION_EXECUTE_LOCK_NAMESPACE,
            "resource": _RETENTION_EXECUTE_LOCK_RESOURCE,
        },
    )
    if not acquired:
        raise RetentionPrecheckError(
            "another retention execute request is starting concurrently — retry shortly"
        )
    already_executing = await db.scalar(
        text("SELECT 1 FROM app.retention_runs WHERE status = 'executing' LIMIT 1")
    )
    if already_executing:
        raise RetentionPrecheckError("a retention execute is already in progress")


async def _execute_pii_retention(
    db: AsyncSession,
    *,
    pii: AdminPiiRetentionSummary | None,
    now: datetime,
) -> tuple[dict[str, int], list[str]]:
    """PII 익명화 SQL만 실행한다. avatar RustFS 삭제는 이 함수가 하지 않는다(T-346 수정).

    이전에는 이 함수가 avatar 삭제까지 인라인으로 수행했다 — 그래서 아직 커밋되지 않은 파괴
    트랜잭션이 열린 채로 RustFS I/O(외부 네트워크 호출, botocore 기본 타임아웃만 60초)를
    기다렸다. T-341의 `idle_in_transaction_session_timeout`(60초)를 넘기면 PostgreSQL이
    커넥션을 강제 종료해 이미 끝난 PII 익명화까지 롤백된다 — "avatar 파일 하나가 남는 대가가
    PII 익명화 롤백보다 낫다"는 이 모듈 자신의 설계 의도와 정반대 결과였다(적대적 리뷰로 발견).
    지워야 할 키 목록만 반환하고, 실제 RustFS 삭제는 트랜잭션이 커밋된 뒤 `finalize_avatar_purge`
    가 수행한다.
    """
    if pii is None:
        return {}, []
    row = (
        (
            await db.execute(
                _EXECUTE_PII_SQL,
                {
                    "now": now,
                    "user_pii_cutoff": pii.user_pii_cutoff,
                    "session_cutoff": pii.session_cutoff,
                },
            )
        )
        .mappings()
        .one()
    )
    avatar_storage_keys = list(row["avatar_storage_keys"] or [])
    result: dict[str, int] = {
        key: _as_int(row[key]) for key in row.keys() if key != "avatar_storage_keys"
    }
    return result, avatar_storage_keys


async def _delete_avatar_objects(storage_keys: list[str]) -> list[str]:
    """익명화된 사용자의 RustFS avatar 객체를 best-effort로 지운다(T-346).

    PII 익명화 SQL은 `avatar_bucket`/`avatar_storage_key` **포인터**만 NULL로 만든다 — RustFS의
    실제 이미지 파일은 별도로 지워야 남는다. `apps/api/app/api/v1/users.py`의 단건 아바타 삭제
    (`clear_avatar` + `delete_object`)와 같은 순서를 따른다.

    한 객체의 삭제가 실패해도 **run 전체를 중단하지 않는다.** PII 익명화(더 급한 컴플라이언스
    요구)까지 롤백시키는 대가가, avatar 파일 하나가 RustFS에 남는 대가보다 크다. 실패한 키는
    `result["pii"]["avatar_delete_failures"]`에 남겨 별도로 재시도/조사할 수 있게 한다.

    **호출부 계약**: 이 함수는 열린 DB 트랜잭션이 없는 상태에서 불려야 한다(T-346 수정). 이
    함수 자체는 DB를 건드리지 않지만, 호출부가 열린 트랜잭션 안에서 이걸 부르면 그 세션이
    RustFS I/O가 끝날 때까지 idle-in-transaction 상태가 되어 T-341의 타임아웃에 노출된다.
    """
    failures: list[str] = []
    for key in storage_keys:
        try:
            await rustfs_admin.delete_object(key=key)
        except Exception as exc:
            logger.warning("retention avatar delete failed key=%s error=%s", key, exc)
            failures.append(key)
    return failures


async def finalize_avatar_purge(
    db: AsyncSession,
    *,
    run: AdminRetentionRun,
    storage_keys: list[str],
) -> AdminRetentionRun:
    """PII 익명화 트랜잭션이 이미 커밋된 뒤, avatar RustFS 객체를 best-effort로 지운다(T-346 수정).

    호출 시점에는 `run`이 이미 `_finalize_execute`의 커밋으로 확정된 뒤이므로, 이 함수 안의
    RustFS 호출이 아무리 오래 걸려도 열린 DB 트랜잭션을 붙잡지 않는다 — T-341의
    `idle_in_transaction_session_timeout`과 충돌할 여지가 없다.

    실패한 키가 있으면 `result.pii.avatar_delete_failures`에 남기는 짧은 후속 UPDATE로 기록한다.
    이 UPDATE 자체가 실패해도(예: 이 시점에 커넥션이 이미 죽어 있음) 삭제 시도 자체는 이미 끝난
    뒤이므로 원래 응답을 막지 않는다 — 로그로만 남긴다.
    """
    if not storage_keys:
        return run
    failures = await _delete_avatar_objects(storage_keys)
    if not failures:
        return run
    updated_result = dict(run.result)
    pii_result = dict(updated_result.get("pii") or {})
    pii_result["avatar_delete_failures"] = failures
    updated_result["pii"] = pii_result
    try:
        row = (
            (
                await db.execute(
                    _PATCH_RUN_RESULT_SQL,
                    {"run_id": run.run_id, "result": _json(updated_result)},
                )
            )
            .mappings()
            .one()
        )
        await db.commit()
    except Exception:
        await db.rollback()
        logger.exception(
            "retention run %s: avatar 삭제 실패 기록을 남기지 못했다 (실패 키=%s)",
            run.run_id,
            failures,
        )
        return run
    return _run_from_row(row)


async def finalize_location_outbox_purge(
    db: AsyncSession, *, run: AdminRetentionRun
) -> AdminRetentionRun:
    """위치 기록 파기가 커밋된 뒤, 같은 기한의 처리 끝난 대기열 사본을 나눠 지우고 결과를 영수증에 더한다.

    기준 시각은 그 실행의 `started_at`이다 — 원본과 사본의 기한이 어긋나지 않는다. 지운 수는 묶음마다 삭제와 한
    트랜잭션으로 적어, 도중에 종료돼도 실제로 지운 수와 같다. 실패해도 원본 파기는 그대로이고 오류 종류를 남긴다. 남은 행은
    다음 실행이 지운다.
    """
    if run.scope == "pii" or run.started_at is None:
        return run
    base = {**_dict(run.result.get("location")), "outbox_rows_deleted": 0}

    def _updates(**location: Any) -> dict[str, Any]:
        merged = {**run.result, "location": {**base, **location}}
        return {"location": merged["location"], "destroyed_total": destroyed_total(merged)}

    recorded: dict[str, Any] = {}
    try:
        total = 0
        async for deleted in purge_processed_location_outbox(db, now=run.started_at):
            total += deleted
            result = _json({**run.result, **_updates(outbox_rows_deleted=total)})
            patched = await db.execute(
                _PATCH_RUN_RESULT_SQL, {"run_id": run.run_id, "result": result}
            )
            row = patched.mappings().one()
            await db.commit()
            recorded["outbox_rows_deleted"] = total
            # 뒤의 기록이 실패해도 호출자가 이 수를 옛 값으로 덮어쓰지 않는다.
            run = _run_from_row(row)
    except Exception as exc:
        await db.rollback()
        recorded["outbox_error"] = type(exc).__name__
        logger.error("retention run %s: 대기열 사본 정리 실패 (%s)", run.run_id, type(exc).__name__)
    return await patch_retention_run_result(db, run=run, updates=_updates(**recorded))


class RetentionApprovalError(RetentionExecutionError):
    code = "RETENTION_APPROVAL_INVALID"


async def approve_scheduled_dry_run(
    db: AsyncSession,
    *,
    run_id: uuid.UUID,
    approver_user_id: uuid.UUID,
    now: datetime | None = None,
) -> AdminRetentionRun:
    """예약 dry-run 영수증을 승인한다(ADR-083). 이 승인이 24시간 지나야 예약 실행이 실제로 지운다.

    거부하는 경우: 가장 최근 예약 영수증이 아님, 이미 승인·해제됨, KST 어제보다 오래됨(신선도), 기간 파라미터·앱 버전·
    파기 범주가 지금과 다름, kill switch나 예약 실행이 꺼져 있음. 감사 기록은 라우트가 남긴다.
    """
    current = now or datetime.now(UTC)
    settings = get_settings()
    if not (
        settings.pinvi_retention_execute_enabled
        and getattr(settings, "pinvi_retention_auto_execute_enabled", False)
    ):
        raise RetentionApprovalError("retention execute and auto-execute must both be enabled")
    latest = (
        (
            await db.execute(
                text(
                    "SELECT run_id, mode, status, schedule_date, candidate_snapshot "
                    "FROM app.retention_runs WHERE trigger = 'schedule' "
                    "ORDER BY schedule_date DESC, created_at DESC LIMIT 1 FOR UPDATE"
                )
            )
        )
        .mappings()
        .first()
    )
    if latest is None or latest["run_id"] != run_id:
        raise RetentionApprovalError("only the latest scheduled dry-run receipt can be approved")
    if latest["mode"] != "dry_run" or latest["status"] != "dry_run":
        raise RetentionApprovalError("the receipt is not an unapproved scheduled dry-run")
    if latest["schedule_date"] < kst_date(current) - timedelta(days=1):
        raise RetentionApprovalError("the scheduled dry-run is older than yesterday (KST)")
    try:
        _assert_same_basis(
            _dict(latest["candidate_snapshot"]),
            {
                "params": retention_params(settings),
                "app": app_fingerprint(),
            },
        )
    except RetentionDryRunInvalidError as exc:
        raise RetentionApprovalError(str(exc)) from exc
    row = (
        (
            await db.execute(
                text(
                    "UPDATE app.retention_runs SET status = 'approved', approved_at = :now, "  # noqa: S608
                    "approved_by_user_id = :approver WHERE run_id = :run_id "
                    f"RETURNING {_RUN_COLUMNS}"
                ),
                {"now": current, "approver": approver_user_id, "run_id": run_id},
            )
        )
        .mappings()
        .one()
    )
    return _run_from_row(row)


async def revoke_scheduled_approval(
    db: AsyncSession,
    *,
    run_id: uuid.UUID | None,
    reason: str,
    actor_user_id: uuid.UUID | None,
    now: datetime,
) -> int:
    """승인을 해제한다(`approved` → `revoked`). `run_id`가 None이면 살아 있는 승인 전부. 해제한 행 수를 돌려준다.

    해제 뒤 예약 실행은 다시 dry-run 영수증만 남기고 재승인을 기다린다.
    """
    result = await db.execute(
        text(
            "UPDATE app.retention_runs SET status = 'revoked', approval_revoked_at = :now, "
            "approval_revoked_reason = :reason, approval_revoked_by_user_id = :actor "
            "WHERE trigger = 'schedule' AND status = 'approved' "
            "AND (CAST(:run_id AS uuid) IS NULL OR run_id = CAST(:run_id AS uuid))"
        ),
        {"now": now, "reason": reason[:32], "actor": actor_user_id, "run_id": run_id},
    )
    return int(result.rowcount or 0)  # type: ignore[attr-defined]


async def approval_invalid_reason(
    db: AsyncSession,
    *,
    approval: Any,
    now: datetime,
) -> str | None:
    """살아 있는 승인이 더는 유효하지 않은 이유. 유효하면 None.

    - `approver_lost_role`: 승인자가 admin·cpo가 아니거나 꺼진 관리자 계정이다.
    - `params_changed`: 기간 파라미터(`retention_params`)가 승인 때와 다르다.
    - `app_changed`: 승인 지문(`app_fingerprint` — 파기 코드 해시·수동 버전·schema head·파기 범주)이 승인 때와 다르다.
    - `receipt_gap`: 승인 뒤 예약 영수증이 하루 넘게 빠졌다(스위치를 내렸다 올렸거나 worker가 멈췄다). 첫 실행 대기
      (승인 + 대기 시간)까지는 공백으로 보지 않는다.
    """
    settings = get_settings()
    approver = (
        (
            await db.execute(
                text("SELECT roles, active FROM app.admin_accounts WHERE admin_id = :admin_id"),
                {"admin_id": approval["approved_by_user_id"]},
            )
        )
        .mappings()
        .first()
    )
    roles = set(approver["roles"] or []) if approver is not None else set()
    if approver is None or not approver["active"] or not roles & {"admin", "cpo"}:
        return "approver_lost_role"
    snapshot = _dict(approval["candidate_snapshot"])
    if snapshot.get("params") != retention_params(settings):
        return "params_changed"
    if snapshot.get("app") != app_fingerprint():
        return "app_changed"
    last_receipt = await db.scalar(
        text("SELECT max(schedule_date) FROM app.retention_runs WHERE trigger = 'schedule'")
    )
    wait = timedelta(hours=int(getattr(settings, "pinvi_retention_approval_min_wait_hours", 24)))
    reference = max(
        d for d in (last_receipt, kst_date(approval["approved_at"] + wait)) if d is not None
    )
    if kst_date(now) - reference > timedelta(days=1):
        return "receipt_gap"
    return None


async def recover_stale_executing_runs(db: AsyncSession, *, now: datetime) -> int:
    """`executing`으로 굳은 영수증(프로세스 종료·취소 등)을 실패로 정리한다(ADR-083).

    트랜잭션은 이미 끝났으므로(연결이 끊기면 PostgreSQL이 되돌린다) 그 행은 "아무것도 지우지 않았다"가 맞다. 그대로
    두면 동시 실행 방지(`executing` 행 존재)가 이후 모든 실행을 막는다. 기준은 `pinvi_retention_stale_executing_hours`.
    """
    hours = int(getattr(get_settings(), "pinvi_retention_stale_executing_hours", 6))
    result = await db.execute(
        text(
            "UPDATE app.retention_runs SET status = 'failed', completed_at = :now, "
            "error_message = 'STALE_EXECUTING', "
            "result = result || jsonb_build_object('error', 'STALE_EXECUTING') "
            "WHERE status = 'executing' AND started_at < :cutoff "
            # 아직 그 실행의 세션이 살아 있으면(긴 실행) 건드리지 않는다 — 실행은 application_name에 run id를 단다.
            "AND NOT EXISTS (SELECT 1 FROM pg_stat_activity activity "
            "WHERE activity.application_name = 'pinvi-retention-execute:' || run_id::text)"
        ),
        {"now": now, "cutoff": now - timedelta(hours=hours)},
    )
    await db.commit()
    return int(result.rowcount or 0)  # type: ignore[attr-defined]


async def patch_retention_run_result(
    db: AsyncSession, *, run: AdminRetentionRun, updates: dict[str, Any]
) -> AdminRetentionRun:
    """확정된 run의 `result`에 후속 단계(예약 실행의 휴지통 정리 등) 결과를 더한다. 실패해도 run은 그대로다."""
    merged = {**run.result, **updates}
    try:
        row = (
            (
                await db.execute(
                    _PATCH_RUN_RESULT_SQL, {"run_id": run.run_id, "result": _json(merged)}
                )
            )
            .mappings()
            .one()
        )
        await db.commit()
    except Exception:
        await db.rollback()
        logger.exception("retention run %s: 후속 결과를 남기지 못했다", run.run_id)
        return run
    return _run_from_row(row)


async def record_scheduled_retention_refusal(
    db: AsyncSession,
    *,
    schedule_date: date,
    scope: RetentionScope,
    access_reason: str,
    error: RetentionExecutionError,
    now: datetime,
) -> AdminRetentionRun:
    """예약 실행이 run을 만들기 전에 막힌 사실(kill-switch·precheck)을 그날의 영수증으로 남긴다.

    남기지 않으면 worker가 같은 날 주기마다 다시 시도하고, 관리자 화면에는 아무것도 보이지 않는다. 같은 날짜의
    예약 행은 하나뿐이라(부분 unique) 다음 날 다시 시도한다. 중복이면 `IntegrityError`가 올라간다.
    """
    row = (
        (
            await db.execute(
                _INSERT_RUN_SQL,
                {
                    "mode": "execute",
                    "scope": scope,
                    "status": "failed",
                    "candidate_snapshot": _json({}),
                    "result": _json({"error": error.code}),
                    "kill_switch_enabled": get_settings().pinvi_retention_execute_enabled,
                    "confirm_phrase": None,
                    "access_reason": access_reason,
                    "actor_user_id": None,
                    "trigger": "schedule",
                    "schedule_date": schedule_date,
                    "started_at": None,
                    "completed_at": now,
                    "error_message": error.code,
                },
            )
        )
        .mappings()
        .one()
    )
    await db.commit()
    return _run_from_row(row)


async def _execute_location_archive(
    db: AsyncSession,
    *,
    location: AdminLocationLogArchiveSummary | None,
    run_id: uuid.UUID,
) -> dict[str, int | bool | None]:
    if location is None:
        return {}
    archive_row = (
        (
            await db.execute(
                _ARCHIVE_LOCATION_SQL,
                {"run_id": run_id, "archive_cutoff": location.archive_cutoff},
            )
        )
        .mappings()
        .one()
    )
    await db.execute(text("SELECT set_config('app.retention_location_delete_allowed', 'on', true)"))
    delete_row = (
        (
            await db.execute(
                _DELETE_ARCHIVED_LOCATION_SQL,
                {"archive_cutoff": location.archive_cutoff},
            )
        )
        .mappings()
        .one()
    )
    return {
        "archived_rows": _as_int(archive_row["archived_rows"]),
        "deleted_active_rows": _as_int(delete_row["deleted_active_rows"]),
        "chain_bridge_required": location.chain_bridge_required,
        "bridge_anchor_matches": location.bridge_anchor_matches,
    }


def _run_from_row(row: Any) -> AdminRetentionRun:
    return AdminRetentionRun(
        run_id=row["run_id"],
        mode=row["mode"],
        scope=row["scope"],
        status=row["status"],
        candidate_snapshot=_dict(row["candidate_snapshot"]),
        result=_dict(row["result"]),
        kill_switch_enabled=bool(row["kill_switch_enabled"]),
        access_reason=row["access_reason"],
        actor_user_id=row["actor_user_id"],
        trigger=row["trigger"],
        schedule_date=row["schedule_date"],
        approved_by_user_id=row["approved_by_user_id"],
        approved_at=row["approved_at"],
        approval_revoked_at=row["approval_revoked_at"],
        approval_revoked_reason=row["approval_revoked_reason"],
        approval_revoked_by_user_id=row["approval_revoked_by_user_id"],
        error_message=row["error_message"],
        started_at=row["started_at"],
        completed_at=row["completed_at"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


def kst_date(value: datetime) -> date:
    return value.astimezone(KST).date()


def _assert_same_basis(baseline: dict[str, Any], current: dict[str, Any]) -> None:
    """기준 스냅샷과 지금의 기간 파라미터·승인 지문(파기 코드 해시·schema head·범주)이 같아야 한다."""
    if baseline.get("params") != current.get("params"):
        raise RetentionDryRunInvalidError("retention period parameters changed since the dry-run")
    if baseline.get("app") != current.get("app"):
        raise RetentionDryRunInvalidError(
            "retention logic version or categories changed since the dry-run"
        )


async def _manual_dry_run_baseline(
    db: AsyncSession, *, dry_run_id: uuid.UUID, scope: RetentionScope, now: datetime
) -> dict[str, Any]:
    row = (
        (
            await db.execute(
                text(
                    "SELECT mode, scope, status, trigger, created_at, candidate_snapshot "
                    "FROM app.retention_runs WHERE run_id = :run_id"
                ),
                {"run_id": dry_run_id},
            )
        )
        .mappings()
        .first()
    )
    if row is None or row["mode"] != "dry_run" or row["trigger"] != "admin":
        raise RetentionDryRunInvalidError("dry_run_id is not an admin dry-run receipt")
    if row["scope"] != scope:
        raise RetentionDryRunInvalidError("dry-run scope differs from the execute scope")
    if row["created_at"] < now - MANUAL_DRY_RUN_MAX_AGE:
        raise RetentionDryRunInvalidError("dry-run is older than 24 hours — run a new dry-run")
    return _dict(row["candidate_snapshot"])


_DESTROYED_KEYS = frozenset(
    {
        "anonymized_users",
        "deleted_oauth_identities",
        "trips_transferred",
        "trips_trashed",
        "memberships_removed",
        "comments_anonymized",
        "share_links_revoked",
        "join_invites_deleted",
        "join_requests_deleted",
        "telegram_targets_removed",
        "mcp_tokens_revoked",
        "car_connections_deleted",
        "email_token_links_removed",
        "email_queue_deleted",
        "consent_events_deleted",
        "user_consents_deleted",
        "dsr_requests_deleted",
        "admin_auth_events_deleted",
        "archived_rows",
        "deleted_active_rows",
        "archive_rows_purged",
        "outbox_rows_deleted",
        "trips_deleted",
        "objects_deleted",
    }
)


def destroyed_total(result: dict[str, Any]) -> int:
    """결과 dict에서 실제 파기·이전 건수만 더한다(세션·토큰 같은 만료 정리는 넣지 않는다)."""
    total = 0
    for value in result.values():
        if isinstance(value, dict):
            total += sum(
                int(v) for k, v in value.items() if k in _DESTROYED_KEYS and isinstance(v, int)
            )
    return total


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _json(value: dict[str, Any]) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, default=str)


def _as_int(value: Any) -> int:
    return int(value or 0)


#: 영수증 행의 컬럼 목록(정본 하나). 응답 모델 `AdminRetentionRun`과 `_run_from_row`가 이 순서를 읽는다.
_RUN_COLUMNS = (
    "run_id, mode, scope, status, candidate_snapshot, result, kill_switch_enabled, access_reason, "
    "actor_user_id, trigger, schedule_date, approved_by_user_id, approved_at, approval_revoked_at, "
    "approval_revoked_reason, approval_revoked_by_user_id, error_message, started_at, completed_at, "
    "created_at, updated_at"
)

_INSERT_RUN_SQL = text(
    f"""
    INSERT INTO app.retention_runs (
      mode, scope, status, candidate_snapshot, result, kill_switch_enabled, confirm_phrase,
      access_reason, actor_user_id, trigger, schedule_date, started_at, completed_at,
      error_message
    )
    VALUES (
      :mode, :scope, :status, CAST(:candidate_snapshot AS jsonb), CAST(:result AS jsonb),
      :kill_switch_enabled, :confirm_phrase, :access_reason, :actor_user_id, :trigger,
      :schedule_date, :started_at, :completed_at, :error_message
    )
    RETURNING {_RUN_COLUMNS}
    """  # noqa: S608 - 고정 컬럼 목록만 끼운다.
)

_UPDATE_RUN_SQL = text(
    f"""
    UPDATE app.retention_runs
    SET status = :status,
        result = CAST(:result AS jsonb),
        completed_at = :completed_at,
        error_message = :error_message
    WHERE run_id = :run_id
    RETURNING {_RUN_COLUMNS}
    """  # noqa: S608 - 고정 컬럼 목록만 끼운다.
)

#: `finalize_avatar_purge` 전용 — 이미 `completed`로 확정된 run의 `result`만 후속으로 patch한다.
#: `status`/`completed_at`/`error_message`는 건드리지 않는다.
_PATCH_RUN_RESULT_SQL = text(
    f"""
    UPDATE app.retention_runs
    SET result = CAST(:result AS jsonb)
    WHERE run_id = :run_id
    RETURNING {_RUN_COLUMNS}
    """  # noqa: S608 - 고정 컬럼 목록만 끼운다.
)

#: 실패 영수증 전용. **`executing`인 run만** 바꾼다.
#:
#: 커밋이 서버에서는 성공했는데 ack가 유실되면 호출부는 예외를 보고, 그 run은 실제로 `completed`로
#: 커밋돼 있다. 가드 없이 덮으면 **파괴 작업이 실제로 수행된 run에 "아무것도 지우지 않았다"라고
#: 새기게 된다** — `failed`의 의미를 정반대로 뒤집는 기록이다.
_FAIL_RUN_SQL = text(
    """
    UPDATE app.retention_runs
    SET status = 'failed',
        result = CAST(:result AS jsonb),
        completed_at = :completed_at,
        error_message = :error_message
    WHERE run_id = :run_id AND status = 'executing'
    """
)

_EXECUTE_PII_SQL = text(
    """
    WITH deleted_users AS (
      -- avatar_storage_key도 여기서 함께 잡는다 — UPDATE가 그 컬럼을 NULL로 바꾸므로,
      -- UPDATE 이후 RETURNING으로는 원래 값을 잃는다(T-346). UPDATE 이전 시점인 이 SELECT가
      -- "지워야 할 RustFS 객체 키"의 유일한 출처다.
      SELECT user_id, avatar_storage_key
      FROM app.users
      WHERE status IN ('pending_delete', 'deleted')
        AND deleted_at IS NOT NULL
        AND deleted_at <= :user_pii_cutoff
        AND NOT (roles && ARRAY['admin', 'operator', 'cpo']::varchar[])
    ),
    deleted_identities AS (
      DELETE FROM app.user_oauth_identities identities
      USING deleted_users deleted
      WHERE identities.user_id = deleted.user_id
      RETURNING identities.identity_id
    ),
    anonymized_users AS (
      UPDATE app.users users
      SET email = CASE
            WHEN users.email LIKE 'deleted+%@deleted.pinvi.local' THEN users.email
            ELSE 'deleted+' || users.user_id::text || '@deleted.pinvi.local'
          END,
          password_hash = NULL,
          nickname = NULL,
          avatar_url = NULL,
          avatar_kind = 'default',
          avatar_bucket = NULL,
          avatar_storage_key = NULL,
          avatar_content_type = NULL,
          avatar_byte_size = NULL,
          avatar_updated_at = NULL,
          attachment_max_upload_bytes_override = NULL,
          trip_attachment_quota_bytes_override = NULL,
          user_attachment_quota_bytes_override = NULL,
          gender = NULL,
          birth_year_month = NULL,
          residence_sigungu_code = NULL,
          map_recommendations = NULL,
          email_verified_at = NULL,
          email_status = 'suppressed',
          status = 'deleted',
          is_active = false,
          access_token_version = access_token_version + 1
      FROM deleted_users deleted
      WHERE users.user_id = deleted.user_id
      RETURNING users.user_id, deleted.avatar_storage_key
    ),
    deleted_signup_verifications AS (
      DELETE FROM app.user_email_verifications
      WHERE purpose = 'signup'
        AND expires_at <= :now
      RETURNING verification_id
    ),
    deleted_password_reset_verifications AS (
      DELETE FROM app.user_email_verifications
      WHERE purpose = 'password_reset'
        AND expires_at <= :now
      RETURNING verification_id
    ),
    deleted_revoked_sessions AS (
      DELETE FROM app.user_sessions
      WHERE revoked_at IS NOT NULL
        AND revoked_at <= :session_cutoff
      RETURNING session_id
    ),
    deleted_expired_sessions AS (
      DELETE FROM app.user_sessions
      WHERE revoked_at IS NULL
        AND expires_at <= :session_cutoff
      RETURNING session_id
    ),
    deleted_oauth_login_states AS (
      DELETE FROM app.oauth_login_states
      WHERE expires_at <= :now
      RETURNING state_hash
    ),
    deleted_mobile_oauth_exchanges AS (
      DELETE FROM app.oauth_mobile_exchanges
      WHERE expires_at <= :now
      RETURNING code_hash
    ),
    deleted_car_link_states AS (
      DELETE FROM app.car_link_states
      WHERE expires_at <= :now
      RETURNING user_id
    )
    SELECT
      (SELECT count(*) FROM anonymized_users)::int AS anonymized_users,
      (
        SELECT COALESCE(array_agg(avatar_storage_key), ARRAY[]::text[])
        FROM anonymized_users
        WHERE avatar_storage_key IS NOT NULL
      ) AS avatar_storage_keys,
      (SELECT count(*) FROM deleted_identities)::int AS deleted_oauth_identities,
      (SELECT count(*) FROM deleted_signup_verifications)::int AS deleted_signup_verifications,
      (SELECT count(*) FROM deleted_password_reset_verifications)::int
        AS deleted_password_reset_verifications,
      (SELECT count(*) FROM deleted_revoked_sessions)::int AS deleted_revoked_sessions,
      (SELECT count(*) FROM deleted_expired_sessions)::int AS deleted_expired_sessions,
      (SELECT count(*) FROM deleted_oauth_login_states)::int AS deleted_oauth_login_states,
      (SELECT count(*) FROM deleted_mobile_oauth_exchanges)::int AS deleted_mobile_oauth_exchanges,
      (SELECT count(*) FROM deleted_car_link_states)::int AS deleted_car_link_states
    """
)

#: 아카이브는 **무손실 사본**이어야 한다. 컬럼을 명시 나열하므로 원본에 컬럼이 늘면 여기도 함께
#: 늘려야 하고, 잊으면 오류 없이 조용히 빠진 채 원본이 삭제된다(T-332가 그렇게 깨졌다). 두 테이블의
#: 컬럼 집합 일치는 `tests/integration/test_retention_archive_fidelity.py`가 강제한다.
_ARCHIVE_LOCATION_SQL = text(
    """
    WITH archived AS (
      INSERT INTO app.location_access_log_archive (
        log_id, user_id, occurred_at, endpoint, purpose, coord_source, lat, lng,
        request_id, ip_hash, prev_hash, content_hash, retention_run_id
      )
      SELECT log_id, user_id, occurred_at, endpoint, purpose, coord_source, lat, lng,
             request_id, ip_hash, prev_hash, content_hash, :run_id
      FROM app.location_access_log
      WHERE occurred_at <= :archive_cutoff
      ON CONFLICT (log_id) DO NOTHING
      RETURNING log_id
    )
    SELECT count(*)::int AS archived_rows FROM archived
    """
)

_DELETE_ARCHIVED_LOCATION_SQL = text(
    """
    WITH deleted AS (
      DELETE FROM app.location_access_log active
      WHERE active.occurred_at <= :archive_cutoff
        AND EXISTS (
          SELECT 1
          FROM app.location_access_log_archive archive
          WHERE archive.log_id = active.log_id
        )
      RETURNING active.log_id
    )
    SELECT count(*)::int AS deleted_active_rows FROM deleted
    """
)
