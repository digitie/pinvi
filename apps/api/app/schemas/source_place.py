"""Map을 거치지 않고 원천에서 바로 읽는 장소. 원천이 달라도 모양과 합치는 규칙은 하나다(`services/forest_places.py`)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class SourceList(BaseModel):
    """이 장소가 든 추천 명단. `key`와 `provider`는 Map 큐레이션의 값과 같다."""

    model_config = ConfigDict(extra="ignore", frozen=True)

    key: str
    title: str
    provider: str
    source_name: str
    source_url: str


class SourcePhoto(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)

    url: str
    title: str | None = None
    attribution: str
    license: str


class SourcePlace(BaseModel):
    """PinVi가 쓰는 칸. 모르는 칸은 무시한다."""

    model_config = ConfigDict(extra="ignore", frozen=True)

    place_id: UUID
    dataset: str
    #: 한 자료 안의 갈래(원천의 데이터셋 번호).
    subset: str | None = None
    kind: Literal["place", "route", "area", "notice"]
    category: str
    name: str = Field(min_length=1)
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)
    region_name: str | None = None
    address: str | None = None
    phone_number: str | None = None
    homepage_url: str | None = None
    operating_status: str | None = None
    attributes: dict[str, Any] = Field(default_factory=dict)
    attribution: str | None = None
    #: 자료가 말하는 날.
    reference_date: str | None = None
    changed_at: datetime | None = None
    #: 원천에서 사라진 때. 저장한 여행에서는 마지막 이름과 위치로 계속 열린다.
    retired_at: datetime | None = None
    lists: tuple[SourceList, ...] = ()
    photos: tuple[SourcePhoto, ...] = ()
    #: 같은 곳을 가리키는 Map의 다른 자료(관광공사, 고캠핑 등). 원천이 확인한 것만 준다.
    map_place_ids: tuple[UUID, ...] = ()
    #: transport에서 자세한 자료를 찾는 키(Map `transport_ref` 모양).
    transport_ref: dict[str, Any] | None = None
