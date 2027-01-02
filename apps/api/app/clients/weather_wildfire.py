"""weather `GET /v1/weather/wildfire-risk`에서 PinVi가 쓰는 칸."""

from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field

RiskClass = Literal["low", "somewhat_high", "high", "very_high"]


class ClassPercent(BaseModel):
    """그 시군구에서 각 등급이 차지하는 넓이(%)."""

    low: float
    somewhat_high: float
    high: float
    very_high: float


class WildfireEntry(BaseModel):
    target_at: AwareDatetime
    #: 그 시군구에서 넓이가 가장 큰 등급.
    leading_class: RiskClass
    class_percent: ClassPercent


class WildfireRegion(BaseModel):
    name: str = Field(min_length=1)
    sido_name: str | None = None


class WildfireSource(BaseModel):
    provider: str


class WildfireRisk(BaseModel):
    #: `known`이 아니면 값이 없다.
    status: str
    region: WildfireRegion | None = None
    analysis_at: AwareDatetime | None = None
    collected_at: AwareDatetime | None = None
    current: WildfireEntry | None = None
    forecast: list[WildfireEntry] = Field(default_factory=list)
    source: WildfireSource | None = None
