"""공용 백업 이력·복원 계획 계약(kor-travel-common `db_backup`) 어댑터.

common `docs/architecture/backup-restore.md` §9 PinVi 채택분 중 **이력 표**와 **복원 계획**을
맡는다. PinVi의 스키마 단위 교체(`restore-hotswap.sh`)·forensic latch·root 전용 trusted
entrypoint는 그대로 두고, 그 앞단의 표시·판정 계약만 공용 형식으로 맞춘다.

- 이력: PinVi snapshot을 common `BackupRecord.to_json()` 형식(UI `BackupHistoryTable` 입력)으로
  바꾼다. 형식 정본은 common이므로 키 목록을 여기서 다시 쓰지 않는다.
- 계획: 공용 `RestoreSwapDialog`가 요구하는 계획(`confirm_phrase`·`plan_digest`·finding)을
  서버가 만들고, 실행 요청에서 같은 값을 다시 계산해 비교한다(UI 확인은 편의, 서버가 재판정).
  finding은 common `Finding`을 쓴다.

PinVi artifact는 common v1 배치(`<root>/<role>/<backup_id>/db.dump`)가 아니라 평면 파일
(`pinvi-app-*.dump` + `.sha256` + root 전용 `.m05-manifest`)이다. 그 형식은 root restore
runner·forensic 증거가 직접 읽으므로 이 모듈은 바꾸지 않는다(스키마 교체 공용화 후속 task).
"""

from __future__ import annotations

import hashlib
import hmac
import json
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from kortravelcommon.db_backup import BackupRecord, Finding, Manifest

from app.core.config import settings
from app.services.backup_service import (
    _SNAPSHOT_ID_RE,
    _STRICT_BACKUP_ENVIRONMENTS,
    BackupServiceError,
    BackupSnapshot,
    BackupSnapshotNotFoundError,
    get_backup_snapshot,
)

# common role 식별자(`^[a-z][a-z0-9_]{0,62}$`). Map의 `map_app`과 같은 규칙으로 앱을 앞에 둔다.
BACKUP_RECORD_ROLE = "pinvi_app"
# 공용 단계 이름(common `RESTORE_PHASES`) 중 PinVi 스키마 교체가 실제로 거치는 단계.
# PinVi 단계와의 대응: preparing→preflight, restoring, validating, draining, switching.
RESTORE_PLAN_STEPS: tuple[str, ...] = (
    "preflight",
    "restoring",
    "validating",
    "draining",
    "switching",
)
RESTORE_PLAN_MAX_AGE = timedelta(hours=1)
_RESTORE_PLAN_CLOCK_SKEW = timedelta(minutes=5)
_RESTORE_RUN_ID_RE = re.compile(r"^(?P<stamp>[0-9]{14})_[0-9a-f]{8}$")
_PLAN_DIGEST_RE = re.compile(r"^[0-9a-f]{64}$")


class BackupRestorePlanRejectedError(BackupServiceError):
    """계획에 차단 finding이 있어 실행할 수 없다."""

    code = "RESTORE_PLAN_BLOCKED"

    def __init__(self, finding: Finding) -> None:
        super().__init__(finding.message or finding.code)
        self.code = finding.code


class BackupRestorePlanMismatchError(BackupServiceError):
    """실행 요청의 계획 token이 서버가 다시 계산한 계획과 다르다(만료·대상 변경 포함)."""

    code = "RESTORE_PLAN_MISMATCH"


class BackupRestoreConfirmMismatchError(BackupServiceError):
    """확인 문구가 계획의 정확 문구와 다르다."""

    code = "RESTORE_CONFIRM_MISMATCH"


@dataclass(frozen=True)
class BackupRestorePlan:
    run_id: str
    backup_id: str
    database: str
    staging: str
    previous: str
    confirm_phrase: str
    plan_digest: str
    findings: tuple[Finding, ...]
    steps: tuple[str, ...]
    notes: tuple[str, ...]
    dump_sha256: str | None

    @property
    def can_run(self) -> bool:
        return not any(finding.blocking for finding in self.findings)

    def to_json(self) -> dict[str, Any]:
        """common UI `RestorePlan` 형식."""

        return {
            "run_id": self.run_id,
            "backup_id": self.backup_id,
            "database": self.database,
            "staging": self.staging,
            "previous": self.previous,
            "confirm_phrase": self.confirm_phrase,
            "plan_digest": self.plan_digest,
            "findings": [finding.to_json() for finding in self.findings],
            "steps": list(self.steps),
            "notes": list(self.notes),
            "can_run": self.can_run,
            # PinVi는 DB가 아니라 스키마를 교체하므로 DB OID 결속 대신 root runner가
            # database identity(OID·system identifier·hostaddr)를 실행 직전에 다시 결박한다.
            "current_oid": None,
            "dump_sha256": self.dump_sha256,
        }


def backup_record_json(snapshot: BackupSnapshot) -> dict[str, Any]:
    """PinVi snapshot → common `BackupRecord` JSON.

    common 엔진은 `available`·`unreadable`만 내고 검증 결과는 앱이 합친다(`verified`).
    PinVi는 `.sha256` sidecar 대조(개발) 또는 root producer catalog(운영)로 검증 여부를 안다.
    """

    created_at = snapshot.created_at.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    manifest = Manifest(
        backup_id=snapshot.snapshot_id,
        role=BACKUP_RECORD_ROLE,
        created_at=created_at,
        duration_ms=0,
        database={},
        source={},
        schema_revision=None,
        dump={
            "format": "custom",
            "filename": snapshot.filename,
            "size_bytes": snapshot.size_bytes,
            "sha256": snapshot.checksum_sha256,
        },
        retention="default",
        labels={
            "schema": settings.pinvi_backup_schema,
            "filename": snapshot.filename,
            "layout": "pinvi-flat-v1",
        },
    )
    record = BackupRecord(
        role=BACKUP_RECORD_ROLE,
        backup_id=snapshot.snapshot_id,
        state="available",
        manifest=manifest,
    ).to_json()
    if snapshot.status == "verified" and snapshot.checksum_sha256 is not None:
        record["state"] = "verified"
    return record


def new_restore_run_id(now: datetime | None = None) -> str:
    """restore id. 초 단위만 쓰면 같은 초 두 실행의 스키마 이름이 겹치므로 uuid 접미사를 둔다."""

    stamp = (now or datetime.now(UTC)).astimezone(UTC).strftime("%Y%m%d%H%M%S")
    return f"{stamp}_{uuid.uuid4().hex[:8]}"


def restore_run_id_issued_at(run_id: str) -> datetime | None:
    match = _RESTORE_RUN_ID_RE.fullmatch(run_id)
    if match is None:
        return None
    try:
        return datetime.strptime(match.group("stamp"), "%Y%m%d%H%M%S").replace(tzinfo=UTC)
    except ValueError:
        return None


def _plan_digest(
    *,
    snapshot_id: str,
    dump_sha256: str | None,
    schema: str,
    run_id: str,
    execute: bool,
) -> str:
    payload = json.dumps(
        {
            "v": 1,
            "environment": settings.pinvi_environment,
            "execute": execute,
            "run_id": run_id,
            "schema": schema,
            "snapshot_id": snapshot_id,
            "sha256": dump_sha256,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def build_restore_plan(*, snapshot_id: str, run_id: str | None = None) -> BackupRestorePlan:
    """쓰기 없는 복원 계획. 개발 환경에서만 snapshot 파일을 연다.

    staging/production은 API가 artifact를 볼 수 없고 실행도 root runner만 하므로 차단 finding
    하나로 읽기 전용 계획을 돌려준다(공용 §2 "앱 관리 UI는 이력 표 + 읽기 전용 계획").
    """

    schema = settings.pinvi_backup_schema
    run_id = run_id or new_restore_run_id()
    if restore_run_id_issued_at(run_id) is None:
        raise BackupRestorePlanMismatchError("restore run id 형식이 올바르지 않습니다.")
    findings: list[Finding] = []
    dump_sha256: str | None = None
    if settings.pinvi_environment in _STRICT_BACKUP_ENVIRONMENTS:
        # snapshot id 형식만 확인한다. 운영 artifact는 root restore runner만 연다.
        if not _SNAPSHOT_ID_RE.fullmatch(snapshot_id):
            raise BackupSnapshotNotFoundError("backup snapshot id 형식이 올바르지 않습니다.")
        findings.append(
            Finding(
                "API_RESTORE_FORBIDDEN",
                True,
                "staging/production schema-swap은 root-owned one-shot restore runner로만 실행합니다.",
            )
        )
    else:
        snapshot = get_backup_snapshot(snapshot_id=snapshot_id)
        dump_sha256 = snapshot.checksum_sha256
        if snapshot.status != "verified" or dump_sha256 is None:
            findings.append(
                Finding(
                    "BACKUP_SNAPSHOT_UNVERIFIED",
                    True,
                    "checksum sidecar로 검증되지 않은 snapshot은 복구에 사용할 수 없습니다.",
                )
            )
        if not settings.pinvi_restore_hotswap_execute:
            findings.append(
                Finding(
                    "HOTSWAP_EXECUTE_DISABLED",
                    False,
                    "실행 guard(PINVI_RESTORE_HOTSWAP_EXECUTE)가 꺼져 있어 사전 점검 뒤 교체 전에 멈춥니다.",
                )
            )
    execute = settings.pinvi_restore_hotswap_execute
    return BackupRestorePlan(
        run_id=run_id,
        backup_id=snapshot_id,
        database=f"{schema} schema",
        staging=f"{schema}_restore_{run_id}",
        previous=f"{schema}_previous_{run_id}",
        confirm_phrase=f"RESTORE {schema} FROM {snapshot_id}",
        plan_digest=_plan_digest(
            snapshot_id=snapshot_id,
            dump_sha256=dump_sha256,
            schema=schema,
            run_id=run_id,
            execute=execute,
        ),
        findings=tuple(findings),
        steps=RESTORE_PLAN_STEPS,
        notes=(
            "같은 DB 안에서 스키마 이름을 교체합니다. 현재 스키마는 이전 스키마 이름으로 보존됩니다.",
            "교체 전 write fence로 쓰기를 막고, 실패하면 forensic latch가 남아 다음 복원을 막습니다.",
        ),
        dump_sha256=dump_sha256,
    )


def verify_restore_request(
    *,
    snapshot_id: str,
    run_id: str,
    plan_digest: str,
    confirm: str,
    now: datetime | None = None,
) -> BackupRestorePlan:
    """실행 요청을 서버가 다시 판정한다: 계획 재계산 → 차단 없음 → token·문구 일치.

    token은 (snapshot sha256, 스키마, run id, 실행 guard, 환경)을 결속한다. 운영자가 본 계획과
    다른 dump·대상이 실행되지 않고, 오래된 계획(1시간 초과)은 다시 조회해야 한다.
    """

    issued_at = restore_run_id_issued_at(run_id)
    current = now or datetime.now(UTC)
    if (
        issued_at is None
        or current - issued_at > RESTORE_PLAN_MAX_AGE
        or issued_at - current > _RESTORE_PLAN_CLOCK_SKEW
    ):
        raise BackupRestorePlanMismatchError("복원 계획이 만료됐습니다. 계획을 다시 조회하세요.")
    if _PLAN_DIGEST_RE.fullmatch(plan_digest) is None:
        raise BackupRestorePlanMismatchError("복원 계획 token 형식이 올바르지 않습니다.")
    plan = build_restore_plan(snapshot_id=snapshot_id, run_id=run_id)
    blocking = next((finding for finding in plan.findings if finding.blocking), None)
    if blocking is not None:
        raise BackupRestorePlanRejectedError(blocking)
    if not hmac.compare_digest(plan.plan_digest, plan_digest):
        raise BackupRestorePlanMismatchError(
            "복원 계획이 바뀌었습니다(snapshot·설정 변경). 계획을 다시 조회하세요."
        )
    if not hmac.compare_digest(plan.confirm_phrase.encode(), confirm.encode()):
        raise BackupRestoreConfirmMismatchError("확인 문구가 계획과 다릅니다.")
    return plan
