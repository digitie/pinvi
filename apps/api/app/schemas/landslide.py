"""`GET /features/{feature_id}/landslide-notice` 응답."""

from __future__ import annotations

from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field

LandslideLevel = Literal["warning", "advisory", "other"]


class LandslideNotice(BaseModel):
    kind: str = Field(description="원본의 종류 이름(경보, 주의보 등)")
    level: LandslideLevel = Field(description="경보, 주의보, 그 밖의 종류")
    issuer: str = Field(description="원본의 발령 기관 이름")
    issued_at: AwareDatetime


class LandslideNoticeResponse(BaseModel):
    """이 장소의 시군구에 발효 중인 산사태 예보.

    `ok`일 때만 빈 목록이 "발효 중인 것 없음"이다. 화면은 나머지 상태를 없는 것처럼 보이면 안 된다.
    """

    status: Literal["ok", "partial", "stale", "unknown"] = Field(
        description=(
            "`ok` 모두 읽음. `partial` 읽지 못한 예보가 있음. `stale` 새 자료를 받지 못해 앞서 받은 발효 중 예보를 줌. "
            "`unknown` 발효 중인 것이 있는지 알 수 없음"
        )
    )
    as_of: AwareDatetime | None = Field(
        default=None, description="kor-travel-forest가 산림청 자료를 마지막으로 받은 시각"
    )
    notices: list[LandslideNotice] = Field(default_factory=list, description="높은 것부터")
