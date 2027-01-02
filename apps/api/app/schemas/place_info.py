"""다른 기관의 자료를 상세에 보이는 모양(`packages/schemas/src/placeInfo.ts`, `docs/design/new-source-data.md`).

서버가 문구까지 만든다. 웹과 앱은 같은 칸을 그린다.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

type Tone = Literal["warn", "plain"]
HttpUrl = Annotated[str, Field(pattern=r"^https?://", max_length=2048)]


class InfoRow(BaseModel):
    title: str = Field(min_length=1)
    line: str | None = None
    #: 줄 오른쪽 끝의 짧은 값(거리, 가격, 수).
    aside: str | None = None
    #: 줄 아래 표시.
    tag: str | None = None


class InfoFact(BaseModel):
    label: str = Field(min_length=1)
    value: str = Field(min_length=1)


class InfoFold(BaseModel):
    """접어 두는 줄. 지난 이력이나 목록의 나머지다."""

    title: str = Field(min_length=1)
    rows: list[InfoRow] = Field(min_length=1)


class InfoDay(BaseModel):
    label: str
    value: str
    strong: bool = False


class InfoBar(BaseModel):
    """서로 견주기만 하는 막대. 숫자는 보이지 않는다."""

    label: str
    value: float = Field(ge=0, le=100)
    mark: str | None = None
    strong: bool = False


class InfoLink(BaseModel):
    label: str = Field(min_length=1)
    url: HttpUrl


class InfoBlock(BaseModel):
    """묶음 하나. 있는 것만 적은 순서로 그린다."""

    head: str | None = None
    facts: list[InfoFact] = Field(default_factory=list)
    text: str | None = None
    rows: list[InfoRow] = Field(default_factory=list)
    fold: InfoFold | None = None
    days: list[InfoDay] = Field(default_factory=list)
    bars: list[InfoBar] = Field(default_factory=list)
    note: str | None = None
    link: InfoLink | None = None
    source: str | None = None


class InfoSection(BaseModel):
    #: 아이콘과 시험이 쓰는 이름. 화면이 모르는 값이면 기본 아이콘이다.
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1)
    #: 접었을 때 보이는 한 줄.
    summary: str | None = None
    tone: Tone = "plain"
    blocks: list[InfoBlock]


class PlacePick(BaseModel):
    """선정된 사실 한 줄(100대 명산, 백년가게)."""

    title: str = Field(min_length=1)
    line: str = Field(min_length=1)


class PlaceArticle(BaseModel):
    """한국민족문화대백과사전의 글. 있으면 위키백과 대신 보인다."""

    headword: str = Field(min_length=1)
    meta: str | None = None
    text: str = Field(min_length=1)
    url: HttpUrl | None = None
    citation: str = Field(min_length=1)


class FeatureSafety(BaseModel):
    """상세 맨 위 "출발 전 확인"."""

    sections: list[InfoSection]
    #: 산불위험예보를 이번에 읽지 못했다. 예보가 없거나 이 기능이 꺼져 있으면 false다.
    wildfire_unread: bool = False


class AlertCheck(BaseModel):
    """기상특보 수집이 끊겼다. 지금 어떤 특보가 있는지 모른다."""

    last_success_at: AwareDatetime
    #: 그때 유효하던 특보 이름. 이 지점의 것을 모르면 비어 있다.
    last_alerts: list[str] = Field(default_factory=list)


class SafetySign(BaseModel):
    """여행 일정의 장소 줄에 붙는 표시."""

    kind: Literal["trail_control", "wildfire"]
    text: str = Field(min_length=1)
    tone: Tone = "plain"


class ZoneGeometry(BaseModel):
    model_config = ConfigDict(extra="ignore")

    type: Literal["MultiPolygon"]
    coordinates: list[Any]


class HeritageZone(BaseModel):
    title: str
    zone: Literal["designated", "buffer"]
    geometry: ZoneGeometry


class HeritageZones(BaseModel):
    """국가유산 지정·보호구역의 선. 참고용이며 법적 효력이 없다."""

    zones: list[HeritageZone]
