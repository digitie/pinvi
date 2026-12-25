"""Map 휴게소 정체 한 번의 변화(Map ADR-136) 뒤 PinVi 참조를 새 휴게소 Feature로 옮긴다.

Map transport#324 배포 뒤 Map PG 휴게소 적재가 옛 휴게소(``이름::::``)를 퇴역시키고 새 휴게소
(``이름::노선::방향``)를 새 UUID로 만든다. Map에는 redirect 장치가 없어서 PinVi가 저장한 옛 UUID는 batch
해석에서 ``retired``가 되고 사용자에게 종료된 장소로 보인다. 이 module은 Map이 낸 **모호하지 않은 옛→새
UUID 짝**(Map ``docs/etl/rest-area-fuel-link.md`` §5 "UUID 짝 조회")으로 PinVi 참조를 옮긴다.

입력은 Map이 만든 짝 파일이다(Map에 짝을 내는 API가 없다 — 형식은 ``PAIRS_FORMAT``,
``docs/runbooks/rest-area-identity-remap.md``). 파일을 먼저 검증하고(fail-close) 나서 행을 분류한다.

옮기는 대상과 규칙은 M05 reference reconciliation(``feature_reference_reconciliation``)과 같다:

- ``trip_day_pois``·``curated_plan_pois``의 살아 있는 행(``deleted_at IS NULL``).
- canonical 축은 UUID다. ``feature_uuid``가 차 있으면 그것으로, 비어 있으면 ``feature_id``가 canonical
  UUID 리터럴일 때 그것으로 본다. ``feature_id``는 옛 UUID인데 ``feature_uuid``가 다른 UUID면 모순(``conflict``)
  이라 건너뛴다.
- 옮길 때 ``feature_id``는 새 UUID 문자열로 덮고 ``feature_uuid``는 **이동만** 한다(``_rebound_uuid`` — 비어
  있던 축을 새로 새기지 않는다). ``version``을 올린다.
- Map 큐레이션 import 영수증에 묶인 추천 POI(``source_curation_import_receipt_id``)는 건드리지 않는다
  (``curation_bound``) — 영수증 FK가 UUID를 묶고 있고, Map 4a가 큐레이션 항목을 옮긴 뒤 다음 import가 새
  UUID로 다시 가져온다.
- ``feature_suggestions``는 옮기지 않는다(M05도 종결 제안은 역사 기록으로 두고, 진행 중 제안은 막는다). 옛
  휴게소를 가리키는 수만 보고한다.

행 분류와 옮기기는 Map이 중복 장소를 합친 뒤의 재매핑(``feature_merge_remap``)도 함께 쓴다.

쓰기는 행마다 ``admin_audit_log``(hash chain) 한 줄을 같은 transaction에 남긴다. 멱등이다 — 옮긴 행은 다음
실행에서 ``already_new``로 센다.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any, Final, Literal

from sqlalchemy import ColumnElement, Text, any_, cast, select
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.admin_account import AdminAccount
from app.models.curated_plan import CuratedPlanPoi
from app.models.feature_suggestion import FeatureSuggestion
from app.models.poi import TripDayPoi
from app.services.admin_audit import append_admin_audit

PAIRS_FORMAT: Final = "kor-travel-map.rest-area-identity-pairs.v1"
AUDIT_ACTION: Final = "feature.rest_area_identity_remap"
_SAMPLE_LIMIT: Final = 20


@dataclass(frozen=True, slots=True)
class RemapProfile:
    """어떤 재매핑인지 감사 기록에 남기는 이름."""

    action: str
    source: str
    user_agent: str


REST_AREA_PROFILE: Final = RemapProfile(
    action=AUDIT_ACTION,
    source="Map ADR-136 휴게소 짝",
    user_agent="pinvi-cli/rest_area_identity_remap",
)

Relation = Literal["trip_day_pois", "curated_plan_pois"]
Outcome = Literal[
    "remappable", "ambiguous", "unpaired", "conflict", "curation_bound", "already_new"
]
_OUTCOMES: Final[tuple[Outcome, ...]] = (
    "remappable",
    "ambiguous",
    "unpaired",
    "conflict",
    "curation_bound",
    "already_new",
)


class RestAreaPairsFileError(ValueError):
    """짝 파일이 계약을 어겼다 — 아무것도 쓰지 않는다."""


class RestAreaRemapActorError(PermissionError):
    """감사 기록의 행위자가 활성 관리자가 아니다."""


@dataclass(frozen=True, slots=True)
class RestAreaPairs:
    """검증된 Map 짝 파일."""

    pairs: dict[uuid.UUID, uuid.UUID]
    ambiguous: frozenset[uuid.UUID]
    retired: frozenset[uuid.UUID]
    sha256: str
    generated_at: str | None

    @property
    def new_uuids(self) -> frozenset[uuid.UUID]:
        return frozenset(self.pairs.values())

    @property
    def old_uuids(self) -> frozenset[uuid.UUID]:
        return frozenset(self.pairs) | self.ambiguous | self.retired


def canonical_uuid(value: object, *, where: str) -> uuid.UUID:
    if not isinstance(value, str):
        raise RestAreaPairsFileError(f"{where}: UUID 문자열이 아닙니다.")
    try:
        parsed = uuid.UUID(value)
    except ValueError as exc:
        raise RestAreaPairsFileError(f"{where}: UUID가 아닙니다 ({value!r}).") from exc
    if str(parsed) != value:
        raise RestAreaPairsFileError(f"{where}: canonical 소문자 UUID가 아닙니다 ({value!r}).")
    return parsed


def _canonical_uuid_literal(value: str | None) -> uuid.UUID | None:
    if value is None or len(value) != 36:
        return None
    try:
        parsed = uuid.UUID(value)
    except ValueError:
        return None
    return parsed if str(parsed) == value else None


def _list(document: Mapping[str, Any], key: str) -> list[Any]:
    value = document.get(key)
    if not isinstance(value, list):
        raise RestAreaPairsFileError(f"`{key}`는 목록이어야 합니다.")
    return value


def _uuid_set(document: Mapping[str, Any], key: str) -> set[uuid.UUID]:
    values: set[uuid.UUID] = set()
    for index, value in enumerate(_list(document, key)):
        parsed = canonical_uuid(value, where=f"{key}[{index}]")
        if parsed in values:
            raise RestAreaPairsFileError(f"`{key}`에 UUID가 중복됩니다 ({value}).")
        values.add(parsed)
    return values


def parse_rest_area_pairs(raw: bytes) -> RestAreaPairs:
    """Map 짝 파일(JSON)을 검증한다. 어긋나면 `RestAreaPairsFileError`."""

    try:
        document = json.loads(raw)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise RestAreaPairsFileError("JSON이 아닙니다.") from exc
    if not isinstance(document, dict):
        raise RestAreaPairsFileError("최상위는 객체여야 합니다.")
    if document.get("format") != PAIRS_FORMAT:
        raise RestAreaPairsFileError(f"`format`은 {PAIRS_FORMAT!r}이어야 합니다.")

    retired = _uuid_set(document, "retired_rest_area_feature_uuids")
    active = _uuid_set(document, "active_rest_area_feature_uuids")
    both = retired & active
    if both:
        raise RestAreaPairsFileError(
            f"퇴역과 활성 목록에 함께 있는 UUID가 있습니다(예: {min(map(str, both))})."
        )

    pairs: dict[uuid.UUID, uuid.UUID] = {}
    for index, row in enumerate(_list(document, "pairs")):
        if not isinstance(row, dict):
            raise RestAreaPairsFileError(f"pairs[{index}]는 객체여야 합니다.")
        old = canonical_uuid(row.get("old_feature_uuid"), where=f"pairs[{index}].old")
        new = canonical_uuid(row.get("new_feature_uuid"), where=f"pairs[{index}].new")
        if old in pairs:
            raise RestAreaPairsFileError(f"옛 UUID가 짝 둘 이상에 있습니다 ({old}).")
        if old == new:
            raise RestAreaPairsFileError(f"옛 UUID와 새 UUID가 같습니다 ({old}).")
        if new in pairs.values():
            # 옛 휴게소 둘이 한 새 휴게소로 모이면 Map 짝 질의가 깨진 것이다(이름 = 정체, ADR-136).
            raise RestAreaPairsFileError(f"새 UUID가 짝 둘 이상에 있습니다 ({new}).")
        pairs[old] = new

    ambiguous: set[uuid.UUID] = set()
    for index, row in enumerate(_list(document, "ambiguous")):
        if not isinstance(row, dict):
            raise RestAreaPairsFileError(f"ambiguous[{index}]는 객체여야 합니다.")
        old = canonical_uuid(row.get("old_feature_uuid"), where=f"ambiguous[{index}].old")
        candidates = row.get("candidate_new_feature_uuids")
        if not isinstance(candidates, list) or len(candidates) < 2:
            raise RestAreaPairsFileError(
                f"ambiguous[{index}]: 후보 새 UUID가 둘 이상이어야 합니다."
            )
        for position, candidate in enumerate(candidates):
            canonical_uuid(candidate, where=f"ambiguous[{index}].candidates[{position}]")
        if old in pairs or old in ambiguous:
            raise RestAreaPairsFileError(f"옛 UUID가 짝과 모호 목록에 함께 있습니다 ({old}).")
        ambiguous.add(old)

    # 옛 Feature가 아직 퇴역하지 않았으면(PG 적재 전) 옮기지 않는다 — 옛 UUID가 아직 살아 있다.
    not_retired = (set(pairs) | ambiguous) - retired
    if not_retired:
        sample = ", ".join(sorted(str(value) for value in not_retired)[:5])
        raise RestAreaPairsFileError(
            f"퇴역 목록에 없는 옛 UUID {len(not_retired)}개(예: {sample}) — Map PG 휴게소 적재 뒤에 다시 받으십시오."
        )
    # 새 UUID는 살아 있는 휴게소여야 한다 — 퇴역했거나 다른 짝의 옛 UUID면 옮겨 봐야 다시 깨진다.
    stale_new = (set(pairs.values()) - active) | (set(pairs.values()) & (set(pairs) | ambiguous))
    if stale_new:
        sample = ", ".join(sorted(str(value) for value in stale_new)[:5])
        raise RestAreaPairsFileError(
            f"새 UUID {len(stale_new)}개가 활성 휴게소 목록에 없거나 옛 목록에 있습니다(예: {sample})."
        )

    generated_at = document.get("generated_at")
    return RestAreaPairs(
        pairs=pairs,
        ambiguous=frozenset(ambiguous),
        retired=frozenset(retired),
        sha256=hashlib.sha256(raw).hexdigest(),
        generated_at=generated_at if isinstance(generated_at, str) else None,
    )


@dataclass(frozen=True, slots=True)
class _Row:
    relation: Relation
    target_id: uuid.UUID
    feature_id: str | None
    feature_uuid: uuid.UUID | None
    curation_bound: bool


def classify_reference(row: _Row, pairs: RestAreaPairs) -> tuple[Outcome, uuid.UUID] | None:
    """행 하나를 분류한다. 휴게소 짝과 무관하면 None. 반환 = (분류, 행이 가리키는 UUID)."""

    literal = _canonical_uuid_literal(row.feature_id)
    if row.feature_uuid is not None:
        # legacy 축은 옛 휴게소인데 canonical 축이 다른 Feature — 사람이 본다(M05 partial_pair).
        if literal is not None and literal != row.feature_uuid and literal in pairs.old_uuids:
            return "conflict", literal
        ref: uuid.UUID | None = row.feature_uuid
    else:
        ref = literal
    if ref is None:
        return None
    if ref in pairs.pairs:
        return ("curation_bound" if row.curation_bound else "remappable"), ref
    if ref in pairs.ambiguous:
        return "ambiguous", ref
    if ref in pairs.retired:
        return "unpaired", ref
    if ref in pairs.new_uuids:
        return "already_new", ref
    return None


@dataclass(slots=True)
class RelationReport:
    counts: dict[str, int] = field(default_factory=lambda: dict.fromkeys(_OUTCOMES, 0))
    samples: dict[str, list[str]] = field(default_factory=dict)
    remapped_rows: int = 0

    def add(self, outcome: Outcome, target_id: uuid.UUID, ref: uuid.UUID) -> None:
        self.counts[outcome] += 1
        if outcome in {"ambiguous", "unpaired", "conflict", "curation_bound"}:
            bucket = self.samples.setdefault(outcome, [])
            if len(bucket) < _SAMPLE_LIMIT:
                bucket.append(f"{target_id}->{ref}")

    @property
    def found(self) -> int:
        return sum(count for name, count in self.counts.items() if name != "already_new")


@dataclass(frozen=True, slots=True)
class RestAreaRemapReport:
    dry_run: bool
    pairs_sha256: str
    pairs_generated_at: str | None
    pair_count: int
    ambiguous_count: int
    retired_count: int
    relations: dict[str, RelationReport]
    suggestion_refs: int
    # 이 실행의 감사 기록을 묶는 번호. 되돌릴 때 쓴다.
    request_id: uuid.UUID | None = None

    def totals(self) -> dict[str, int]:
        totals: dict[str, int] = dict.fromkeys(_OUTCOMES, 0)
        for report in self.relations.values():
            for name, count in report.counts.items():
                totals[name] += count
        return {
            "found": sum(report.found for report in self.relations.values()),
            **totals,
            "remapped_rows": sum(report.remapped_rows for report in self.relations.values()),
        }

    def as_dict(self) -> dict[str, Any]:
        return {
            "dry_run": self.dry_run,
            "request_id": str(self.request_id) if self.request_id else None,
            "pairs": {
                "sha256": self.pairs_sha256,
                "generated_at": self.pairs_generated_at,
                "pairs": self.pair_count,
                "ambiguous": self.ambiguous_count,
                "retired": self.retired_count,
            },
            "totals": self.totals(),
            "relations": {
                name: {
                    "found": report.found,
                    **report.counts,
                    "remapped_rows": report.remapped_rows,
                    "samples": report.samples,
                }
                for name, report in self.relations.items()
            },
            # 옮기지 않는다(M05 규칙) — 옛 휴게소를 가리키는 제안 수만 낸다.
            "feature_suggestion_refs": self.suggestion_refs,
        }


async def require_admin(db: AsyncSession, actor_user_id: uuid.UUID) -> None:
    actor = await db.get(AdminAccount, actor_user_id)
    if actor is None or not actor.active or "admin" not in actor.roles:
        raise RestAreaRemapActorError("감사 행위자는 켜져 있는 admin 계정이어야 합니다.")


def uuid_in(column: Any, values: list[uuid.UUID]) -> ColumnElement[bool]:
    """배열 하나로 견준다. 짝이 많아도 질의 인자 수 상한에 걸리지 않는다."""
    matched: ColumnElement[bool] = column == any_(cast(values, ARRAY(PgUUID(as_uuid=True))))
    return matched


def _text_in(column: Any, values: list[str]) -> ColumnElement[bool]:
    matched: ColumnElement[bool] = column == any_(cast(values, ARRAY(Text())))
    return matched


def _refs_filter_values(pairs: RestAreaPairs) -> tuple[list[uuid.UUID], list[str]]:
    known = sorted(pairs.old_uuids | pairs.new_uuids, key=str)
    return known, [str(value) for value in known]


async def _locked_trip_rows(db: AsyncSession, pairs: RestAreaPairs) -> list[TripDayPoi]:
    uuids, literals = _refs_filter_values(pairs)
    return list(
        (
            await db.scalars(
                select(TripDayPoi)
                .where(
                    TripDayPoi.deleted_at.is_(None),
                    uuid_in(TripDayPoi.feature_uuid, uuids)
                    | _text_in(TripDayPoi.feature_id, literals),
                )
                .order_by(TripDayPoi.attachment_id)
                .with_for_update()
            )
        ).all()
    )


async def _locked_curated_rows(db: AsyncSession, pairs: RestAreaPairs) -> list[CuratedPlanPoi]:
    uuids, literals = _refs_filter_values(pairs)
    return list(
        (
            await db.scalars(
                select(CuratedPlanPoi)
                .where(
                    CuratedPlanPoi.deleted_at.is_(None),
                    uuid_in(CuratedPlanPoi.feature_uuid, uuids)
                    | _text_in(CuratedPlanPoi.feature_id, literals),
                )
                .order_by(CuratedPlanPoi.curated_poi_id)
                .with_for_update()
            )
        ).all()
    )


async def _suggestion_refs(db: AsyncSession, pairs: RestAreaPairs) -> int:
    olds = sorted(pairs.old_uuids, key=str)
    rows = (
        await db.scalars(
            select(FeatureSuggestion.request_id).where(
                uuid_in(FeatureSuggestion.target_feature_uuid, olds)
                | _text_in(FeatureSuggestion.target_feature_id, [str(value) for value in olds])
            )
        )
    ).all()
    return len(rows)


def reference_state(feature_id: str | None, feature_uuid: uuid.UUID | None) -> dict[str, Any]:
    return {
        "feature_id": feature_id,
        "feature_uuid": str(feature_uuid) if feature_uuid is not None else None,
    }


async def run_rest_area_identity_remap(
    db: AsyncSession,
    pairs: RestAreaPairs,
    *,
    apply: bool,
    actor_user_id: uuid.UUID | None = None,
    access_reason: str | None = None,
    profile: RemapProfile = REST_AREA_PROFILE,
) -> RestAreaRemapReport:
    """짝으로 PinVi 참조를 분류하고 ``apply``면 옮긴다. commit은 호출자가 한다.

    dry-run도 같은 잠금·분류를 거친다(호출자가 rollback한다) — 적용 때와 같은 수를 낸다.
    """

    audit_actor = actor_user_id or uuid.UUID(int=0)
    if apply:
        if actor_user_id is None or not (access_reason or "").strip():
            raise RestAreaRemapActorError("적용에는 감사 행위자와 사유가 필요합니다.")
        await require_admin(db, actor_user_id)
    run_request_id = uuid.uuid4()
    reason = f"{(access_reason or '').strip()} ({profile.source} sha256={pairs.sha256})"

    relations: dict[str, RelationReport] = {
        "trip_day_pois": RelationReport(),
        "curated_plan_pois": RelationReport(),
    }

    async def handle(
        relation: Relation,
        target: TripDayPoi | CuratedPlanPoi,
        target_id: uuid.UUID,
        curation_bound: bool,
    ) -> None:
        report = relations[relation]
        classified = classify_reference(
            _Row(
                relation=relation,
                target_id=target_id,
                feature_id=target.feature_id,
                feature_uuid=target.feature_uuid,
                curation_bound=curation_bound,
            ),
            pairs,
        )
        if classified is None:
            return
        outcome, ref = classified
        report.add(outcome, target_id, ref)
        if outcome != "remappable" or not apply:
            return
        new_uuid = pairs.pairs[ref]
        before = reference_state(target.feature_id, target.feature_uuid)
        target.feature_id = str(new_uuid)
        # canonical 축은 이동만 한다(M05 `_rebound_uuid`와 같은 규칙) — 비어 있던 축은 비워 둔다.
        target.feature_uuid = new_uuid if target.feature_uuid is not None else None
        after = reference_state(target.feature_id, target.feature_uuid)
        if isinstance(target, TripDayPoi):
            # 살아 있는 새 휴게소로 이어졌다 — 옛 휴게소 퇴역으로 붙은 "깨진 링크" 표시를 지운다(되돌리기용으로 남긴다).
            broken_at = target.feature_link_broken_at
            before["feature_link_broken_at"] = broken_at.isoformat() if broken_at else None
            target.feature_link_broken_at = None
            after["feature_link_broken_at"] = None
        target.version += 1
        report.remapped_rows += 1
        await append_admin_audit(
            db,
            actor_user_id=audit_actor,
            action=profile.action,
            resource_type="poi" if relation == "trip_day_pois" else "curated_plan_poi",
            resource_id=str(target_id),
            before_state=before,
            after_state={
                **after,
                "old_feature_uuid": str(ref),
                "pairs_sha256": pairs.sha256,
                "version": target.version,
            },
            access_reason=reason,
            target_pii_fields=None,
            ip_hash_input="",
            user_agent=profile.user_agent,
            request_id=run_request_id,
        )

    for trip_row in await _locked_trip_rows(db, pairs):
        await handle("trip_day_pois", trip_row, trip_row.attachment_id, False)
    for curated_row in await _locked_curated_rows(db, pairs):
        await handle(
            "curated_plan_pois",
            curated_row,
            curated_row.curated_poi_id,
            curated_row.source_curation_import_receipt_id is not None,
        )
    if apply:
        await db.flush()

    return RestAreaRemapReport(
        dry_run=not apply,
        pairs_sha256=pairs.sha256,
        pairs_generated_at=pairs.generated_at,
        pair_count=len(pairs.pairs),
        ambiguous_count=len(pairs.ambiguous),
        retired_count=len(pairs.retired),
        relations=relations,
        suggestion_refs=await _suggestion_refs(db, pairs),
        request_id=run_request_id if apply else None,
    )
