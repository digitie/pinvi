"""Trip 도메인 — CRUD + 동반자 + 공유 토큰. `docs/api/trips.md`."""

from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from itertools import pairwise
from math import asin, cos, radians, sin, sqrt
from typing import Any, Literal

from kortravelcommon.hash_chain import sha256_hex
from sqlalchemy import ColumnElement, and_, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import generate_opaque_token
from app.models.attachment import CuratedPlanAttachment
from app.models.comment import TripComment
from app.models.companion import TripCompanion
from app.models.email_queue import EmailQueue
from app.models.poi import TripDayPoi
from app.models.share_link import TripShareLink
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.models.user import User
from app.schemas.trip import MAX_TRIP_DAYS, MAX_TRIP_DAYS_MESSAGE, EmailInvitePreview
from app.services import lexorank
from app.services.email_service import enqueue_trip_invite_email
from app.services.poi_research import enqueue_research, research_reference
from app.services.rustfs_storage import InvalidStorageRefError, validate_attachment_storage_ref
from app.services.storage_lifecycle import (
    TRASH_RETENTION_DAYS,
    assert_copy_sources_writable,
    claim_attachment_upload,
)
from app.services.storage_policy import (
    AttachmentQuotaError,
    assert_attachment_capacity,
    assert_attachment_quota,
    preserve_deleted_day_attachment_charges,
)


class TripError(Exception):
    code: str = "INTERNAL_ERROR"


class TripNotFoundError(TripError):
    code = "RESOURCE_NOT_FOUND"


class TripValidationError(TripError):
    code = "VALIDATION_ERROR"


class TripVersionConflictError(TripError):
    code = "VERSION_CONFLICT"


class TripPermissionError(TripError):
    code = "PERMISSION_DENIED"


class TripCompanionConflictError(TripError):
    code = "COMPANION_ALREADY_EXISTS"


class TripCommentNotFoundError(TripError):
    code = "RESOURCE_NOT_FOUND"


class TripDayConflictError(TripError):
    code = "TRIP_DAY_CONFLICT"


class TripDayValidationError(TripError):
    code = "VALIDATION_ERROR"


class TripDayNotFoundError(TripError):
    code = "RESOURCE_NOT_FOUND"


class DayHasPoisError(TripError):
    """일자에 POI가 남아 있는데 force 없이 삭제하려 할 때(ADR-055 F2). 409로 매핑."""

    code = "DAY_HAS_POIS"

    def __init__(self, message: str, *, poi_count: int) -> None:
        super().__init__(message)
        self.poi_count = poi_count


class TripCopyError(TripError):
    code = "TRIP_COPY_ERROR"


class TripAttachmentNotFoundError(TripError):
    code = "RESOURCE_NOT_FOUND"


class TripAttachmentLimitError(TripError):
    code = "ATTACHMENT_LIMIT_EXCEEDED"


class TripAttachmentStorageRefError(TripError):
    code = "INVALID_ATTACHMENT_STORAGE_REF"


class TripTrashExpiredError(TripError):
    code = "TRIP_TRASH_EXPIRED"


class TripAttachmentQuotaError(TripError):
    code = "ATTACHMENT_QUOTA_EXCEEDED"


class TripOptimizeError(TripError):
    code = "TRIP_OPTIMIZE_ERROR"


class TripOptimizeConflictError(TripError):
    code = "TRIP_OPTIMIZE_CONFLICT"


_SHARE_LAST_USED_THROTTLE = timedelta(minutes=1)

TripBucket = Literal["future", "past", "all"]
TripListScope = Literal["all", "owned", "joined"]
TripListSort = Literal["-updated_at", "start_date", "-start_date", "title"]
TripStatus = Literal["draft", "planned", "in_progress", "completed", "archived"]
TripVisibility = Literal["private", "unlisted", "public"]
TripCopyScope = Literal["all", "day", "range"]


async def create_trip(
    db: AsyncSession,
    *,
    owner_user_id: uuid.UUID,
    title: str,
    description: str | None,
    region_hint: str | None,
    primary_region_code: str | None,
    start_date: date | None,
    end_date: date | None,
    visibility: str,
) -> Trip:
    trip = Trip(
        owner_user_id=owner_user_id,
        title=title,
        description=description,
        region_hint=region_hint,
        primary_region_code=primary_region_code,
        primary_region_source="manual" if primary_region_code is not None else None,
        start_date=start_date,
        end_date=end_date,
        visibility=visibility,
    )
    db.add(trip)
    await db.flush()
    if start_date is not None and end_date is not None:
        # ADR-055: date는 override-only. day layer는 만들되 date는 NULL로 두고
        # effective_date를 read-path에서 파생한다.
        for offset in range((end_date - start_date).days + 1):
            db.add(TripDay(trip_id=trip.trip_id, day_index=offset + 1))
    # 생성 요청에 포함된 동행과 초대 메일까지 한 번에 확정한다.
    return trip


async def _active_trip(db: AsyncSession, trip_id: uuid.UUID, *, lock: bool = False) -> Trip:
    stmt = select(Trip).where(Trip.trip_id == trip_id, Trip.deleted_at.is_(None))
    if lock:
        # 링크 참여와 이메일 수락·나가기·역할 변경은 모두 여행 행부터 잠근다.
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    trip = await db.scalar(stmt)
    if trip is None:
        raise TripNotFoundError("여행을 찾을 수 없습니다.")
    return trip


async def get_trip_owned_by_user(
    db: AsyncSession, *, trip_id: uuid.UUID, user_id: uuid.UUID, lock: bool = False
) -> Trip:
    trip = await _active_trip(db, trip_id, lock=lock)
    if trip.owner_user_id != user_id:
        raise TripPermissionError("여행 소유자만 수행할 수 있습니다.")
    return trip


async def get_trip_for_user(db: AsyncSession, *, trip_id: uuid.UUID, user_id: uuid.UUID) -> Trip:
    trip, _ = await get_trip_access(db, trip_id=trip_id, user_id=user_id)
    return trip


# 역할 권한: owner = 소유자, co_owner/editor = 편집 가능, viewer = 읽기 전용.
TripRole = Literal["owner", "co_owner", "editor", "viewer"]
_WRITE_ROLES: frozenset[str] = frozenset({"owner", "co_owner", "editor"})
_MANAGEMENT_ROLES: frozenset[str] = frozenset({"owner", "co_owner"})


async def get_trip_access(
    db: AsyncSession, *, trip_id: uuid.UUID, user_id: uuid.UUID, lock: bool = False
) -> tuple[Trip, TripRole]:
    """여행 + 호출자의 유효 역할을 반환. 멤버가 아니면 PermissionError."""
    trip = await _active_trip(db, trip_id, lock=lock)
    if trip.owner_user_id == user_id:
        return trip, "owner"
    role = await _companion_role(db, trip_id, user_id)
    if role not in {"co_owner", "editor", "viewer"}:
        raise TripPermissionError("이 여행에 대한 권한이 없습니다.")
    return trip, role  # type: ignore[return-value]


async def get_trip_for_user_write(
    db: AsyncSession, *, trip_id: uuid.UUID, user_id: uuid.UUID
) -> Trip:
    """편집(쓰기) 권한 검증 — owner/co_owner/editor만 허용, viewer는 거부."""
    # 강등·제외가 먼저 잠갔다면 기다린 뒤 새 문장에서 역할을 읽는다.
    # 쓰기 전에 트랜잭션을 끝낸 호출자는 저장 직전에 이 검사를 다시 해야 한다.
    trip, role = await get_trip_access(db, trip_id=trip_id, user_id=user_id, lock=True)
    if role not in _WRITE_ROLES:
        raise TripPermissionError("이 여행을 편집할 권한이 없습니다.")
    return trip


def can_manage_trip(role: TripRole) -> bool:
    """owner/co_owner만 동반자 PII·공유 링크 등 관리 정보를 볼 수 있다."""
    return role in _MANAGEMENT_ROLES


@dataclass(frozen=True)
class TripListCursor:
    """페이지네이션 커서. 기본 정렬(-updated_at)은 keyset, 그 외는 offset."""

    offset: int = 0
    updated_at: datetime | None = None
    trip_id: uuid.UUID | None = None


def _escape_like(value: str) -> str:
    # ilike 와일드카드(% _)와 escape(\)를 리터럴로 취급 — 검색어 의미 변질 방지.
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def list_trips_for_owner(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    bucket: TripBucket = "future",
    scope: TripListScope = "owned",
    q: str | None = None,
    status_filter: TripStatus | None = None,
    visibility_filter: TripVisibility | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    sort: TripListSort = "-updated_at",
    limit: int = 20,
    cursor: TripListCursor | None = None,
    trashed: bool = False,
) -> tuple[list[Trip], bool]:
    cursor = cursor or TripListCursor()
    today = datetime.now(UTC).date()
    owned = Trip.owner_user_id == user_id
    access: ColumnElement[bool] = owned
    if not trashed and scope != "owned":
        joined = Trip.trip_id.in_(
            select(TripCompanion.trip_id).where(
                TripCompanion.user_id == user_id, TripCompanion.joined_at.is_not(None)
            )
        )
        access = or_(owned, joined) if scope == "all" else and_(~owned, joined)
    filters = [
        access,
        Trip.deleted_at.is_not(None) if trashed else Trip.deleted_at.is_(None),
    ]
    # 휴지통은 일정 버킷과 무관하다 — 지난 여행도 복원 대상이므로 bucket을 적용하지 않는다.
    if trashed:
        pass
    elif bucket == "future":
        filters.append(or_(Trip.end_date.is_(None), Trip.end_date >= today))
    elif bucket == "past":
        filters.append(Trip.end_date < today)
    normalized_q = q.strip() if q is not None else None
    if normalized_q:
        needle = f"%{_escape_like(normalized_q)}%"
        filters.append(
            or_(
                Trip.title.ilike(needle, escape="\\"),
                Trip.description.ilike(needle, escape="\\"),
                Trip.region_hint.ilike(needle, escape="\\"),
            )
        )
    if status_filter is not None:
        filters.append(Trip.status == status_filter)
    if visibility_filter is not None:
        filters.append(Trip.visibility == visibility_filter)
    if date_from is not None:
        filters.append(Trip.end_date >= date_from)
    if date_to is not None:
        filters.append(Trip.start_date <= date_to)

    # 기본 -updated_at 정렬은 keyset(updated_at, trip_id)으로 — 동시 쓰기 시 page skip/중복 회피.
    use_keyset = sort == "-updated_at"
    if use_keyset and cursor.updated_at is not None and cursor.trip_id is not None:
        filters.append(
            or_(
                Trip.updated_at < cursor.updated_at,
                and_(Trip.updated_at == cursor.updated_at, Trip.trip_id > cursor.trip_id),
            )
        )
    stmt = select(Trip).where(*filters).order_by(*_trip_list_ordering(sort)).limit(limit + 1)
    if not use_keyset:
        stmt = stmt.offset(cursor.offset)
    result = await db.execute(stmt)
    rows = list(result.scalars())
    return rows[:limit], len(rows) > limit


def _trip_list_ordering(sort: TripListSort) -> tuple[Any, ...]:
    if sort == "start_date":
        return Trip.start_date.is_(None).asc(), Trip.start_date.asc(), Trip.trip_id.asc()
    if sort == "-start_date":
        return Trip.start_date.is_(None).asc(), Trip.start_date.desc(), Trip.trip_id.asc()
    if sort == "title":
        return func.lower(Trip.title).asc(), Trip.trip_id.asc()
    return Trip.updated_at.desc(), Trip.trip_id.asc()


async def update_trip(
    db: AsyncSession,
    *,
    trip: Trip,
    expected_version: int,
    patch: dict[str, Any],
) -> Trip:
    # 같은 If-Match의 동시 PATCH(소유자·공유 편집 링크)와 휴지통 이동을 직렬화한다.
    await db.refresh(trip, with_for_update=True)
    if trip.deleted_at is not None:
        raise TripNotFoundError("여행을 찾을 수 없습니다.")
    if trip.version != expected_version:
        raise TripVersionConflictError("동시 편집 충돌 — 다시 불러와 주세요.")
    # PATCH에서 생략하거나 null인 날짜는 기존 값을 유지한다.
    start_date = patch.get("start_date") or trip.start_date
    end_date = patch.get("end_date") or trip.end_date
    if (start_date is None) != (end_date is None):
        raise TripValidationError("시작일과 종료일을 함께 입력하거나 둘 다 비워두세요.")
    if start_date is not None and end_date is not None and end_date < start_date:
        raise TripValidationError("종료일은 시작일 이후여야 합니다.")
    dates_changed = start_date != trip.start_date or end_date != trip.end_date
    # 날짜를 바꿀 때만 상한을 본다 — 상한 도입 전에 만든 긴 여행도 제목 등은 계속 고칠 수 있다.
    if (
        dates_changed
        and start_date is not None
        and end_date is not None
        and (end_date - start_date).days + 1 > MAX_TRIP_DAYS
    ):
        raise TripValidationError(MAX_TRIP_DAYS_MESSAGE)
    if start_date != trip.start_date:
        # 시작일이 바뀌면 지정 날짜 없는 일자의 날짜가 함께 움직인다 — 다른 일자의 지정 날짜와
        # 겹치면 같은 날짜 일자가 두 개가 된다(#649와 같은 불변식).
        seen: dict[date, int] = {}
        days = await db.scalars(
            select(TripDay).where(TripDay.trip_id == trip.trip_id).order_by(TripDay.day_index)
        )
        for day in days:
            effective = day.date or default_trip_day_date(start_date, day.day_index)
            if effective is None:
                continue
            if effective in seen:
                raise TripValidationError(
                    f"{seen[effective]}일차와 {day.day_index}일차의 날짜가 겹칩니다. "
                    "일자 날짜를 먼저 바꿔 주세요."
                )
            seen[effective] = day.day_index
    if "primary_region_code" in patch:
        primary_region_code = patch.pop("primary_region_code")
        trip.primary_region_code = primary_region_code
        trip.primary_region_source = "manual" if primary_region_code is not None else None
    for key, value in patch.items():
        if value is not None or key in {
            "description",
            "region_hint",
            "cover_attachment_id",
        }:
            setattr(trip, key, value)
    trip.version += 1
    await db.commit()
    await db.refresh(trip)
    return trip


async def restore_trip(db: AsyncSession, *, trip_id: uuid.UUID, owner_user_id: uuid.UUID) -> Trip:
    trip = await db.scalar(
        select(Trip)
        .where(
            Trip.trip_id == trip_id,
            Trip.owner_user_id == owner_user_id,
            Trip.deleted_at.is_not(None),
        )
        .with_for_update()
    )
    if trip is None or trip.deleted_at is None:
        raise TripNotFoundError("휴지통에서 여행을 찾을 수 없습니다.")
    if trip.purge_started_at is not None or trip.deleted_at <= datetime.now(UTC) - timedelta(
        days=TRASH_RETENTION_DAYS
    ):
        raise TripTrashExpiredError("30일 보관 기한이 지난 여행은 복원할 수 없습니다.")
    # 휴지통의 첨부도 이미 쿼터에 포함된다. 복원은 추가 저장 공간을 만들지 않는다.
    trip.deleted_at = None
    trip.status = "draft"
    trip.version += 1
    await db.commit()
    await db.refresh(trip)
    return trip


async def delete_or_transfer_trip(
    db: AsyncSession,
    *,
    trip: Trip,
    actor_user_id: uuid.UUID,
    mode: str,
    new_owner_user_id: uuid.UUID | None,
) -> Trip:
    if mode == "soft_delete":
        # PATCH 와 같은 행 잠금 — 동시 PATCH 뒤 옛 version 으로 덮어 같은 version 두 상태가 생기지 않게.
        await db.refresh(trip, with_for_update=True)
        if trip.deleted_at is not None:
            raise TripNotFoundError("여행을 찾을 수 없습니다.")
        trip.status = "archived"
        trip.deleted_at = datetime.now(UTC)
        trip.version += 1
        await db.commit()
        await db.refresh(trip)
        return trip

    if new_owner_user_id is None:
        raise TripCopyError("새 owner가 필요합니다.")
    new_owner = await db.scalar(
        select(User).where(User.user_id == new_owner_user_id, User.deleted_at.is_(None))
    )
    if new_owner is None:
        raise TripNotFoundError("새 owner 사용자를 찾을 수 없습니다.")
    if new_owner.user_id == trip.owner_user_id:
        raise TripCopyError("현재 owner와 동일한 사용자에게 이전할 수 없습니다.")

    new_owner_companion = await db.scalar(
        select(TripCompanion).where(
            TripCompanion.trip_id == trip.trip_id,
            TripCompanion.user_id == new_owner.user_id,
        )
    )
    if new_owner_companion is not None:
        await db.delete(new_owner_companion)

    former_owner_companion = await db.scalar(
        select(TripCompanion).where(
            TripCompanion.trip_id == trip.trip_id,
            TripCompanion.user_id == actor_user_id,
        )
    )
    if former_owner_companion is None:
        now = datetime.now(UTC)
        db.add(
            TripCompanion(
                trip_id=trip.trip_id,
                user_id=actor_user_id,
                role="co_owner",
                invited_at=now,
                joined_at=now,
            )
        )
    else:
        former_owner_companion.role = "co_owner"
        former_owner_companion.joined_at = former_owner_companion.joined_at or datetime.now(UTC)

    trip.owner_user_id = new_owner.user_id
    trip.version += 1
    await db.commit()
    await db.refresh(trip)
    return trip


async def create_trip_day(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    day_index: int,
    date_value: date | None,
    title: str | None,
    note: str | None,
    marker_color: str | None = None,
) -> TripDay:
    day = TripDay(
        trip_id=trip_id,
        day_index=day_index,
        date=date_value,
        title=title,
        note=note,
        marker_color=marker_color,
    )
    db.add(day)
    await _bump_trip_version(db, trip_id=trip_id)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise TripDayConflictError("이미 존재하는 day_index입니다.") from exc
    await db.refresh(day)
    return day


def trip_day_limit(start_date: date | None, end_date: date | None) -> int | None:
    if start_date is None or end_date is None:
        return None
    return (end_date - start_date).days + 1


def default_trip_day_date(start_date: date | None, day_index: int) -> date | None:
    if start_date is None:
        return None
    return start_date + timedelta(days=day_index - 1)


async def validate_trip_day_payload(
    db: AsyncSession,
    *,
    trip: Trip,
    day_index: int,
    date_value: date | None,
    exclude_day_index: int | None = None,
    extend_end_date: bool = False,
) -> None:
    """일자 payload를 검증한다.

    ``extend_end_date``(일자 추가 경로)이면 ``MAX_TRIP_DAYS`` 상한 안에서 종료일을 그 일자까지
    늘린다. 같은 트랜잭션에서 일자가 만들어질 때 함께 커밋된다.
    """
    await db.refresh(trip, with_for_update=True)
    if trip.deleted_at is not None:
        raise TripNotFoundError("여행을 찾을 수 없습니다.")
    if extend_end_date:
        if trip.start_date is not None and trip.end_date is not None:
            # 상한은 종료일을 늘려야 할 때만 본다 — 상한 도입 전의 긴 여행도 기간 안 빈 일자는 채울 수 있다.
            needed_end = date_value or default_trip_day_date(trip.start_date, day_index)
            if needed_end is not None and needed_end > trip.end_date:
                if (needed_end - trip.start_date).days + 1 > MAX_TRIP_DAYS:
                    raise TripDayValidationError(MAX_TRIP_DAYS_MESSAGE)
                trip.end_date = needed_end
        elif day_index > MAX_TRIP_DAYS:
            raise TripDayValidationError(MAX_TRIP_DAYS_MESSAGE)
    limit = trip_day_limit(trip.start_date, trip.end_date)
    if limit is not None and day_index > limit:
        raise TripDayValidationError(f"여행 기간은 최대 {limit}일입니다.")
    effective_date = date_value or default_trip_day_date(trip.start_date, day_index)
    if effective_date is None:
        return
    if trip.start_date is not None and effective_date < trip.start_date:
        raise TripDayValidationError("일자 날짜는 여행 시작일 이후여야 합니다.")
    if trip.end_date is not None and effective_date > trip.end_date:
        raise TripDayValidationError("일자 날짜는 여행 종료일 이전이어야 합니다.")

    days = await db.scalars(select(TripDay).where(TripDay.trip_id == trip.trip_id))
    for day in days:
        if day.day_index == exclude_day_index:
            continue
        other_date = day.date or default_trip_day_date(trip.start_date, day.day_index)
        if other_date == effective_date:
            message = f"이미 {day.day_index}일차에서 쓰는 날짜입니다."
            if exclude_day_index is not None:
                raise TripDayValidationError(message)
            raise TripDayConflictError(message)


async def next_available_trip_day_index(db: AsyncSession, *, trip: Trip) -> int:
    result = await db.execute(
        select(TripDay.day_index)
        .where(TripDay.trip_id == trip.trip_id)
        .order_by(TripDay.day_index.asc())
    )
    used = set(result.scalars())
    limit = trip_day_limit(trip.start_date, trip.end_date)
    max_candidate = limit if limit is not None else (max(used) if used else 0) + 1
    for day_index in range(1, max_candidate + 1):
        if day_index not in used:
            return day_index
    # 기간 안의 일자가 다 찼으면 다음 일자 — 생성 경로가 상한 안에서 종료일을 늘린다.
    # 기간을 줄인 뒤 기간 밖에 남은 일자 번호는 건너뛴다.
    next_index = max_candidate + 1
    while next_index in used:
        next_index += 1
    return next_index


async def get_trip_day(db: AsyncSession, *, trip_id: uuid.UUID, day_index: int) -> TripDay:
    day = await db.scalar(
        select(TripDay).where(TripDay.trip_id == trip_id, TripDay.day_index == day_index)
    )
    if day is None:
        raise TripDayNotFoundError("여행 day를 찾을 수 없습니다.")
    return day


async def update_trip_day(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    day_index: int,
    expected_version: int,
    patch: dict[str, Any],
) -> TripDay:
    trip = await db.scalar(
        select(Trip).where(Trip.trip_id == trip_id, Trip.deleted_at.is_(None)).with_for_update()
    )
    if trip is None:
        raise TripNotFoundError("여행을 찾을 수 없습니다.")
    day = await get_trip_day(db, trip_id=trip_id, day_index=day_index)
    if day.version != expected_version:
        raise TripVersionConflictError("동시 편집 충돌 — 다시 불러와 주세요.")
    if "date" in patch:
        await validate_trip_day_payload(
            db,
            trip=trip,
            day_index=day_index,
            date_value=patch["date"],
            exclude_day_index=day_index,
        )
    for key, value in patch.items():
        setattr(day, key, value)
    day.version += 1
    await _bump_trip_version(db, trip_id=trip_id)
    await db.commit()
    await db.refresh(day)
    return day


async def delete_trip_day(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    day_index: int,
    expected_version: int,
    force: bool = False,
) -> int:
    """일자를 삭제한다. POI가 남아 있으면 `force`가 없는 한 `DayHasPoisError`(409, ADR-055 F2).

    Returns:
        함께 삭제된(FK CASCADE) 활성 POI 수.
    """
    # POI 생성·이동과 같은 여행 잠금을 먼저 잡아 빈 일자 확인과 삭제를 직렬화한다.
    locked = await db.scalar(
        select(Trip).where(Trip.trip_id == trip_id, Trip.deleted_at.is_(None)).with_for_update()
    )
    if locked is None:
        raise TripNotFoundError("여행을 찾을 수 없습니다.")
    day = await get_trip_day(db, trip_id=trip_id, day_index=day_index)
    if day.version != expected_version:
        raise TripVersionConflictError("동시 편집 충돌 — 다시 불러와 주세요.")
    poi_count = int(
        await db.scalar(
            select(func.count())
            .select_from(TripDayPoi)
            .where(
                TripDayPoi.trip_id == trip_id,
                TripDayPoi.day_index == day_index,
                TripDayPoi.deleted_at.is_(None),
            )
        )
        or 0
    )
    if poi_count > 0 and not force:
        raise DayHasPoisError(
            f"이 일자에는 POI {poi_count}개가 있습니다. 삭제하면 함께 제거됩니다.",
            poi_count=poi_count,
        )
    await preserve_deleted_day_attachment_charges(db, trip_id=trip_id, day_index=day_index)
    # FK(trip_id, day_index) ON DELETE CASCADE로 trip_day_pois도 함께 하드 삭제된다.
    await db.delete(day)
    await _bump_trip_version(db, trip_id=trip_id)
    await db.commit()
    return poi_count


async def copy_trip(
    db: AsyncSession,
    *,
    source_trip: Trip,
    actor_user_id: uuid.UUID,
    title: str | None,
    scope: TripCopyScope,
    day_index: int | None,
    start_day_index: int | None,
    end_day_index: int | None,
    date_shift_days: int,
    target_trip_id: uuid.UUID | None,
    commit: bool = True,
) -> tuple[Trip, bool, int, int, int]:
    days = await _select_copy_days(
        db,
        trip_id=source_trip.trip_id,
        scope=scope,
        day_index=day_index,
        start_day_index=start_day_index,
        end_day_index=end_day_index,
    )
    source_day_indexes = None if scope == "all" else [day.day_index for day in days]

    created_trip = False
    if target_trip_id is None:
        target_trip = Trip(
            owner_user_id=actor_user_id,
            title=title or f"{source_trip.title} copy",
            description=source_trip.description,
            region_hint=source_trip.region_hint,
            primary_region_code=source_trip.primary_region_code,
            primary_region_source=source_trip.primary_region_source,
            start_date=_shift_date(source_trip.start_date, date_shift_days),
            end_date=_shift_date(source_trip.end_date, date_shift_days),
            visibility="private",
            status="draft",
        )
        db.add(target_trip)
        await db.flush()
        created_trip = True
    else:
        existing_target_trip = await db.scalar(
            select(Trip)
            .where(Trip.trip_id == target_trip_id, Trip.deleted_at.is_(None))
            .with_for_update()
        )
        if existing_target_trip is None:
            raise TripNotFoundError("대상 여행을 찾을 수 없습니다.")
        if existing_target_trip.owner_user_id != actor_user_id:
            raise TripPermissionError("대상 여행 소유자만 합칠 수 있습니다.")
        target_trip = existing_target_trip

    copied_day_count = 0
    for source_day in days:
        target_day = await db.scalar(
            select(TripDay).where(
                TripDay.trip_id == target_trip.trip_id,
                TripDay.day_index == source_day.day_index,
            )
        )
        if target_day is None:
            db.add(
                TripDay(
                    trip_id=target_trip.trip_id,
                    day_index=source_day.day_index,
                    date=_shift_date(source_day.date, date_shift_days),
                    title=source_day.title,
                    note=source_day.note,
                    marker_color=source_day.marker_color,
                )
            )
            copied_day_count += 1

    source_pois = await _list_copy_pois(
        db,
        trip_id=source_trip.trip_id,
        day_indexes=source_day_indexes,
    )
    last_sort: dict[int, str | None] = {}
    poi_id_map: dict[uuid.UUID, uuid.UUID] = {}
    copied_poi_count = 0
    for source_poi in source_pois:
        if not created_trip and source_poi.day_index not in last_sort:
            last_sort[source_poi.day_index] = await _max_sort_order(
                db,
                target_trip.trip_id,
                source_poi.day_index,
            )
        sort_order = source_poi.sort_order
        if not created_trip:
            sort_order = lexorank.between(last_sort[source_poi.day_index], None)
            last_sort[source_poi.day_index] = sort_order
        copied = TripDayPoi(
            trip_id=target_trip.trip_id,
            day_index=source_poi.day_index,
            sort_order=sort_order,
            feature_id=source_poi.feature_id,
            # 참조의 두 축은 함께 옮긴다(admin_trip_operations._clone_poi와 동일).
            feature_uuid=source_poi.feature_uuid,
            feature_link_broken_at=source_poi.feature_link_broken_at,
            feature_snapshot=source_poi.feature_snapshot,
            is_private=source_poi.is_private,
            pin_consent_owner_id=source_poi.pin_consent_owner_id or source_poi.added_by_user_id,
            source=source_poi.source,
            external_ref=source_poi.external_ref,
            custom_marker_color=source_poi.custom_marker_color,
            custom_marker_icon=source_poi.custom_marker_icon,
            planned_arrival_at=_shift_datetime(source_poi.planned_arrival_at, date_shift_days),
            planned_departure_at=_shift_datetime(source_poi.planned_departure_at, date_shift_days),
            user_note=source_poi.user_note,
            budget_amount=source_poi.budget_amount,
            actual_amount=source_poi.actual_amount,
            currency=source_poi.currency,
            user_url=source_poi.user_url,
            added_by_user_id=actor_user_id,
        )
        db.add(copied)
        await db.flush()
        poi_id_map[source_poi.attachment_id] = copied.attachment_id
        copied_poi_count += 1

    copied_attachment_count = await _copy_trip_attachments(
        db,
        source_trip_id=source_trip.trip_id,
        target_trip_id=target_trip.trip_id,
        source_day_indexes=source_day_indexes,
        poi_id_map=poi_id_map,
        actor_user_id=actor_user_id,
        include_trip_level=scope == "all",
    )
    await enqueue_research(db, (research_reference(src) for src in source_pois))
    target_trip.version += 1
    if commit:
        await db.commit()
        await db.refresh(target_trip)
    else:
        await db.flush()
    return target_trip, created_trip, copied_day_count, copied_poi_count, copied_attachment_count


async def get_trip_for_share_token(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    token: str,
) -> tuple[Trip, TripShareLink]:
    share = await db.scalar(
        select(TripShareLink).where(
            TripShareLink.trip_id == trip_id,
            TripShareLink.token_hash == sha256_hex(token),
            TripShareLink.revoked_at.is_(None),
        )
    )
    now = datetime.now(UTC)
    if share is None or (share.expires_at is not None and share.expires_at <= now):
        raise TripNotFoundError("공유 토큰을 찾을 수 없습니다.")
    trip = await db.scalar(select(Trip).where(Trip.trip_id == trip_id, Trip.deleted_at.is_(None)))
    if trip is None:
        raise TripNotFoundError("여행을 찾을 수 없습니다.")
    # last_used_at 갱신은 best-effort throttle — 매 요청 write/commit(증폭 DoS) 회피.
    last_used = share.last_used_at
    if last_used is None or (now - last_used) >= _SHARE_LAST_USED_THROTTLE:
        share.last_used_at = now
        await db.commit()
        await db.refresh(share)
    return trip, share


async def list_attachments(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID | None = None,
    trip_day_index: int | None = None,
    trip_poi_id: uuid.UUID | None = None,
) -> list[CuratedPlanAttachment]:
    filters: list[Any] = [CuratedPlanAttachment.deleted_at.is_(None)]
    if trip_id is not None:
        filters.append(CuratedPlanAttachment.trip_id == trip_id)
        if trip_day_index is None and trip_poi_id is None:
            filters.append(CuratedPlanAttachment.trip_day_index.is_(None))
    if trip_day_index is not None:
        filters.append(CuratedPlanAttachment.trip_day_index == trip_day_index)
    if trip_poi_id is not None:
        filters.append(CuratedPlanAttachment.trip_poi_id == trip_poi_id)
    result = await db.execute(
        select(CuratedPlanAttachment)
        .where(*filters)
        .order_by(CuratedPlanAttachment.sort_order.asc(), CuratedPlanAttachment.created_at.asc())
    )
    return list(result.scalars())


async def _count_attachments(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID | None,
    trip_day_index: int | None,
    trip_poi_id: uuid.UUID | None,
) -> int:
    filters: list[Any] = [CuratedPlanAttachment.deleted_at.is_(None)]
    if trip_id is not None:
        filters.append(CuratedPlanAttachment.trip_id == trip_id)
        if trip_day_index is None and trip_poi_id is None:
            filters.append(CuratedPlanAttachment.trip_day_index.is_(None))
    if trip_day_index is not None:
        filters.append(CuratedPlanAttachment.trip_day_index == trip_day_index)
    if trip_poi_id is not None:
        filters.append(CuratedPlanAttachment.trip_poi_id == trip_poi_id)
    return int(
        await db.scalar(select(func.count(CuratedPlanAttachment.attachment_id)).where(*filters))
        or 0
    )


async def create_attachment(
    db: AsyncSession,
    *,
    uploaded_by_user_id: uuid.UUID,
    trip_id: uuid.UUID | None,
    trip_day_index: int | None = None,
    trip_poi_id: uuid.UUID | None = None,
    quota_trip_id: uuid.UUID | None = None,
    payload: dict[str, Any],
) -> CuratedPlanAttachment:
    # 라우트의 사전 검증 뒤 부모가 이동/삭제될 수 있다. 과금 대상 잠금 뒤 다시 검증한다.
    if quota_trip_id is None:
        raise TripAttachmentStorageRefError("첨부 용량을 계산할 여행계획이 필요합니다.")
    locked_trip = await db.scalar(
        select(Trip)
        .where(Trip.trip_id == quota_trip_id, Trip.deleted_at.is_(None))
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if locked_trip is None or (trip_id is not None and trip_id != quota_trip_id):
        raise TripAttachmentStorageRefError("첨부 대상이 변경되었습니다. 다시 불러와 주세요.")
    try:
        await get_trip_for_user_write(db, trip_id=quota_trip_id, user_id=uploaded_by_user_id)
    except (TripNotFoundError, TripPermissionError) as exc:
        raise TripAttachmentStorageRefError(
            "첨부 대상이 변경되었습니다. 다시 불러와 주세요."
        ) from exc
    parent = None
    if trip_poi_id is not None:
        parent = await db.scalar(
            select(TripDayPoi)
            .where(
                TripDayPoi.attachment_id == trip_poi_id,
                TripDayPoi.trip_id == quota_trip_id,
                TripDayPoi.deleted_at.is_(None),
            )
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if parent is None:
            raise TripAttachmentStorageRefError("첨부 대상이 변경되었습니다. 다시 불러와 주세요.")
    elif trip_day_index is not None:
        day = await db.scalar(
            select(TripDay)
            .where(TripDay.trip_id == quota_trip_id, TripDay.day_index == trip_day_index)
            .with_for_update()
        )
        if day is None:
            raise TripAttachmentStorageRefError("첨부 대상이 변경되었습니다. 다시 불러와 주세요.")
    # 대상(trip 또는 POI)당 첨부 개수 상한 — 남용/저장소 비대 방지(T-105).
    limit = settings.pinvi_max_attachments_per_target
    if (
        await _count_attachments(
            db,
            trip_id=trip_id,
            trip_day_index=trip_day_index,
            trip_poi_id=trip_poi_id,
        )
        >= limit
    ):
        raise TripAttachmentLimitError(f"첨부는 대상당 최대 {limit}개까지 등록할 수 있습니다.")
    _validate_attachment_storage_ref(
        uploaded_by_user_id=uploaded_by_user_id,
        trip_id=trip_id,
        trip_day_index=trip_day_index,
        trip_poi_id=trip_poi_id,
        payload=payload,
    )
    uploader = await db.scalar(
        select(User).where(User.user_id == uploaded_by_user_id, User.deleted_at.is_(None))
    )
    if uploader is None:
        raise TripAttachmentStorageRefError("업로드 사용자를 찾을 수 없습니다.")
    try:
        await claim_attachment_upload(
            db,
            user_id=uploaded_by_user_id,
            bucket=str(payload["bucket"]),
            key=str(payload["storage_key"]),
            byte_size=int(payload["byte_size"]),
        )
    except InvalidStorageRefError as exc:
        raise TripAttachmentStorageRefError(str(exc)) from exc
    try:
        await assert_attachment_quota(
            db,
            user=uploader,
            trip_id=quota_trip_id,
            byte_size=int(payload.get("byte_size") or 0),
        )
    except AttachmentQuotaError as exc:
        raise TripAttachmentQuotaError(str(exc)) from exc
    attachment = CuratedPlanAttachment(
        trip_id=trip_id,
        trip_day_index=trip_day_index,
        trip_poi_id=trip_poi_id,
        uploaded_by_user_id=uploaded_by_user_id,
        **payload,
    )
    # 동행이 첨부하기 전에 확인한 방문을 그대로 삭제하지 못하게 한다.
    # 여행·일자 첨부는 방문 버전에 영향을 주지 않는다.
    if parent is not None:
        parent.version += 1
    db.add(attachment)
    await db.commit()
    await db.refresh(attachment)
    return attachment


def _validate_attachment_storage_ref(
    *,
    uploaded_by_user_id: uuid.UUID,
    trip_id: uuid.UUID | None,
    trip_day_index: int | None,
    trip_poi_id: uuid.UUID | None,
    payload: dict[str, Any],
) -> None:
    if trip_id is None and trip_poi_id is None:
        raise TripAttachmentStorageRefError("첨부 대상이 필요합니다.")
    if trip_poi_id is not None:
        purpose = "poi_attachment"
    elif trip_day_index is not None:
        purpose = "trip_day_attachment"
    else:
        purpose = "trip_attachment"
    try:
        validate_attachment_storage_ref(
            bucket=payload.get("bucket"),
            storage_key=payload.get("storage_key"),
            purpose=purpose,
            user_id=uploaded_by_user_id,
        )
    except InvalidStorageRefError as exc:
        raise TripAttachmentStorageRefError(str(exc)) from exc


async def update_attachment(
    db: AsyncSession,
    *,
    attachment_id: uuid.UUID,
    trip_id: uuid.UUID | None = None,
    trip_day_index: int | None = None,
    locked_poi: TripDayPoi | None = None,
    patch: dict[str, Any],
) -> CuratedPlanAttachment:
    """첨부 메타 수정 — sort_order(재정렬) / description."""
    filters: list[Any] = [
        CuratedPlanAttachment.attachment_id == attachment_id,
        CuratedPlanAttachment.deleted_at.is_(None),
    ]
    if trip_id is not None:
        filters.append(CuratedPlanAttachment.trip_id == trip_id)
        if trip_day_index is None and locked_poi is None:
            filters.append(CuratedPlanAttachment.trip_day_index.is_(None))
    if trip_day_index is not None:
        filters.append(CuratedPlanAttachment.trip_day_index == trip_day_index)
    if locked_poi is not None:
        filters.append(CuratedPlanAttachment.trip_poi_id == locked_poi.attachment_id)
    attachment = await db.scalar(select(CuratedPlanAttachment).where(*filters))
    if attachment is None:
        raise TripAttachmentNotFoundError("첨부를 찾을 수 없습니다.")
    for key, value in patch.items():
        setattr(attachment, key, value)
    if locked_poi is not None and db.is_modified(attachment):
        locked_poi.version += 1
    await db.commit()
    await db.refresh(attachment)
    return attachment


async def get_attachment(
    db: AsyncSession,
    *,
    attachment_id: uuid.UUID,
    trip_id: uuid.UUID | None = None,
    trip_day_index: int | None = None,
    trip_poi_id: uuid.UUID | None = None,
) -> CuratedPlanAttachment:
    """단건 첨부 조회(스코프 한정). 없으면 NotFound."""
    filters: list[Any] = [
        CuratedPlanAttachment.attachment_id == attachment_id,
        CuratedPlanAttachment.deleted_at.is_(None),
    ]
    if trip_id is not None:
        filters.append(CuratedPlanAttachment.trip_id == trip_id)
        if trip_day_index is None and trip_poi_id is None:
            filters.append(CuratedPlanAttachment.trip_day_index.is_(None))
    if trip_day_index is not None:
        filters.append(CuratedPlanAttachment.trip_day_index == trip_day_index)
    if trip_poi_id is not None:
        filters.append(CuratedPlanAttachment.trip_poi_id == trip_poi_id)
    attachment = await db.scalar(select(CuratedPlanAttachment).where(*filters))
    if attachment is None:
        raise TripAttachmentNotFoundError("첨부를 찾을 수 없습니다.")
    return attachment


async def delete_attachment(
    db: AsyncSession,
    *,
    attachment_id: uuid.UUID,
    trip_id: uuid.UUID | None = None,
    trip_day_index: int | None = None,
    locked_poi: TripDayPoi | None = None,
) -> None:
    filters = [
        CuratedPlanAttachment.attachment_id == attachment_id,
        CuratedPlanAttachment.deleted_at.is_(None),
    ]
    if trip_id is not None:
        filters.append(CuratedPlanAttachment.trip_id == trip_id)
        if trip_day_index is None and locked_poi is None:
            filters.append(CuratedPlanAttachment.trip_day_index.is_(None))
    if trip_day_index is not None:
        filters.append(CuratedPlanAttachment.trip_day_index == trip_day_index)
    if locked_poi is not None:
        filters.append(CuratedPlanAttachment.trip_poi_id == locked_poi.attachment_id)
    attachment = await db.scalar(select(CuratedPlanAttachment).where(*filters))
    if attachment is None:
        raise TripAttachmentNotFoundError("첨부를 찾을 수 없습니다.")
    attachment.deleted_at = datetime.now(UTC)
    if locked_poi is not None:
        locked_poi.version += 1
    await db.commit()


async def build_distance_matrix(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    day_index: int,
) -> tuple[list[TripDayPoi], list[list[int | None]], list[str]]:
    pois = await _list_day_pois(db, trip_id=trip_id, day_index=day_index)
    coords = [_extract_coord(poi.feature_snapshot) for poi in pois]
    warnings: list[str] = []
    missing = sum(1 for coord in coords if coord is None)
    if missing:
        warnings.append(f"{missing}개 POI는 좌표가 없어 거리 계산에서 제외됩니다.")
    matrix: list[list[int | None]] = []
    for left in coords:
        row: list[int | None] = []
        for right in coords:
            row.append(None if left is None or right is None else _distance_meters(left, right))
        matrix.append(row)
    return pois, matrix, warnings


async def optimize_trip_day(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    day_index: int,
    start_poi_id: uuid.UUID | None,
    persist: bool,
    strategy: str = "two_opt",
    base_poi_ids: list[uuid.UUID] | None = None,
    expected_poi_ids: list[uuid.UUID] | None = None,
) -> tuple[list[TripDayPoi], list[tuple[TripDayPoi, str, str]], int | None, int | None, list[str]]:
    """일자의 순서를 다시 계산한다. `persist`면 저장한다.

    `base_poi_ids`는 미리 볼 때의 순서, `expected_poi_ids`는 그때 본 새 순서다. 저장할 때 지금 값과 다르면
    아무것도 바꾸지 않고 `TripOptimizeConflictError`를 낸다. 옛 클라이언트는 둘 다 보내지 않는다.
    """
    if persist:
        # 장소 추가·이동·정렬과 같은 여행 행 잠금 — 확인과 저장 사이에 순서가 바뀌지 않게 한다.
        trip = await db.scalar(
            select(Trip).where(Trip.trip_id == trip_id, Trip.deleted_at.is_(None)).with_for_update()
        )
        if trip is None:
            raise TripNotFoundError("여행을 찾을 수 없습니다.")
    pois = await _list_day_pois(db, trip_id=trip_id, day_index=day_index)
    current_ids = [poi.attachment_id for poi in pois]
    if persist and base_poi_ids is not None and base_poi_ids != current_ids:
        raise TripOptimizeConflictError("그사이 일정이 바뀌었어요. 다시 계산해 주세요.")
    if not pois:
        raise TripDayNotFoundError("최적화할 POI가 없습니다.")
    # 계산하는 동안 다른 요청이 멈추지 않게 스레드에서 돌린다. 불러온 값만 읽고 DB는 쓰지 않는다.
    ordered, total_distance, previous_distance, warnings = await asyncio.to_thread(
        _optimize_day_order, pois, start_poi_id=start_poi_id, strategy=strategy
    )
    ordered_ids = [poi.attachment_id for poi in ordered]
    if persist and expected_poi_ids is not None and expected_poi_ids != ordered_ids:
        raise TripOptimizeConflictError("그사이 장소가 바뀌었어요. 다시 계산해 주세요.")
    moves: list[tuple[TripDayPoi, str, str]] = []
    if ordered_ids == current_ids:
        return ordered, moves, total_distance, previous_distance, warnings
    next_sort: str | None = None
    for poi in ordered:
        old_sort = poi.sort_order
        new_sort = lexorank.between(next_sort, None)
        next_sort = new_sort
        if old_sort != new_sort:
            moves.append((poi, old_sort, new_sort))
    if persist and moves:
        # 같은 일자의 정렬 키는 유일하다. 임시 키로 먼저 비켜 두어야 자리를 바꾸는 중에 부딪히지 않는다.
        nonce = uuid.uuid4().hex
        for index, (poi, _, _) in enumerate(moves):
            poi.sort_order = f"optimize_{nonce}_{index}"
        await db.flush()
        for poi, _, new_sort in moves:
            poi.sort_order = new_sort
            poi.version += 1
        await db.commit()
        for poi, _, _ in moves:
            await db.refresh(poi)
    return ordered, moves, total_distance, previous_distance, warnings


async def invite_companion(
    db: AsyncSession,
    *,
    trip: Trip,
    invited_by_user_id: uuid.UUID,
    email: str,
    display_name: str | None,
    role: str,
) -> TripCompanion:
    normalized_email = email.strip().lower()
    matched_user = await db.scalar(
        select(User)
        .where(func.lower(User.email) == normalized_email, User.deleted_at.is_(None))
        .with_for_update(read=True)
        .execution_options(populate_existing=True)
    )
    if matched_user is not None and matched_user.user_id == trip.owner_user_id:
        raise TripCompanionConflictError("여행 소유자는 동반자로 초대할 수 없습니다.")

    # 인증 전 계정은 미가입자처럼 대기로 두고, 인증 후 본인 수락으로만 연결한다.
    if matched_user is not None and matched_user.email_verified_at is None:
        matched_user = None
    duplicate_filters = [func.lower(TripCompanion.invited_email) == normalized_email]
    if matched_user is not None:
        duplicate_filters.append(TripCompanion.user_id == matched_user.user_id)
    existing = await db.scalar(
        select(TripCompanion.companion_id).where(
            TripCompanion.trip_id == trip.trip_id,
            or_(*duplicate_filters),
        )
    )
    if existing is not None:
        raise TripCompanionConflictError("이미 초대된 동반자입니다.")

    companion = TripCompanion(
        trip_id=trip.trip_id,
        invited_email=normalized_email,
        user_id=None if matched_user is None else matched_user.user_id,
        invited_nickname=display_name,
        role=role,
        invited_at=datetime.now(UTC),
        joined_at=datetime.now(UTC) if matched_user is not None else None,
    )
    db.add(companion)
    await db.flush()
    await enqueue_trip_invite_email(
        db,
        to_email=normalized_email,
        trip_id=trip.trip_id,
        trip_title=trip.title,
        companion_id=companion.companion_id,
        invited_by_user_id=invited_by_user_id,
        target_user_id=None if matched_user is None else matched_user.user_id,
    )
    return companion


async def _get_companion(
    db: AsyncSession, *, trip_id: uuid.UUID, companion_id: uuid.UUID, lock: bool = True
) -> TripCompanion:
    stmt = select(TripCompanion).where(
        TripCompanion.trip_id == trip_id, TripCompanion.companion_id == companion_id
    )
    companion = await db.scalar(stmt.with_for_update() if lock else stmt)
    if companion is None:
        raise TripNotFoundError("동반자를 찾을 수 없습니다.")
    return companion


async def reissue_email_invite(
    db: AsyncSession, *, trip_id: uuid.UUID, companion_id: uuid.UUID, actor_id: uuid.UUID
) -> uuid.UUID:
    """대기 초대 주소를 교체하고 새 메일을 같은 트랜잭션에서 예약한다."""
    trip = await get_trip_owned_by_user(db, trip_id=trip_id, user_id=actor_id, lock=True)
    companion = await _get_companion(db, trip_id=trip_id, companion_id=companion_id)
    if (
        companion.user_id is not None
        or companion.joined_at is not None
        or not companion.invited_email
    ):
        raise TripCompanionConflictError("수락 대기 중인 이메일 초대만 재발급할 수 있습니다.")

    # 아직 발송되지 않은 이전 주소는 발송 대기열에서도 제외한다.
    await db.execute(
        update(EmailQueue)
        .where(
            EmailQueue.template == "trip_invite",
            EmailQueue.status == "pending",
            EmailQueue.payload["companion_id"].astext == str(companion_id),
        )
        .values(status="suppressed", last_error="초대 재발급")
    )
    # 등록 계정을 다시 검색하면 인증 직후 사용자가 수락 없이 가입될 수 있다.
    companion.companion_id = uuid.uuid4()
    companion.invited_at = datetime.now(UTC)
    await enqueue_trip_invite_email(
        db,
        to_email=companion.invited_email,
        trip_id=trip_id,
        trip_title=trip.title,
        companion_id=companion.companion_id,
        invited_by_user_id=actor_id,
        target_user_id=None,
    )
    await db.commit()
    return companion.companion_id


async def _email_invite_for_user(
    db: AsyncSession, *, trip_id: uuid.UUID, companion_id: uuid.UUID, user_id: uuid.UUID, lock: bool
) -> tuple[Trip, TripCompanion]:
    """미리보기와 수락 모두 요청 시점에 인증된 계정과 초대 이메일을 대조한다."""
    trip = await _active_trip(db, trip_id, lock=lock)
    companion = await _get_companion(db, trip_id=trip_id, companion_id=companion_id, lock=lock)
    stmt = select(User.email).where(
        User.user_id == user_id,
        User.deleted_at.is_(None),
        User.is_active.is_(True),
        User.email_verified_at.is_not(None),
    )
    email = await db.scalar(stmt.with_for_update(read=True) if lock else stmt)
    if (
        trip.owner_user_id == user_id
        or email is None
        or not companion.invited_email
        or companion.invited_email.strip().lower() != email.strip().lower()
        or companion.user_id not in (None, user_id)
    ):
        raise TripPermissionError("초대받은 이메일을 인증한 계정으로 로그인해 주세요.")
    if companion.joined_at is not None and companion.user_id != user_id:
        raise TripNotFoundError("사용할 수 없는 초대입니다.")
    return trip, companion


async def preview_email_invite(
    db: AsyncSession, *, trip_id: uuid.UUID, companion_id: uuid.UUID, user_id: uuid.UUID
) -> EmailInvitePreview:
    trip, companion = await _email_invite_for_user(
        db, trip_id=trip_id, companion_id=companion_id, user_id=user_id, lock=False
    )
    # 이메일 대기 중 다른 경로로 먼저 가입했다면 실제 보유한 역할을 보여 준다.
    role = await _companion_role(db, trip_id, user_id)
    return EmailInvitePreview(
        trip_id=trip_id,
        title=trip.title,
        start_date=trip.start_date,
        end_date=trip.end_date,
        role=role or companion.role,
        status="joined" if role is not None else "available",
    )


async def accept_email_invite(
    db: AsyncSession, *, trip_id: uuid.UUID, companion_id: uuid.UUID, user_id: uuid.UUID
) -> bool:
    """대기 초대를 연결한다. 이미 가입했다면 기존 역할과 가입 경로를 유지한다."""
    _, companion = await _email_invite_for_user(
        db, trip_id=trip_id, companion_id=companion_id, user_id=user_id, lock=True
    )
    if companion.joined_at is not None:
        return False
    existing = await db.scalar(
        select(TripCompanion.companion_id).where(
            TripCompanion.trip_id == trip_id,
            TripCompanion.user_id == user_id,
            TripCompanion.companion_id != companion_id,
        )
    )
    if existing is not None:
        # 대기 중 링크로 먼저 참여했다면 중복 초대만 없앤다.
        await db.delete(companion)
    else:
        companion.user_id = user_id
        companion.joined_at = datetime.now(UTC)
    await db.commit()
    return True


async def update_companion_role(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    companion_id: uuid.UUID,
    actor_id: uuid.UUID,
    role: Literal["viewer", "editor"],
) -> None:
    await get_trip_owned_by_user(db, trip_id=trip_id, user_id=actor_id, lock=True)
    companion = await _get_companion(db, trip_id=trip_id, companion_id=companion_id)
    companion.role = role
    await db.commit()


async def remove_companion(
    db: AsyncSession, *, trip_id: uuid.UUID, actor_id: uuid.UUID, companion_id: uuid.UUID | None
) -> tuple[uuid.UUID, uuid.UUID | None]:
    if companion_id is None:
        trip = await _active_trip(db, trip_id, lock=True)
        if trip.owner_user_id == actor_id:
            raise TripPermissionError("여행 소유자는 나갈 수 없습니다.")
        companion = await db.scalar(
            select(TripCompanion)
            .where(
                TripCompanion.trip_id == trip_id,
                TripCompanion.user_id == actor_id,
                TripCompanion.joined_at.is_not(None),
            )
            .with_for_update()
        )
        if companion is None:
            raise TripPermissionError("참여 중인 여행이 아닙니다.")
    else:
        await get_trip_owned_by_user(db, trip_id=trip_id, user_id=actor_id, lock=True)
        companion = await _get_companion(db, trip_id=trip_id, companion_id=companion_id)
    removed = companion.companion_id, companion.user_id
    await db.delete(companion)
    await db.commit()
    return removed


async def issue_share_link(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    created_by_user_id: uuid.UUID,
    visibility: str,
    expires_at: datetime | None,
) -> tuple[TripShareLink, str]:
    raw_token = generate_opaque_token(32)
    share = TripShareLink(
        trip_id=trip_id,
        token_hash=sha256_hex(raw_token),
        created_by_user_id=created_by_user_id,
        visibility=visibility,
        expires_at=expires_at,
    )
    db.add(share)
    await db.commit()
    await db.refresh(share)
    return share, raw_token


async def revoke_share_link(db: AsyncSession, *, share_id: uuid.UUID, trip_id: uuid.UUID) -> None:
    share = await db.scalar(
        select(TripShareLink).where(
            TripShareLink.share_id == share_id, TripShareLink.trip_id == trip_id
        )
    )
    if share is None:
        raise TripNotFoundError("공유 토큰을 찾을 수 없습니다.")
    if share.revoked_at is None:
        share.revoked_at = datetime.now(UTC)
        await db.commit()


async def list_comments(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    limit: int = 50,
) -> list[TripComment]:
    result = await db.execute(
        select(TripComment)
        .where(TripComment.trip_id == trip_id, TripComment.deleted_at.is_(None))
        .order_by(TripComment.created_at.asc(), TripComment.comment_id.asc())
        .limit(limit)
    )
    return list(result.scalars())


async def create_comment(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    author_user_id: uuid.UUID,
    body: str,
    target_type: str,
    target_id: uuid.UUID | None,
    day_index: int | None,
) -> TripComment:
    comment = TripComment(
        trip_id=trip_id,
        author_user_id=author_user_id,
        body=body.strip(),
        target_type=target_type,
        target_id=target_id,
        day_index=day_index,
    )
    db.add(comment)
    await db.commit()
    await db.refresh(comment)
    return comment


async def delete_comment(
    db: AsyncSession,
    *,
    trip: Trip,
    comment_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> TripComment:
    comment = await db.scalar(
        select(TripComment).where(
            TripComment.trip_id == trip.trip_id,
            TripComment.comment_id == comment_id,
            TripComment.deleted_at.is_(None),
        )
    )
    if comment is None:
        raise TripCommentNotFoundError("댓글을 찾을 수 없습니다.")
    if comment.author_user_id != actor_user_id and trip.owner_user_id != actor_user_id:
        raise TripPermissionError("댓글 작성자 또는 여행 소유자만 삭제할 수 있습니다.")
    comment.deleted_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(comment)
    return comment


async def _bump_trip_version(db: AsyncSession, *, trip_id: uuid.UUID) -> None:
    trip = await db.scalar(select(Trip).where(Trip.trip_id == trip_id))
    if trip is not None:
        trip.version += 1


async def _select_copy_days(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    scope: TripCopyScope,
    day_index: int | None,
    start_day_index: int | None,
    end_day_index: int | None,
) -> list[TripDay]:
    stmt = select(TripDay).where(TripDay.trip_id == trip_id)
    if scope == "day":
        if day_index is None:
            raise TripCopyError("day_index가 필요합니다.")
        stmt = stmt.where(TripDay.day_index == day_index)
    elif scope == "range":
        if start_day_index is None or end_day_index is None:
            raise TripCopyError("start_day_index/end_day_index가 필요합니다.")
        stmt = stmt.where(
            TripDay.day_index >= start_day_index,
            TripDay.day_index <= end_day_index,
        )
    result = await db.execute(stmt.order_by(TripDay.day_index.asc()))
    days = list(result.scalars())
    if scope != "all" and not days:
        raise TripDayNotFoundError("복사할 day를 찾을 수 없습니다.")
    return days


async def _list_copy_pois(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    day_indexes: list[int] | None,
) -> list[TripDayPoi]:
    if day_indexes == []:
        return []
    filters: list[Any] = [
        TripDayPoi.trip_id == trip_id,
        TripDayPoi.deleted_at.is_(None),
    ]
    if day_indexes is not None:
        filters.append(TripDayPoi.day_index.in_(day_indexes))
    result = await db.execute(
        select(TripDayPoi)
        .where(*filters)
        .order_by(TripDayPoi.day_index.asc(), TripDayPoi.sort_order.asc())
    )
    return list(result.scalars())


async def _copy_trip_attachments(
    db: AsyncSession,
    *,
    source_trip_id: uuid.UUID,
    target_trip_id: uuid.UUID,
    source_day_indexes: list[int] | None,
    poi_id_map: dict[uuid.UUID, uuid.UUID],
    actor_user_id: uuid.UUID,
    include_trip_level: bool,
) -> int:
    copied = 0
    target_filters: list[Any] = []
    if include_trip_level:
        target_filters.append(
            CuratedPlanAttachment.trip_id == source_trip_id,
        )
    elif source_day_indexes:
        target_filters.append(
            (CuratedPlanAttachment.trip_id == source_trip_id)
            & (CuratedPlanAttachment.trip_day_index.in_(source_day_indexes))
        )
    if poi_id_map:
        target_filters.append(CuratedPlanAttachment.trip_poi_id.in_(list(poi_id_map.keys())))
    if not target_filters:
        return 0
    filters: list[Any] = [CuratedPlanAttachment.deleted_at.is_(None), or_(*target_filters)]
    result = await db.execute(select(CuratedPlanAttachment).where(*filters))
    attachments = list(result.scalars())
    if attachments:
        actor = await db.get(User, actor_user_id)
        if actor is None:
            raise TripNotFoundError("사용자를 찾을 수 없습니다.")
        try:
            await assert_attachment_capacity(
                db,
                user=actor,
                trip_id=target_trip_id,
                additional_bytes=sum(row.byte_size for row in attachments),
            )
        except AttachmentQuotaError as exc:
            raise TripAttachmentQuotaError(str(exc)) from exc
    try:
        await assert_copy_sources_writable(db, attachments)
    except InvalidStorageRefError as exc:
        raise TripAttachmentStorageRefError(str(exc)) from exc
    for attachment in attachments:
        source_poi_id = attachment.trip_poi_id
        trip_poi_id = (
            poi_id_map[source_poi_id]
            if source_poi_id is not None and source_poi_id in poi_id_map
            else None
        )
        trip_id = None
        trip_day_index = None
        if trip_poi_id is None and attachment.trip_id == source_trip_id:
            trip_id = target_trip_id
            trip_day_index = attachment.trip_day_index
        if trip_id is None and trip_poi_id is None:
            continue
        db.add(
            CuratedPlanAttachment(
                trip_id=trip_id,
                trip_day_index=trip_day_index,
                trip_poi_id=trip_poi_id,
                source_attachment_id=attachment.attachment_id,
                bucket=attachment.bucket,
                storage_key=attachment.storage_key,
                original_filename=attachment.original_filename,
                content_type=attachment.content_type,
                byte_size=attachment.byte_size,
                public_url=attachment.public_url,
                checksum_sha256=attachment.checksum_sha256,
                role=attachment.role,
                description=attachment.description,
                sort_order=attachment.sort_order,
                uploaded_by_user_id=actor_user_id,
            )
        )
        copied += 1
    return copied


async def _max_sort_order(db: AsyncSession, trip_id: uuid.UUID, day_index: int) -> str | None:
    result = await db.execute(
        select(TripDayPoi.sort_order)
        .where(
            TripDayPoi.trip_id == trip_id,
            TripDayPoi.day_index == day_index,
            TripDayPoi.deleted_at.is_(None),
        )
        .order_by(TripDayPoi.sort_order.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


def _shift_date(value: date | None, days: int) -> date | None:
    return None if value is None else value + timedelta(days=days)


def _shift_datetime(value: datetime | None, days: int) -> datetime | None:
    return None if value is None else value + timedelta(days=days)


async def _list_day_pois(
    db: AsyncSession,
    *,
    trip_id: uuid.UUID,
    day_index: int,
) -> list[TripDayPoi]:
    result = await db.execute(
        select(TripDayPoi)
        .where(
            TripDayPoi.trip_id == trip_id,
            TripDayPoi.day_index == day_index,
            TripDayPoi.deleted_at.is_(None),
        )
        .order_by(TripDayPoi.sort_order.asc(), TripDayPoi.attachment_id.asc())
    )
    return list(result.scalars())


Coord = tuple[float, float]


def _extract_coord(snapshot: dict[str, Any]) -> Coord | None:
    containers: list[Any] = [snapshot, snapshot.get("coord"), snapshot.get("location")]
    for item in containers:
        if not isinstance(item, dict):
            continue
        lon = item.get("longitude", item.get("lon"))
        lat = item.get("latitude", item.get("lat"))
        if isinstance(lon, int | float) and isinstance(lat, int | float):
            return float(lon), float(lat)
    return None


def _distance_meters(left: Coord, right: Coord) -> int:
    lon1, lat1 = left
    lon2, lat2 = right
    radius_m = 6_371_000
    dlon = radians(lon2 - lon1)
    dlat = radians(lat2 - lat1)
    a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2) ** 2
    return round(2 * radius_m * asin(sqrt(a)))


_TWO_OPT_MAX_POIS = 60
# 한 번에 비교할 뒤집기 수의 상한. 시계 대신 횟수로 막아야 미리 본 순서를 저장할 때 같은 답이 나온다.
_TWO_OPT_MAX_CHECKS = 100_000


def _path_distance_m(
    order: list[TripDayPoi],
    coord_by_id: dict[uuid.UUID, Coord | None],
) -> int:
    total = 0
    for left, right in pairwise(order):
        left_coord = coord_by_id[left.attachment_id]
        right_coord = coord_by_id[right.attachment_id]
        if left_coord is None or right_coord is None:
            continue
        total += _distance_meters(left_coord, right_coord)
    return total


def _nearest_neighbor_seed(
    with_coords: list[TripDayPoi],
    coord_by_id: dict[uuid.UUID, Coord | None],
    *,
    start_poi_id: uuid.UUID | None,
) -> list[TripDayPoi]:
    remaining = with_coords[:]
    if start_poi_id is not None:
        start = next((poi for poi in remaining if poi.attachment_id == start_poi_id), None)
        if start is None:
            raise TripOptimizeError("start_poi_id가 해당 day에 없습니다.")
    else:
        start = remaining[0]

    ordered = [start]
    remaining.remove(start)
    while remaining:
        current_coord = coord_by_id[ordered[-1].attachment_id]
        assert current_coord is not None

        def distance_from_current(poi: TripDayPoi, base_coord: Coord = current_coord) -> int:
            candidate_coord = coord_by_id[poi.attachment_id]
            assert candidate_coord is not None
            return _distance_meters(base_coord, candidate_coord)

        nearest = min(remaining, key=distance_from_current)
        ordered.append(nearest)
        remaining.remove(nearest)
    return ordered


def _two_opt_improve(
    order: list[TripDayPoi],
    coord_by_id: dict[uuid.UUID, Coord | None],
    *,
    fix_start: bool,
    max_checks: int = _TWO_OPT_MAX_CHECKS,
) -> list[TripDayPoi]:
    """Open-path 2-opt local search — 교차 구간을 뒤집어 총 이동거리를 줄인다.

    `fix_start`이면 index 0(시작 POI)을 고정한다. 뒤집으면 양 끝의 두 구간만 달라지므로 거리 표로 그 차이만
    본다. 짧아질 때만 뒤집으니 `max_checks`에 닿아 멈춰도 그때까지의 가장 짧은 순서다.
    """
    n = len(order)
    if n < 4:
        return order
    coords = [coord_by_id[poi.attachment_id] for poi in order]
    table = [
        [0 if a is None or b is None else _distance_meters(a, b) for b in coords] for a in coords
    ]
    path = list(range(n))
    checks = 0
    improved = True
    while improved:
        improved = False
        for i in range(1 if fix_start else 0, n - 1):
            for j in range(i + 1, n):
                if checks >= max_checks:
                    return [order[index] for index in path]
                checks += 1
                delta = 0
                if i > 0:
                    delta += table[path[i - 1]][path[j]] - table[path[i - 1]][path[i]]
                if j + 1 < n:
                    delta += table[path[i]][path[j + 1]] - table[path[j]][path[j + 1]]
                if delta < 0:
                    path[i : j + 1] = path[i : j + 1][::-1]
                    improved = True
    return [order[index] for index in path]


def _optimize_day_order(
    pois: list[TripDayPoi],
    *,
    start_poi_id: uuid.UUID | None,
    strategy: str,
) -> tuple[list[TripDayPoi], int | None, int | None, list[str]]:
    """좌표 보유 POI를 더 짧은 동선으로 정렬한다. 더 짧지 않으면 지금 순서를 그대로 돌려준다.

    근접 순서와 지금 순서(시작 POI를 맨 앞으로) 양쪽에서 2-opt를 시작해 짧은 쪽을 고른다. 근접 순서에서만
    시작하면 2-opt가 지역 최적에 멈춰 지금보다 긴 순서가 나올 수 있다.

    좌표가 없는 POI는 기존 순서로 뒤에 둔다. 단, 시작 POI는 좌표가 없어도 맨 앞을 지킨다. 반환: (정렬 순서,
    새 거리, 기존 순서 거리, warnings). 거리는 haversine 직선거리(m).
    """
    pinned: list[TripDayPoi] = []
    if start_poi_id is not None:
        start = next((poi for poi in pois if poi.attachment_id == start_poi_id), None)
        if start is None:
            raise TripOptimizeError("start_poi_id가 해당 day에 없습니다.")
        if _extract_coord(start.feature_snapshot) is None:
            pinned = [start]
            start_poi_id = None
    coord_by_id: dict[uuid.UUID, Coord | None] = {
        poi.attachment_id: _extract_coord(poi.feature_snapshot) for poi in pois
    }
    with_coords = [poi for poi in pois if coord_by_id[poi.attachment_id] is not None]
    without_coords = [
        poi for poi in pois if coord_by_id[poi.attachment_id] is None and poi not in pinned
    ]
    warnings: list[str] = []
    if without_coords:
        warnings.append(f"{len(without_coords)}개 POI는 좌표가 없어 기존 순서로 뒤에 둡니다.")
    if not with_coords:
        return pois, None, None, warnings

    previous_distance = _path_distance_m(with_coords, coord_by_id)
    seed = _nearest_neighbor_seed(with_coords, coord_by_id, start_poi_id=start_poi_id)
    # 지금 순서를 먼저 둔다 — 거리가 같으면 `min`이 앞의 것을 골라 순서를 바꾸지 않는다.
    candidates = [
        [poi for poi in with_coords if poi.attachment_id == start_poi_id]
        + [poi for poi in with_coords if poi.attachment_id != start_poi_id],
        seed,
    ]
    if strategy == "two_opt" and len(seed) <= _TWO_OPT_MAX_POIS:
        fix_start = start_poi_id is not None
        candidates = [
            _two_opt_improve(order, coord_by_id, fix_start=fix_start) for order in candidates
        ]
    elif strategy == "two_opt":
        warnings.append("POI가 많아 2-opt 미세조정은 생략하고 근접 휴리스틱만 적용합니다.")
    optimized = min(candidates, key=lambda order: _path_distance_m(order, coord_by_id))
    total = _path_distance_m(optimized, coord_by_id)
    if optimized == with_coords and (not pinned or pois[0] is pinned[0]):
        return pois, total, previous_distance, warnings
    return pinned + optimized + without_coords, total, previous_distance, warnings


async def _is_companion(db: AsyncSession, trip_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    row = await db.scalar(
        select(TripCompanion.companion_id).where(
            TripCompanion.trip_id == trip_id,
            TripCompanion.user_id == user_id,
        )
    )
    return row is not None


async def _companion_role(db: AsyncSession, trip_id: uuid.UUID, user_id: uuid.UUID) -> str | None:
    role: str | None = await db.scalar(
        select(TripCompanion.role).where(
            TripCompanion.trip_id == trip_id,
            TripCompanion.user_id == user_id,
            TripCompanion.joined_at.is_not(None),
        )
    )
    return role
