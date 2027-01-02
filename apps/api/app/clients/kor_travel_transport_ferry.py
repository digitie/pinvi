"""transport의 여객선 항구 목록과 하루 시간표(`/v1/service/transport/ferry-ports`)."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Final, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.clients.kor_travel_transport import (
    EXTRA_READ_TIMEOUT_SECONDS,
    KorTravelTransportClient,
    KorTravelTransportError,
    KorTravelTransportNotFound,
)
from app.clients.kor_travel_transport_state import StateContractError, StateCursorExpired, _envelope
from app.schemas.transport import (
    FerrySupplementResponse,
    FerryTimetableResponse,
    TransportAddress,
    TransportCoord,
)

FERRY_PORTS_PATH: Final = "/v1/service/transport/ferry-ports"
FERRY_TIMETABLE_PATH: Final = "/v1/service/transport/ferry-ports/{port_key}/timetable"
FERRY_SUPPLEMENT_PATH: Final = "/v1/service/transport/ferry-ports/{port_key}/supplement"
PAGE_LIMIT: Final = 500
#: 항구는 800곳이 안 된다. 끝나지 않는 쪽 번호에 묶이지 않게 한다.
_MAX_PAGES: Final = 10
#: 읽는 중에 자료가 바뀌면 처음부터 다시 읽는 횟수.
_MAX_RESTARTS: Final = 2


class FerryPortsNotProvided(KorTravelTransportError):
    """transport가 이 목록이나 장소 번호를 아직 주지 않는다. 장애가 아니다."""


class FerryPort(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)

    #: 바뀌지 않는 장소 번호. Map에 있던 항구는 Map의 번호다.
    feature_id: UUID
    #: 같은 항구를 가리키던 옛 번호. 저장한 여행이 갖고 있을 수 있다. UUID가 아닌 것(`f_…`)도 있다.
    previous_feature_ids: tuple[str, ...] = ()
    port_key: str = Field(min_length=1)
    name: str = Field(min_length=1)
    category: Literal["06060000"]
    coord: TransportCoord | None
    address: TransportAddress | None
    #: 저장된 날짜에 출발편이 있는가. 아직 받지 못했으면 None이다.
    has_departures: bool | None
    retired_at: datetime | None


class _Freshness(BaseModel):
    item_count: int


class _Page(BaseModel):
    items: list[FerryPort]
    freshness: _Freshness


async def read_ferry_ports(client: KorTravelTransportClient) -> list[FerryPort]:
    """사라진 항구까지 전체 목록. 끝까지 읽지 못하면 예외다. 일부만 읽고 "항구가 아니다"라고 판단하지 않는다."""
    for _ in range(_MAX_RESTARTS):
        try:
            return await _read_all(client)
        except StateCursorExpired:
            continue
    return await _read_all(client)


async def _read_all(client: KorTravelTransportClient) -> list[FerryPort]:
    ports: list[FerryPort] = []
    cursor: str | None = None
    for _ in range(_MAX_PAGES):
        params: dict[str, Any] = {"limit": PAGE_LIMIT, **({"cursor": cursor} if cursor else {})}
        response = await client._send(
            "GET", FERRY_PORTS_PATH, params=params, read_timeout=10.0, lane="ferry_ports"
        )
        if response.status_code == 404:
            raise FerryPortsNotProvided("항구 목록이 없는 서버")
        data, meta = _envelope(response)
        rows = data.get("items")
        if isinstance(rows, list) and any(
            isinstance(row, dict) and "feature_id" not in row for row in rows
        ):
            raise FerryPortsNotProvided("항구 목록에 장소 번호가 아직 없음")
        page_meta = meta.get("page")
        if not isinstance(page_meta, dict) or "next_cursor" not in page_meta:
            raise StateContractError("항구 목록의 다음 쪽 표시 누락")
        try:
            page = _Page.model_validate(data)
        except ValidationError as exc:
            raise StateContractError(f"항구 목록 칸 {exc.error_count()}개 오류") from None
        ports.extend(page.items)
        cursor = page_meta["next_cursor"]
        if cursor is None:
            if len(ports) != page.freshness.item_count:
                raise StateContractError("항구 목록의 개수 불일치")
            return ports
        if not isinstance(cursor, str) or not cursor:
            raise StateContractError("항구 목록의 다음 쪽 표시 오류")
    raise StateContractError("항구 목록이 끝나지 않음")


async def read_ferry_timetable(
    client: KorTravelTransportClient, port_key: str, day: date
) -> FerryTimetableResponse:
    """하루치 계획 출발편. 항구가 없거나 이 경로가 아직 없는 서버면 `KorTravelTransportNotFound`다."""
    key = ("ferry-timetable", port_key, day.isoformat())
    data = client._cache.get(key)
    fresh = data is None
    if data is None:
        response = await client._send(
            "GET",
            FERRY_TIMETABLE_PATH.format(port_key=port_key),
            params={"date": day.isoformat()},
            read_timeout=10.0,
            lane="ferry_timetable",
        )
        if response.status_code == 404:
            raise KorTravelTransportNotFound("항구 시간표 없음")
        data, _ = _envelope(response)
    try:
        timetable = FerryTimetableResponse.model_validate(data)
    except ValidationError as exc:
        raise StateContractError(f"항구 시간표 칸 {exc.error_count()}개 오류") from None
    if timetable.port_key != port_key or timetable.service_date != day:
        raise StateContractError("다른 항구나 다른 날의 시간표")
    if fresh:
        client._cache.put(key, data)
    return timetable


async def read_ferry_supplement(
    client: KorTravelTransportClient, port_key: str
) -> FerrySupplementResponse:
    """항구에 들르는 항로의 순서, 월별 운항, 시설. 항구가 없거나 옛 서버면 `KorTravelTransportNotFound`다."""
    key = ("ferry-supplement", port_key)
    data = client._cache.get(key)
    fresh = data is None
    if data is None:
        response = await client._send(
            "GET",
            FERRY_SUPPLEMENT_PATH.format(port_key=port_key),
            params=None,
            read_timeout=EXTRA_READ_TIMEOUT_SECONDS,
            lane="ferry_supplement",
        )
        if response.status_code == 404:
            raise KorTravelTransportNotFound("항구 보강 자료 없음")
        data, _ = _envelope(response)
    try:
        supplement = FerrySupplementResponse.model_validate(data)
    except ValidationError as exc:
        raise StateContractError(f"항구 보강 자료 칸 {exc.error_count()}개 오류") from None
    if supplement.port_key != port_key:
        raise StateContractError("다른 항구의 보강 자료")
    if fresh:
        client._cache.put(key, data)
    return supplement
