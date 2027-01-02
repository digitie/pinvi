"""교통 검색 결과는 장소 ID가 아닌 원천별 provider_id를 쓴다."""

from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field

Dataset = Literal["parking", "parking-live", "ev", "shelters", "small-ferry"]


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


class SmallFerry(Site):
    """유람선과 도선 항로. 자료에 좌표가 없다."""

    departure_name: str | None = None
    arrival_name: str | None = None
    departure_address: str | None = None
    distance_km: float | None = Field(None, ge=0, allow_inf_nan=False)
    reference_date: str | None = None


class ParkLot(BaseModel):
    """국립공원 주차장. 자료에 좌표와 남은 자리가 없다."""

    provider_id: str = Field(min_length=1)
    name: str
    address: str | None = None
    capacity: int | None = Field(None, ge=0)
    large_spaces: int | None = Field(None, ge=0)
    small_spaces: int | None = Field(None, ge=0)


class ParkLots(BaseModel):
    park_id: str
    park_name: str | None = None
    reference_date: str | None = None
    items: list[ParkLot]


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


class SmallFerryPage(Page):
    dataset: Literal["small-ferry"]
    items: list[SmallFerry]


MobilityPage = ParkingPage | StationPage | ShelterPage | SmallFerryPage
