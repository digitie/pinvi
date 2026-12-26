"""Notice plan schema — `docs/api/notice-plans.md`."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field, StrictBool, StrictInt, model_validator

from app.schemas.trip import MAX_TRIP_DAYS, MAX_TRIP_DAYS_MESSAGE


class NoticePlanBase(BaseModel):
    slug: str = Field(min_length=1, max_length=160, pattern=r"^[a-z0-9][a-z0-9-]*$")
    title: str = Field(min_length=1, max_length=300)
    category: str = Field(default="recommended", min_length=1, max_length=128)
    summary: str | None = None
    source_name: str | None = Field(default=None, max_length=200)
    destination: str | None = Field(default=None, max_length=120)
    starts_on: date | None = None
    ends_on: date | None = None
    is_published: bool = False

    @model_validator(mode="after")
    def _check_period(self) -> NoticePlanBase:
        if self.starts_on is None and self.ends_on is None:
            return self
        if self.starts_on is None or self.ends_on is None:
            raise ValueError("starts_on / ends_on 동시에 채우거나 비워야 합니다.")
        if self.ends_on < self.starts_on:
            raise ValueError("ends_on은 starts_on 이후여야 합니다.")
        return self


class NoticePlanCreate(NoticePlanBase):
    pass


class NoticePlanUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    category: str | None = Field(default=None, min_length=1, max_length=128)
    summary: str | None = None
    source_name: str | None = None
    destination: str | None = None
    starts_on: date | None = None
    ends_on: date | None = None
    is_published: bool | None = None


class NoticePoiBase(BaseModel):
    day_index: int = Field(default=1, ge=1)
    sort_order: str = Field(min_length=1, max_length=80)
    feature_id: str | None = Field(default=None, min_length=1, max_length=200)
    feature_snapshot: dict[str, Any] = Field(default_factory=dict)
    memo: str | None = None
    budget_amount: Decimal | None = Field(default=None, ge=0)
    currency: str = Field(default="KRW", min_length=3, max_length=3, pattern=r"^[A-Z]{3}$")
    user_url: str | None = Field(default=None, max_length=2000)
    custom_marker_color: str | None = Field(default=None, pattern=r"^P-\d{2}$")
    custom_marker_icon: str | None = Field(default=None, max_length=64)


class NoticePoiCreate(NoticePoiBase):
    pass


class NoticePoiUpdate(BaseModel):
    day_index: int | None = Field(default=None, ge=1)
    sort_order: str | None = Field(default=None, min_length=1, max_length=80)
    feature_id: str | None = Field(default=None, min_length=1, max_length=200)
    feature_snapshot: dict[str, Any] | None = None
    memo: str | None = None
    budget_amount: Decimal | None = Field(default=None, ge=0)
    currency: str | None = Field(default=None, min_length=3, max_length=3, pattern=r"^[A-Z]{3}$")
    user_url: str | None = Field(default=None, max_length=2000)
    custom_marker_color: str | None = Field(default=None, pattern=r"^P-\d{2}$")
    custom_marker_icon: str | None = Field(default=None, max_length=64)


class NoticePoiReorderItem(BaseModel):
    notice_poi_id: uuid.UUID
    day_index: int = Field(ge=1)
    sort_order: str = Field(min_length=1, max_length=80)


class NoticePoiReorderRequest(BaseModel):
    items: list[NoticePoiReorderItem] = Field(min_length=1)


class NoticePoiResponse(NoticePoiBase):
    notice_poi_id: uuid.UUID
    notice_plan_id: uuid.UUID
    source_curation_item_id: uuid.UUID | None = None
    version: int
    created_at: datetime
    updated_at: datetime


class NoticePlanResponse(NoticePlanBase):
    notice_plan_id: uuid.UUID
    source_system: Literal["kor-travel-map"] | None = None
    version: int
    created_at: datetime
    updated_at: datetime
    pois: list[NoticePoiResponse] = Field(default_factory=list)


class NoticePlanCopyRequest(BaseModel):
    target_trip_id: uuid.UUID | None = None
    trip_title: str | None = Field(default=None, max_length=200)
    trip_start_date: date | None = None
    trip_end_date: date | None = None
    poi_ids: list[uuid.UUID] = Field(default_factory=list)

    @model_validator(mode="after")
    def _check_trip_date_range(self) -> NoticePlanCopyRequest:
        if self.trip_start_date is None or self.trip_end_date is None:
            return self
        if self.trip_end_date < self.trip_start_date:
            raise ValueError("trip_end_date는 trip_start_date 이후여야 합니다.")
        if (self.trip_end_date - self.trip_start_date).days + 1 > MAX_TRIP_DAYS:
            raise ValueError(MAX_TRIP_DAYS_MESSAGE)
        return self


class NoticePlanCopyResponse(BaseModel):
    trip_id: uuid.UUID
    created_trip: bool
    copied_poi_ids: list[uuid.UUID]
    copied_attachment_count: int


class KorTravelMapCurationCollectionImportRequest(BaseModel):
    collection_id: uuid.UUID
    mode: Literal["create", "refresh"] = "create"
    is_published: bool | None = None


class KorTravelMapCurationCollectionImportResponse(BaseModel):
    notice_plan_id: uuid.UUID
    created_plan: StrictBool
    not_modified: StrictBool
    source_system: Literal["kor-travel-map"]
    source_curation_collection_id: uuid.UUID
    source_curation_collection_revision: str = Field(pattern=r"^[1-9][0-9]*$")
    source_curation_collection_etag: str = Field(pattern=r'^"sha256:[0-9a-f]{64}"$')
    source_curation_item_set_hash_version: Literal["ktm-db-item-set-v1"]
    source_curation_item_set_hash: str = Field(pattern=r"^[0-9a-f]{64}$")
    source_curation_item_count: StrictInt = Field(ge=0, le=2_000)
    source_forest_item_count: StrictInt = Field(
        default=0, ge=0, le=2_000, description="Map 명단에 없어 forest 명단에서 더한 항목 수"
    )
    copied_poi_count: StrictInt = Field(ge=0, le=2_000)
    removed_poi_count: StrictInt = Field(ge=0, le=2_000)


class KorTravelMapCurationCutoverMappingReceiptResponse(BaseModel):
    receipt_id: uuid.UUID
    map_release_revision: str = Field(pattern=r"^[0-9a-f]{40}$")
    mapping_root_version: Literal["ktm-curation-cutover-mapping-v1"]
    mapping_root: str = Field(pattern=r"^[0-9a-f]{64}$")
    mapping_count: StrictInt = Field(ge=0)
    completed_at: datetime
    replayed: StrictBool


class KorTravelMapCurationCutoverLegacyPreflightIssueResponse(BaseModel):
    code: str = Field(min_length=1, max_length=128)
    detail: str = Field(min_length=1, max_length=500)
    notice_plan_id: uuid.UUID | None = None
    notice_poi_id: uuid.UUID | None = None


class KorTravelMapCurationCutoverLegacyPreflightResponse(BaseModel):
    map_release_revision: str = Field(pattern=r"^[0-9a-f]{40}$")
    mapping_receipt_id: uuid.UUID | None = None
    mapping_root: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    mapping_count: StrictInt = Field(ge=0)
    legacy_plan_count: StrictInt = Field(ge=0)
    legacy_source_poi_count: StrictInt = Field(ge=0)
    manual_poi_count: StrictInt = Field(ge=0)
    backfillable_plan_count: StrictInt = Field(ge=0)
    ready: StrictBool
    issues: list[KorTravelMapCurationCutoverLegacyPreflightIssueResponse]


class KorTravelMapCurationCutoverBackfillRequest(BaseModel):
    notice_plan_id: uuid.UUID


class KorTravelMapCurationCutoverBackfillResponse(BaseModel):
    backfill_receipt_id: uuid.UUID
    mapping_receipt_id: uuid.UUID
    legacy_curated_feature_id: uuid.UUID
    import_result: KorTravelMapCurationCollectionImportResponse
    replayed: StrictBool


# --- 추천 여행 주변 정보(축제·큐레이션) — `docs/api/notice-plans.md` §highlights ---


class NoticePlanHighlightTheme(BaseModel):
    """큐레이션 장소가 속한 공개 묶음 1건(한국관광 100선 2025-2026 같은)."""

    theme_name: str
    collection_title: str
    edition_key: str
    summary: str | None = None
    source_url: str | None = None


class NoticePlanCuratedPick(BaseModel):
    feature_id: str
    name: str
    kind: str
    category: str
    lon: float | None = None
    lat: float | None = None
    address: str | None = None
    distance_m: float | None = None
    themes: list[NoticePlanHighlightTheme] = Field(default_factory=list)


class NoticePlanEventPick(BaseModel):
    feature_id: str
    name: str
    start_date: date | None = None
    end_date: date | None = None
    status: Literal["scheduled", "ongoing", "ended", "unknown"]
    venue_name: str | None = None
    address: str | None = None
    summary: str | None = None
    homepage_url: str | None = None
    lon: float | None = None
    lat: float | None = None
    marker_color: str | None = None
    marker_icon: str | None = None
    distance_m: float | None = None


class NoticePlanHighlightsResponse(BaseModel):
    notice_plan_id: uuid.UUID
    # 축제를 고른 기간 — plan 기간이 아직 끝나지 않았으면 plan 기간, 아니면 오늘부터 30일.
    window_start: date
    window_end: date
    window_basis: Literal["plan", "upcoming"]
    # 축제를 고른 지역 범위 — POI 주소의 시도 코드(최대 2개)에서 파생, 없거나 많으면 전국.
    region_scope: Literal["sido", "nationwide"]
    curated: list[NoticePlanCuratedPick]
    events: list[NoticePlanEventPick]
    # Map 장애 등으로 못 채운 구역. 빈 목록과 "불러오지 못함"을 구분한다.
    unavailable: list[Literal["curated", "events"]]
