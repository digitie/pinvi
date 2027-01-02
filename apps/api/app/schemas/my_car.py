"""`/users/me/car` — `docs/api/my-car.md`. 토큰과 차 ID 원문은 어느 응답에도 없다."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

CarKind = Literal["ev", "gas", "hybrid", "phev", "hydrogen", "unknown"]
CarFuelType = Literal["gasoline", "premium_gasoline", "diesel", "lpg"]


class CarConnectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    return_to: Literal["web", "app"] = "web"


class CarConnectResponse(BaseModel):
    authorize_url: str


class CarDisconnectResponse(BaseModel):
    #: 현대자동차의 토큰까지 지웠는가. false여도 우리 쪽 정보는 모두 지웠다.
    revoked: bool


class CarCompleteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    connect: str = Field(min_length=20, max_length=128)


class CarVehicleUpdateRequest(BaseModel):
    """대표 차로 정하거나 기름 종류를 고른다. 대표 차를 거두는 요청은 없다."""

    model_config = ConfigDict(extra="forbid")
    is_primary: Literal[True] | None = None
    fuel_type: CarFuelType | None = None


class CarDistance(BaseModel):
    km: int
    #: 차가 값을 보낸 시각. 모르면 null.
    at: datetime | None


class CarBattery(BaseModel):
    percent: int
    at: datetime | None


class CarCharging(BaseModel):
    state: Literal["unplugged", "plugged", "charging"]
    at: datetime | None


class CarWarnings(BaseModel):
    """true 켜짐, false 꺼짐, null 확인 안 됨."""

    #: 마지막 읽기에서 답하지 않은 경고등이 있다. 그 값은 그 전에 읽은 것이다.
    incomplete: bool = False
    low_fuel: bool | None = None
    tire_pressure: bool | None = None
    lamp: bool | None = None
    smart_key_battery: bool | None = None
    washer_fluid: bool | None = None
    brake_oil: bool | None = None
    engine_oil: bool | None = None


class CarVehicleResponse(BaseModel):
    vehicle_id: uuid.UUID
    name: str
    kind: CarKind
    is_primary: bool
    fuel_type: CarFuelType | None
    range: CarDistance | None
    odometer: CarDistance | None
    battery: CarBattery | None
    charging: CarCharging | None
    warnings: CarWarnings
    #: 마지막 읽기에서 답을 받지 못한 항목. 값이 있으면 그 전에 읽은 것이고, null이면 읽은 적이 없다.
    unread: list[Literal["range", "odometer", "battery", "charging"]] = Field(default_factory=list)
    #: 현대자동차 개발자 콘솔에 등록하지 않은 차라 값을 주지 않았다. 등록하기 전에는 다시 읽어도 같다.
    not_registered: bool = False


class MyCarResponse(BaseModel):
    state: Literal["not_connected", "active", "expired"]
    #: 마지막 읽기가 실패한 까닭. 값은 그 전에 읽은 것이다.
    problem: Literal["unavailable", "refused", "consent"] | None = None
    #: 차 목록을 마지막으로 받은 시각. null이면 받은 적이 없어 차가 있는지 모른다.
    read_at: datetime | None = None
    #: 다른 요청이 새 값을 읽는 중이다. 곧 다시 물으면 새 값이 온다.
    reading: bool = False
    cars: list[CarVehicleResponse] = Field(default_factory=list)


class CarConnectedResponse(MyCarResponse):
    #: 앞 연결의 토큰이 현대자동차에 남지 않았는가. 앞 연결이 없었으면 true다.
    previous_revoked: bool
