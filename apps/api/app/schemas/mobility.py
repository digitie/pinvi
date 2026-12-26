"""교통 검색 결과는 장소 ID가 아닌 원천별 provider_id를 쓴다."""

from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field

Dataset = Literal["parking", "parking-live", "ev", "shelters"]


class Site(BaseModel):
    provider_id: str = Field(min_length=1)
    name: str
    latitude: float | None = Field(None, ge=-90, le=90)
    longitude: float | None = Field(None, ge=-180, le=180)


class Parking(Site):
    address: str | None = None
    source: Literal["15134478", "15099883"]
    capacity: int | None = Field(None, ge=0)
    available_spaces: int | None = Field(None, ge=0)
    availability_collected_at: AwareDatetime | None = None
    free_minutes: int | None = Field(None, ge=0)


class Charger(BaseModel):
    id: str
    kind: str | None = None
    kw: float | None = Field(None, ge=0, allow_inf_nan=False)
    status: str | None = None
    updated: str | None = None


class Station(Site):
    address: str | None = None
    operator: str | None = None
    hours: str | None = None
    total: int = Field(ge=0)
    available: int = Field(ge=0)
    max_kw: float | None = Field(None, ge=0, allow_inf_nan=False)
    chargers: list[Charger]


class ShelterInfo(BaseModel):
    route_no: str | None = None
    route_name: str | None = None
    direction: str | None = None
    parking_spaces: int | None = None
    has_toilet: bool | None = None
    amenities: str | None = None
    reference_date: str | None = None
    cctv_count: int | None = None


class Shelter(Site, ShelterInfo):
    facility_type: Literal["rest_area"]
    road_address: str | None = None
    lot_address: str | None = None


class Page(BaseModel):
    collected_at: AwareDatetime
    has_more: bool


class ParkingPage(Page):
    dataset: Literal["parking", "parking-live"]
    items: list[Parking]


class StationPage(Page):
    dataset: Literal["ev"]
    items: list[Station]


class ShelterPage(Page):
    dataset: Literal["shelters"]
    items: list[Shelter]


MobilityPage = ParkingPage | StationPage | ShelterPage
