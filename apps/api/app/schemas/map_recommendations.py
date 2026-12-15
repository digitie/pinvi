"""사용자가 직접 고른 지도 추천 원천과 지도 표시 여부."""

from typing import Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

Recommendation = Literal[
    "concierge",
    "heritage",
    "forest",
    "campaign",
    "tourism100",
    "passport2",
    "lighthouse",
    "arboretum",
]


class MapRecommendations(BaseModel):
    model_config = ConfigDict(extra="forbid")

    selected: list[Recommendation] = Field(max_length=8)
    active: bool
    account_id: UUID

    @model_validator(mode="after")
    def check_selection(self) -> Self:
        if len(self.selected) != len(set(self.selected)) or (self.active and not self.selected):
            raise ValueError("추천 항목을 중복 없이 선택하세요.")
        return self
