"""Map이 중복 장소를 합친 뒤 PinVi 참조를 남은 장소로 옮기고, 그 기록으로 되돌린다.

Map은 합쳐서 내린 장소를 ``retired``라고만 답하므로 저장한 여행에는 종료된 장소로 보인다. 입력은 Map이 낸 짝
파일(``MERGE_PAIRS_FORMAT``)이고, 행 분류와 옮기는 규칙은 휴게소 재매핑(``rest_area_identity_remap``)과 같다.
다른 점은 옛 장소 여럿이 같은 새 장소로 갈 수 있다는 것뿐이다.

되돌리기는 옮길 때 남긴 감사 기록만 쓴다. 처음부터 새 장소를 가리키던 행은 기록이 없어 건드리지 않고, 그사이
다른 장소로 바꾸거나 지운 행은 그대로 두고 수만 알린다. 메모나 차례를 고친 행은 고친 내용을 두고 장소 참조만 되돌린다. 안내서: ``docs/runbooks/feature-merge-remap.md``.
"""

from __future__ import annotations

import hashlib
import json
import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Final, Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AdminAuditLog
from app.models.curated_plan import CuratedPlanPoi
from app.models.poi import TripDayPoi
from app.services.admin_audit import append_admin_audit
from app.services.rest_area_identity_remap import (
    RemapProfile,
    RestAreaPairs,
    RestAreaPairsFileError,
    RestAreaRemapActorError,
    canonical_uuid,
    reference_state,
    require_admin,
    uuid_in,
)

MERGE_PAIRS_FORMAT: Final = "kor-travel-map.feature-merge-pairs.v1"
MERGE_PROFILE: Final = RemapProfile(
    action="feature.merge_remap",
    source="Map 중복 장소 합치기 짝",
    user_agent="pinvi-cli/feature_merge_remap",
)
ROLLBACK_ACTION: Final = "feature.merge_remap_rollback"
_KEYS: Final = {"format", "generated_at", "plan_sha256", "pair_count", "pairs_sha256", "pairs"}
_SHA256: Final = re.compile(r"[0-9a-f]{64}")

RollbackOutcome = Literal["restorable", "edited", "moved_on", "deleted", "already_restored"]


def pairs_digest(pairs: list[tuple[uuid.UUID, uuid.UUID]]) -> str:
    """Map과 같은 계산: 짝마다 ``<옛>\\t<새>\\n``을 이은 글의 SHA-256."""
    return hashlib.sha256("".join(f"{old}\t{new}\n" for old, new in pairs).encode()).hexdigest()


def parse_merge_pairs(raw: bytes) -> RestAreaPairs:
    """Map 짝 파일을 검증한다. 어긋나면 `RestAreaPairsFileError`이고 아무것도 쓰지 않는다."""

    try:
        document = json.loads(raw)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise RestAreaPairsFileError("JSON이 아닙니다.") from exc
    if not isinstance(document, dict) or document.get("format") != MERGE_PAIRS_FORMAT:
        raise RestAreaPairsFileError(f"`format`은 {MERGE_PAIRS_FORMAT!r}이어야 합니다.")
    if set(document) != _KEYS:
        raise RestAreaPairsFileError(f"최상위 이름은 {sorted(_KEYS)}이어야 합니다.")
    for key in ("plan_sha256", "pairs_sha256"):
        if not isinstance(document[key], str) or not _SHA256.fullmatch(document[key]):
            raise RestAreaPairsFileError(f"`{key}`는 소문자 SHA-256이어야 합니다.")
    if not isinstance(document["generated_at"], str) or not isinstance(document["pairs"], list):
        raise RestAreaPairsFileError("`generated_at`은 글, `pairs`는 목록이어야 합니다.")

    rows: list[tuple[uuid.UUID, uuid.UUID]] = []
    for index, row in enumerate(document["pairs"]):
        if not isinstance(row, dict) or set(row) != {"old_feature_uuid", "new_feature_uuid"}:
            raise RestAreaPairsFileError(f"pairs[{index}]의 모양이 다릅니다.")
        rows.append(
            (
                canonical_uuid(row["old_feature_uuid"], where=f"pairs[{index}].old"),
                canonical_uuid(row["new_feature_uuid"], where=f"pairs[{index}].new"),
            )
        )
    olds = [old for old, _ in rows]
    if not rows or type(document["pair_count"]) is not int or document["pair_count"] != len(rows):
        raise RestAreaPairsFileError("`pair_count`가 짝 수와 다르거나 짝이 없습니다.")
    if olds != sorted(set(olds), key=str):
        raise RestAreaPairsFileError("옛 UUID가 중복되거나 차례대로가 아닙니다.")
    if set(olds) & {new for _, new in rows}:
        raise RestAreaPairsFileError("새 UUID가 옛 목록에도 있습니다.")
    digest = pairs_digest(rows)
    if digest != document["pairs_sha256"]:
        raise RestAreaPairsFileError("`pairs_sha256`이 짝 내용과 다릅니다.")
    return RestAreaPairs(
        pairs=dict(rows),
        ambiguous=frozenset(),
        retired=frozenset(olds),
        sha256=digest,
        generated_at=document["generated_at"],
    )


@dataclass(slots=True)
class MergeRollbackReport:
    dry_run: bool
    source_request_id: uuid.UUID
    recorded_rows: int
    request_id: uuid.UUID | None = None
    restored_rows: int = 0
    counts: dict[RollbackOutcome, int] = field(
        default_factory=lambda: {
            "restorable": 0,
            "edited": 0,
            "moved_on": 0,
            "deleted": 0,
            "already_restored": 0,
        }
    )
    # 그대로 둔 행. 이름이나 장소는 담지 않는다.
    skipped: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {
            "dry_run": self.dry_run,
            "source_request_id": str(self.source_request_id),
            "request_id": str(self.request_id) if self.request_id else None,
            "recorded_rows": self.recorded_rows,
            "restored_rows": self.restored_rows,
            **{str(name): count for name, count in self.counts.items()},
            "skipped": self.skipped,
        }


def _rollback_outcome(
    row: TripDayPoi | CuratedPlanPoi | None, before: dict[str, Any], after: dict[str, Any]
) -> RollbackOutcome:
    if row is None or row.deleted_at is not None:
        return "deleted"
    now = reference_state(row.feature_id, row.feature_uuid)
    if now == {key: before[key] for key in now}:
        return "already_restored"
    if now != {key: after[key] for key in now}:
        return "moved_on"
    return "restorable" if row.version == after["version"] else "edited"


async def rollback_merge_remap(
    db: AsyncSession,
    source_request_id: uuid.UUID,
    *,
    apply: bool,
    actor_user_id: uuid.UUID | None = None,
    access_reason: str | None = None,
) -> MergeRollbackReport:
    """한 번의 옮기기를 그 감사 기록의 앞 값으로 되돌린다. commit은 호출자가 한다."""

    if apply:
        if actor_user_id is None or not (access_reason or "").strip():
            raise RestAreaRemapActorError("적용에는 감사 행위자와 사유가 필요합니다.")
        await require_admin(db, actor_user_id)
    records = list(
        (
            await db.scalars(
                select(AdminAuditLog)
                .where(
                    AdminAuditLog.action == MERGE_PROFILE.action,
                    AdminAuditLog.request_id == source_request_id,
                )
                .order_by(AdminAuditLog.log_id)
            )
        ).all()
    )
    report = MergeRollbackReport(
        dry_run=not apply,
        source_request_id=source_request_id,
        recorded_rows=len(records),
        request_id=uuid.uuid4() if apply else None,
    )
    by_type: dict[str, list[uuid.UUID]] = {"poi": [], "curated_plan_poi": []}
    for record in records:
        by_type[record.resource_type].append(uuid.UUID(record.resource_id or ""))
    # 옮길 때와 같은 차례(여행 → 추천, ID 순서)로 잠근다.
    rows: dict[uuid.UUID, TripDayPoi | CuratedPlanPoi] = {}
    for trip_row in await db.scalars(
        select(TripDayPoi)
        .where(uuid_in(TripDayPoi.attachment_id, by_type["poi"]))
        .order_by(TripDayPoi.attachment_id)
        .with_for_update()
    ):
        rows[trip_row.attachment_id] = trip_row
    for curated_row in await db.scalars(
        select(CuratedPlanPoi)
        .where(uuid_in(CuratedPlanPoi.curated_poi_id, by_type["curated_plan_poi"]))
        .order_by(CuratedPlanPoi.curated_poi_id)
        .with_for_update()
    ):
        rows[curated_row.curated_poi_id] = curated_row

    for record in records:
        before, after = record.before_state or {}, record.after_state or {}
        row = rows.get(uuid.UUID(record.resource_id or ""))
        outcome = _rollback_outcome(row, before, after)
        report.counts[outcome] += 1
        if outcome in {"moved_on", "deleted"}:
            report.skipped.append(f"{outcome}:{record.resource_type}:{record.resource_id}")
        if outcome not in {"restorable", "edited"} or row is None or not apply:
            continue
        previous = reference_state(row.feature_id, row.feature_uuid)
        row.feature_id = before["feature_id"]
        row.feature_uuid = uuid.UUID(before["feature_uuid"]) if before["feature_uuid"] else None
        if isinstance(row, TripDayPoi):
            broken_at = before["feature_link_broken_at"]
            row.feature_link_broken_at = datetime.fromisoformat(broken_at) if broken_at else None
        row.version += 1
        report.restored_rows += 1
        await append_admin_audit(
            db,
            actor_user_id=actor_user_id or uuid.UUID(int=0),
            action=ROLLBACK_ACTION,
            resource_type=record.resource_type,
            resource_id=record.resource_id,
            before_state=previous,
            after_state={
                **{key: before[key] for key in previous},
                "source_request_id": str(source_request_id),
                "version": row.version,
            },
            access_reason=(access_reason or "").strip(),
            target_pii_fields=None,
            ip_hash_input="",
            user_agent=MERGE_PROFILE.user_agent,
            request_id=report.request_id or uuid.uuid4(),
        )
    if apply:
        await db.flush()
    return report
