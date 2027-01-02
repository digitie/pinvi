"""Trip Pydantic schema — `docs/api/trips.md`."""

from __future__ import annotations

import uuid
from datetime import date as Date
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.schemas.feature import (
    FeatureWeatherMissing,
    FeatureWeatherNoData,
    FeatureWeatherRetired,
    FeatureWeatherSuppressed,
    FeatureWeatherUnavailable,
    WeatherMetric,
)
from app.schemas.place_info import AlertCheck, SafetySign
from app.schemas.poi import PoiRiseSetResponse
from app.schemas.storage import AttachmentResponse

# 여행 기간 상한(일). 일자 추가가 종료일을 넘으면 이 상한까지 종료일을 자동으로 늘린다.
MAX_TRIP_DAYS = 7
MAX_TRIP_DAYS_MESSAGE = f"여행은 최대 {MAX_TRIP_DAYS}일까지 만들 수 있습니다."

RegionSource = Literal["manual", "poi_snapshot", "geocoded"]

#: 팔레트 키(P-01~P-16) 형식 검증 문자열. None 허용은 각 필드에서 `| None`으로.
MarkerColorStr = Annotated[str, StringConstraints(pattern=r"^P-(0[1-9]|1[0-6])$")]


class TripBase(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    region_hint: str | None = Field(default=None, max_length=120)
    primary_region_code: str | None = Field(
        default=None,
        min_length=2,
        max_length=10,
        pattern=r"^[0-9]{2,10}$",
    )
    start_date: Date | None = None
    end_date: Date | None = None
    visibility: Literal["private", "unlisted", "public"] = "private"


class TripCompanionInvite(BaseModel):
    email: EmailStr
    display_name: str | None = Field(default=None, max_length=80)
    role: Literal["co_owner", "editor", "viewer"] = "editor"


class EmailInvitePreview(BaseModel):
    trip_id: uuid.UUID
    title: str
    start_date: Date | None
    end_date: Date | None
    role: Literal["viewer", "editor", "co_owner"]
    status: Literal["available", "joined"]


class TripCompanionRoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["viewer", "editor"]


class TripCompanionResponse(BaseModel):
    companion_id: uuid.UUID
    trip_id: uuid.UUID
    user_id: uuid.UUID | None
    invited_email: EmailStr | None
    invited_nickname: str | None
    role: Literal["co_owner", "editor", "viewer"]
    invited_at: datetime
    joined_at: datetime | None
    created_at: datetime
    updated_at: datetime


class TripCommentCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)
    target_type: Literal["trip", "day", "poi"] = "trip"
    target_id: uuid.UUID | None = None
    day_index: int | None = Field(default=None, ge=1)

    @field_validator("body")
    @classmethod
    def _strip_body(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("댓글 본문을 입력하세요.")
        return stripped


class TripCommentResponse(BaseModel):
    comment_id: uuid.UUID
    trip_id: uuid.UUID
    author_user_id: uuid.UUID | None
    body: str
    target_type: Literal["trip", "day", "poi"]
    target_id: uuid.UUID | None
    day_index: int | None
    created_at: datetime
    updated_at: datetime


class TripCreate(TripBase):
    companions: list[TripCompanionInvite] = Field(default_factory=list)

    @model_validator(mode="after")
    def _check_date_range(self) -> TripCreate:
        if self.start_date is None and self.end_date is None:
            return self
        if self.start_date is None or self.end_date is None:
            raise ValueError("start_date와 end_date는 동시에 채워지거나 동시에 비어야 합니다.")
        if self.end_date < self.start_date:
            raise ValueError("end_date는 start_date 이후여야 합니다.")
        if (self.end_date - self.start_date).days + 1 > MAX_TRIP_DAYS:
            raise ValueError(MAX_TRIP_DAYS_MESSAGE)
        return self

    @model_validator(mode="after")
    def _check_unique_companion_emails(self) -> TripCreate:
        emails = [str(companion.email).lower() for companion in self.companions]
        if len(emails) != len(set(emails)):
            raise ValueError("동반자 이메일이 중복되었습니다.")
        return self


class TripUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    region_hint: str | None = Field(default=None, max_length=120)
    primary_region_code: str | None = Field(
        default=None,
        min_length=2,
        max_length=10,
        pattern=r"^[0-9]{2,10}$",
    )
    cover_attachment_id: uuid.UUID | None = None
    start_date: Date | None = None
    end_date: Date | None = None
    visibility: Literal["private", "unlisted", "public"] | None = None
    status: Literal["draft", "planned", "in_progress", "completed", "archived"] | None = None


class TripSharedUpdate(BaseModel):
    """공유 편집은 여행의 공개 정보만 허용한다."""

    model_config = {"extra": "forbid"}
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    region_hint: str | None = Field(default=None, max_length=120)
    start_date: Date | None = None
    end_date: Date | None = None


class TripDeleteRequest(BaseModel):
    mode: Literal["soft_delete", "transfer_leader"] = "soft_delete"
    new_owner_user_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _check_transfer_target(self) -> TripDeleteRequest:
        if self.mode == "transfer_leader" and self.new_owner_user_id is None:
            raise ValueError("transfer_leader에는 new_owner_user_id가 필요합니다.")
        return self


class TripDayCreate(BaseModel):
    day_index: int | None = Field(default=None, ge=1)
    date: Date | None = None
    title: str | None = Field(default=None, max_length=200)
    note: str | None = Field(default=None, max_length=2000)
    marker_color: MarkerColorStr | None = None


class TripDayUpdate(BaseModel):
    date: Date | None = None
    title: str | None = Field(default=None, max_length=200)
    note: str | None = Field(default=None, max_length=2000)
    marker_color: MarkerColorStr | None = None


class TripDayResponse(BaseModel):
    trip_id: uuid.UUID
    day_index: int
    date: Date | None
    title: str | None
    note: str | None
    marker_color: str | None = None
    version: int
    created_at: datetime
    updated_at: datetime


class TripCopyRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    scope: Literal["all", "day", "range"] = "all"
    day_index: int | None = Field(default=None, ge=1)
    start_day_index: int | None = Field(default=None, ge=1)
    end_day_index: int | None = Field(default=None, ge=1)
    date_shift_days: int = 0
    target_trip_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _check_scope(self) -> TripCopyRequest:
        if self.scope == "day" and self.day_index is None:
            raise ValueError("scope=day에는 day_index가 필요합니다.")
        if self.scope == "range":
            if self.start_day_index is None or self.end_day_index is None:
                raise ValueError("scope=range에는 start_day_index/end_day_index가 필요합니다.")
            if self.end_day_index < self.start_day_index:
                raise ValueError("end_day_index는 start_day_index 이후여야 합니다.")
        return self


class TripResponse(BaseModel):
    trip_id: uuid.UUID
    owner_user_id: uuid.UUID
    title: str
    description: str | None
    region_hint: str | None
    primary_region_code: str | None
    primary_region_source: RegionSource | None
    start_date: Date | None
    end_date: Date | None
    visibility: Literal["private", "unlisted", "public"]
    status: Literal["draft", "planned", "in_progress", "completed", "archived"]
    version: int
    created_at: datetime
    updated_at: datetime
    trash_expires_at: datetime | None = None
    can_restore: bool = False


class TripCopyResponse(BaseModel):
    trip: TripResponse
    created_trip: bool
    copied_day_count: int
    copied_poi_count: int
    copied_attachment_count: int


class TripViewPoi(BaseModel):
    poi_id: uuid.UUID
    feature_id: str | None
    # 같은 곳을 가리키는 다른 번호. 지도가 이 번호로 보여 주는 곳도 이미 담은 곳이다. 저장된 `feature_id`는 바꾸지 않는다.
    same_feature_ids: list[str] = Field(default_factory=list)
    sort_order: str
    title: str | None
    feature: dict[str, Any]
    marker_color: str | None
    marker_icon: str | None
    # ADR-055: 지도 핀·목록 뱃지 parity용 서버 계산 색(custom > 일자색). 항상 유효 팔레트 키.
    display_marker_color: str | None = None
    feature_resolution_state: Literal[
        "not_linked",
        "found",
        "retired",
        "suppressed",
        "missing",
        "unverified",
    ]
    # 90일 넘게 유가 자료에 나오지 않은 주유소. 확인하지 못한 장소도 false다(다음 조회에 바뀔 수 있다).
    operation_unconfirmed: bool = False
    # 가는 날에 확인할 것(통제 공지, 산불위험예보). 없으면 칸도 없다.
    safety_signs: list[SafetySign] = Field(default_factory=list, exclude_if=lambda value: not value)
    # 첨부 파일 수. 첨부를 볼 수 없는 화면(공유 링크)에는 null이다.
    attachment_count: int | None = None
    user_note: str | None
    planned_arrival_at: datetime | None
    planned_departure_at: datetime | None
    budget_amount: Decimal | None
    actual_amount: Decimal | None
    currency: str
    user_url: str | None
    rise_set: PoiRiseSetResponse | None
    feature_link_broken_at: datetime | None
    version: int
    created_at: datetime
    updated_at: datetime


class TripDayHoliday(BaseModel):
    date: Date
    name: str
    dataset: Literal[
        "holidays",
        "national_holidays",
        "anniversaries",
        "solar_terms_24",
        "sundry_days",
    ]


class TripWeatherCard(BaseModel):
    """한 여행 일자의 여러 feature가 공유하는 정규화된 날씨 카드."""

    asof: datetime
    latest_at: datetime | None = None
    is_stale: bool = False
    source_styles: list[str] = Field(default_factory=list)
    metrics: list[WeatherMetric] = Field(default_factory=list)


class TripFeatureWeatherFound(BaseModel):
    state: Literal["found"] = "found"
    card_key: str


TripFeatureWeatherResolution = Annotated[
    TripFeatureWeatherFound
    | FeatureWeatherNoData
    | FeatureWeatherRetired
    | FeatureWeatherSuppressed
    | FeatureWeatherMissing
    | FeatureWeatherUnavailable,
    Field(discriminator="state"),
]


class TripViewDay(BaseModel):
    note: str | None = None
    day_index: int
    date: Date | None
    # ADR-055: date는 override-only, effective_date는 파생(override 또는 start_date+day_index).
    effective_date: Date | None = None
    # effective_date가 여행 [start,end] 밖이면 True(F1: 기간 축소 시 경고).
    out_of_range: bool = False
    # 일자 색 override(팔레트 키). NULL이면 클라이언트가 인덱스 기본색으로 해석.
    marker_color: str | None = None
    title: str | None
    version: int
    holidays: list[TripDayHoliday] = Field(default_factory=list)
    # ADR-055 §6: 일자 단위 일출/일몰(전용 table) + "XX 장소 기준" 라벨.
    rise_set: PoiRiseSetResponse | None = None
    rise_set_reference: str | None = None
    # 동일한 일자·기상 격자의 여러 feature는 하나의 card를 참조한다.
    weather_cards: dict[str, TripWeatherCard]
    weather_by_feature_id: dict[str, TripFeatureWeatherResolution]
    pois: list[TripViewPoi]

    @model_validator(mode="after")
    def _check_weather_card_partition(self) -> TripViewDay:
        referenced = {
            resolution.card_key
            for resolution in self.weather_by_feature_id.values()
            if isinstance(resolution, TripFeatureWeatherFound)
        }
        card_keys = set(self.weather_cards)
        if referenced != card_keys:
            missing = sorted(referenced - card_keys)
            orphaned = sorted(card_keys - referenced)
            raise ValueError(
                "weather card 참조 집합이 일치하지 않습니다. "
                f"missing={missing}, orphaned={orphaned}"
            )
        return self


class TripViewShareLink(BaseModel):
    share_id: uuid.UUID
    visibility: Literal["view_only", "comment", "edit"]
    expires_at: datetime | None
    revoked_at: datetime | None
    last_used_at: datetime | None
    created_at: datetime


class TripView(BaseModel):
    trip: TripResponse
    days: list[TripViewDay]
    companions: list[TripCompanionResponse]
    share_links: list[TripViewShareLink]
    broken_feature_count: int
    #: ADR-086 — 이 서버가 열어서 보는 장소 날씨 상세(`/pois/{poi}/weather/detail`)를 줄 수 있는가(weather service
    #: token 설정). false면 웹은 상세를 부르지 않는다(꺼진 배포 = 지금과 같다). 공유 화면에는 없다(상세는 멤버 전용).
    weather_detail_available: bool = False
    #: 특보 수집이 끊겼고 오늘이나 내일의 일정이 있을 때만 있다.
    alert_check: AlertCheck | None = Field(default=None, exclude_if=lambda value: value is None)


class TripSharedView(BaseModel):
    visibility: Literal["view_only", "comment", "edit"]
    trip: TripResponse
    days: list[TripViewDay]
    broken_feature_count: int
    alert_check: AlertCheck | None = Field(default=None, exclude_if=lambda value: value is None)


class TripDayOptimizeRequest(BaseModel):
    # two_opt = nearest-neighbor seed + 2-opt local search (스마트 정렬, 기본).
    # nearest_neighbor = seed만(legacy).
    strategy: Literal["nearest_neighbor", "two_opt"] = "two_opt"
    # 맨 앞에 고정할 장소. 없으면 첫 장소도 바뀔 수 있다.
    start_poi_id: uuid.UUID | None = None
    persist: bool = False
    # 저장할 때만 쓴다. 미리 본 때의 순서와 그때 본 새 순서다. 지금과 다르면 409.
    base_poi_ids: list[uuid.UUID] | None = Field(default=None, max_length=1000)
    expected_poi_ids: list[uuid.UUID] | None = Field(default=None, max_length=1000)


class TripDayOptimizeMove(BaseModel):
    poi_id: uuid.UUID
    old_sort_order: str
    new_sort_order: str


class TripDayOptimizeResponse(BaseModel):
    trip_id: uuid.UUID
    day_index: int
    ordered_poi_ids: list[uuid.UUID]
    moves: list[TripDayOptimizeMove]
    distance_meters: int | None
    previous_distance_meters: int | None = None
    warnings: list[str] = Field(default_factory=list)


class TripDistanceMatrixResponse(BaseModel):
    trip_id: uuid.UUID
    day_index: int
    poi_ids: list[uuid.UUID]
    distances_meters: list[list[int | None]]
    warnings: list[str] = Field(default_factory=list)


class TripAttachmentResponse(AttachmentResponse):
    pass
