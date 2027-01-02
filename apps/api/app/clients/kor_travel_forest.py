"""숲·산 장소를 읽는 kor-travel-forest 서비스 조회 클라이언트(ADR-088).

경로와 인증은 forest `docs/architecture/service-exports.md`의 "장소 조회"를 따른다. 토큰은 서버에만 두고 로그와 오류에 싣지 않는다.

forest는 지도와 여행의 한 부분일 뿐이다. 느리거나 멈춰도 다른 장소가 함께 멈추면 안 되므로 Map과 섞이지 않는 자리와 회로를 쓰고, 짧게
기다리고, 다시 보내지 않는다.

- 번호 조회, 지도·검색, 지도의 "숲·산" 묶음, 산사태 안내(와 관리자가 쓰는 추천 명단), 상세에 붙는 자료는 자리와 회로를 나눈다. 지도나 산사태 조회가 느려도 상세와 여행은 열린다.
- 번호로 찾을 때는 늘 `/batch`를 쓴다. 모르는 번호도 200과 `place: null`로 온다. 그래서 `code` 없는 404는 "조회가 꺼졌거나 토큰이 맞지 않음"이다.
  이때와 403은 `LATCH_SECONDS` 동안 다시 부르지 않는다.
- 전송 실패와 code 없는 5xx가 이어지면 회로를 연다. code가 있는 503은 forest가 살아 있다는 뜻이라 세지 않는다.
"""

from __future__ import annotations

import asyncio
import logging
import re
import time
from collections.abc import AsyncIterator, Callable, Mapping, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Final, Literal
from uuid import UUID

import httpx
from fastapi import FastAPI, status
from kortravelcommon.circuit import TransportCircuit
from pydantic import AwareDatetime, BaseModel, Field, ValidationError

from app.clients._resilience import BULKHEAD_REJECTIONS
from app.core.config import Settings, settings
from app.core.problem_codes import specific_problem_code
from app.middleware.api_call_logging import ApiCallLoggingClient, api_call_event_hooks
from app.schemas.source_place import SourcePlace

logger = logging.getLogger(__name__)

SERVICE_TOKEN_HEADER: Final = "x-kor-travel-forest-service-token"  # noqa: S105 - 헤더 이름
MAX_BATCH_IDS: Final = 100
MAX_IN_BOUNDS: Final = 500
MAX_SEARCH: Final = 50
MAX_QUERY_LENGTH: Final = 80
#: 한 번에 묻는 자료 이름의 수. 넘기면 422다.
MAX_DATASETS: Final = 20
MAX_SOURCE_ROWS: Final = 1000
#: 산사태 예보를 나눠 받는 횟수의 상한. 최근 7일치라 보통 한 번이면 끝난다.
_MAX_SOURCE_PAGES: Final = 5
#: 요청 하나의 상한(초). 상세 카드 전체 예산(2.5초)을 forest가 다 쓰지 않게 한다.
TIMEOUT_SECONDS: Final = 1.5
LATCH_SECONDS: Final = 60.0
#: 번호 조회, 지도·검색, 지도의 "숲·산" 묶음, 산사태 안내, 상세에 붙는 자료가 저마다 쓰는 자리.
_MAX_CONCURRENCY: Final = 4
_SLOT_WAIT_SECONDS: Final = 0.3
#: "숲·산"은 한 화면이 여러 번 나눠 묻는다. 자리를 더 두고 더 기다린다.
_GROUPS_CONCURRENCY: Final = 6
_GROUPS_WAIT_SECONDS: Final = 1.0


class KorTravelForestUnavailable(Exception):
    """지금 읽을 수 없다. 장소가 없다는 뜻이 아니다."""

    def __init__(self, message: str, *, code: str, status: int | None = None) -> None:
        super().__init__(message)
        self.code = code
        #: forest가 이 요청에 답한 상태. 답이 없었거나 묻지 않았으면 None.
        self.status = status


class ForestPlace(SourcePlace):
    """forest `ExportPlace`에서 PinVi가 쓰는 칸."""

    attributes: dict[str, Any]
    revision: int
    changed_at: datetime
    #: 공단 탐방로가 있는 국립공원의 번호.
    park_place_id: UUID | None = None
    #: 국립공원과 탐방로를 관리하는 곳. `knps`는 국립공원공단, `jeju`는 제주특별자치도(한라산)다.
    park_manager: str | None = None


class ForestPlaceDetail(ForestPlace):
    """장소 하나의 상세. `supplements`는 다른 자료가 이 장소에 대해 알려 주는 것이고, 옛 forest에는 없다."""

    supplements: list[dict[str, Any]] = Field(default_factory=list)
    #: 지난 통제 이력이 많아 오래된 것을 뺐다.
    supplements_truncated: bool = False


class TrailControl(BaseModel):
    """끝나지 않았을 수 있는 통제 자료 하나. 지금 통제하는지를 뜻하지 않는다."""

    #: 붙은 장소. 탐방로를 찾지 못했으면 국립공원이다.
    place_id: UUID
    park_place_id: UUID | None = None
    match: str
    timing: str
    notice_group: str | None = None
    starts_on: date | None = None
    ends_on: date | None = None


class TrailControls(BaseModel):
    items: list[TrailControl]
    #: forest가 공단에서 마지막으로 받은 시각. None이면 한 번도 받지 않은 것이라 빈 목록도 통제가 없다는 뜻이 아니다.
    collected_at: datetime | None
    #: 지나지 않았는데 붙일 장소를 찾지 못해 `items`에 없는 통제의 수.
    unplaced_count: int = 0
    truncated: bool = False


class _PlaceList(BaseModel):
    items: list[ForestPlace]
    truncated: bool


class _BatchItem(BaseModel):
    requested_id: UUID
    place: ForestPlace | None = None


class ForestListedPlace(BaseModel):
    """추천 명단의 항목. `item_id`와 `position`은 Map 명단의 항목 번호와 순서다."""

    item_id: UUID
    position: int
    name: str
    place: ForestPlace


class ForestPlaceList(BaseModel):
    """추천 명단 가운데 숲·산 장소만."""

    list_id: UUID
    item_summary: str
    items: list[ForestListedPlace]


class _Batch(BaseModel):
    items: list[_BatchItem]


@dataclass(frozen=True, slots=True)
class _Lane:
    name: str
    slots: asyncio.Semaphore
    circuit: TransportCircuit
    wait_seconds: float = _SLOT_WAIT_SECONDS


class _Geometry(BaseModel):
    geometry: dict[str, Any] | None = None


class CollectionState(BaseModel):
    """forest가 원천을 언제, 어떻게 받았는지."""

    last_applied_at: AwareDatetime | None = None
    last_attempt_failed: bool
    partially_unread: bool = False


class SourceRow(BaseModel):
    attributes: dict[str, Any]


class SourcePage(BaseModel):
    collection: CollectionState
    items: list[SourceRow]
    has_more: bool
    next_cursor: str | None = None


class KorTravelForestClient:
    """forest `/v1/service/exports/places*` 읽기 전용 client."""

    def __init__(
        self,
        http: httpx.AsyncClient,
        *,
        service_token: str,
        max_concurrent_requests: int = _MAX_CONCURRENCY,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        token = service_token.strip()
        if not re.fullmatch(r"[!-~]+", token):
            raise ValueError("kor-travel-forest service token 형식이 올바르지 않습니다.")
        self._http = http
        self._headers = {SERVICE_TOKEN_HEADER: token}
        self._numbers, self._places, self._landslides, self._details = (
            _Lane(name, asyncio.Semaphore(max_concurrent_requests), TransportCircuit(clock=clock))
            for name in ("numbers", "places", "landslides", "details")
        )
        self._groups = _Lane(
            "groups",
            asyncio.Semaphore(_GROUPS_CONCURRENCY),
            TransportCircuit(clock=clock),
            _GROUPS_WAIT_SECONDS,
        )
        self._clock = clock
        self._disabled_until = 0.0

    async def aclose(self) -> None:
        await self._http.aclose()

    async def places_by_id(self, ids: Sequence[UUID]) -> dict[UUID, ForestPlace | None]:
        """요청한 번호(`MAX_BATCH_IDS`개까지) → 장소. forest가 모르는 번호는 None이다."""
        body = await self._get(
            "/v1/service/exports/places/batch",
            {"id": [str(key) for key in ids]},
            _Batch,
            self._numbers,
        )
        found = {item.requested_id: item.place for item in body.items}
        if found.keys() != set(ids):
            raise _contract("요청한 번호와 응답이 다릅니다")
        return found

    async def places_in_bounds(
        self,
        *,
        west: float,
        south: float,
        east: float,
        north: float,
        datasets: Sequence[str],
        listed: bool = False,
        limit: int = MAX_IN_BOUNDS,
        lane: Literal["places", "groups"] = "places",
    ) -> tuple[list[ForestPlace], bool]:
        """범위 안의 장소와, 더 있는데 잘렸는지. `listed`면 추천 명단에 든 곳만."""
        body = await self._get(
            "/v1/service/exports/places",
            {
                "bbox": f"{west},{south},{east},{north}",
                "dataset": list(datasets),
                "limit": min(limit, MAX_IN_BOUNDS),
                **({"listed": "true"} if listed else {}),
            },
            _PlaceList,
            self._groups if lane == "groups" else self._places,
        )
        return body.items, body.truncated

    async def search(self, query: str, *, datasets: Sequence[str], limit: int) -> list[ForestPlace]:
        """이름, 주소, 산 이름으로 찾는다. forest가 받지 않는 길이면 부르지 않고 빈 목록이다."""
        query = query.strip()
        if not 2 <= len(query) <= MAX_QUERY_LENGTH:
            return []
        answers = await asyncio.gather(
            *(
                self._get(
                    "/v1/service/exports/places/search",
                    {
                        "q": query,
                        "dataset": list(datasets[at : at + MAX_DATASETS]),
                        "limit": min(limit, MAX_SEARCH),
                    },
                    _PlaceList,
                )
                for at in range(0, len(datasets), MAX_DATASETS)
            )
        )
        return [place for body in answers for place in body.items]

    async def areas_containing(self, *, latitude: float, longitude: float) -> list[ForestPlace]:
        """좌표를 덮는 국립공원과 보호지역. 작은 면이 앞이다."""
        body = await self._get(
            "/v1/service/exports/places/containing",
            {"latitude": latitude, "longitude": longitude},
            _PlaceList,
        )
        return body.items

    async def geometry(self, place_id: UUID) -> dict[str, Any] | None:
        """등산로의 선(GeoJSON). 도형이 없는 장소면 None."""
        body = await self._get(
            f"/v1/service/exports/places/{place_id}",
            {"geometry": "true"},
            _Geometry,
            self._landslides,
            latch=False,
        )
        return body.geometry

    async def detail(self, place_id: UUID) -> ForestPlaceDetail:
        """장소 하나와 거기에 붙은 자료."""
        return await self._get(
            f"/v1/service/exports/places/{place_id}",
            {},
            ForestPlaceDetail,
            self._details,
            latch=False,
        )

    async def trail_controls(self) -> TrailControls:
        """지난 이력을 뺀 전국의 통제 자료. 이 조회가 없는 옛 forest면 `status`가 404인 실패다."""
        return await self._get(
            "/v1/service/exports/trail-controls",
            {},
            TrailControls,
            self._details,
            latch=False,
        )

    async def place_list(self, list_id: UUID) -> ForestPlaceList | None:
        """추천 명단 하나의 숲·산 장소. 숲·산이 없는 명단이면 None. 명단을 아직 넣지 않았으면 실패다."""
        try:
            body = await self._get(
                f"/v1/service/exports/places/lists/{list_id}",
                {},
                ForestPlaceList,
                self._landslides,
                latch=False,
            )
        except KorTravelForestUnavailable as exc:
            if exc.code == "PLACE_LIST_NOT_FOUND":
                return None
            raise
        if body.list_id != list_id:
            raise _contract("요청한 명단과 응답이 다릅니다")
        return body

    async def landslide_forecasts(self) -> SourcePage:
        """산사태 예보 전부(끝난 지 7일까지). 도중에 끊기면 일부만 주지 않고 실패로 본다."""
        path = "/v1/service/exports/source-features/krforest_landslide_forecast_issues"
        params: dict[str, str | int | float | list[str]] = {"limit": MAX_SOURCE_ROWS}
        page = await self._get(path, params, SourcePage, self._landslides, latch=False)
        items, pages = page.items, 1
        while page.has_more:
            if page.next_cursor is None or pages >= _MAX_SOURCE_PAGES:
                raise _contract("산사태 예보가 끝나지 않습니다")
            page = await self._get(
                path,
                {**params, "cursor": page.next_cursor},
                SourcePage,
                self._landslides,
                latch=False,
            )
            items, pages = [*items, *page.items], pages + 1
        return page.model_copy(update={"items": items})

    async def _get[T: BaseModel](
        self,
        path: str,
        params: Mapping[str, str | int | float | list[str]],
        shape: type[T],
        lane: _Lane | None = None,
        *,
        latch: bool = True,
    ) -> T:
        """`latch=False`면 이 조회의 404로 다른 장소 조회까지 멈추지 않는다."""
        lane = lane or self._places
        if self._clock() < self._disabled_until:
            raise KorTravelForestUnavailable("forest 조회가 꺼져 있음", code="UPSTREAM_DISABLED")
        try:
            await asyncio.wait_for(lane.slots.acquire(), timeout=lane.wait_seconds)
        except TimeoutError as exc:
            BULKHEAD_REJECTIONS.labels(provider="kor_travel_forest", scope=lane.name).inc()
            raise KorTravelForestUnavailable("forest 동시 호출 상한", code="BULKHEAD_FULL") from exc
        try:
            response = await self._send(path, params, lane.circuit)
        finally:
            lane.slots.release()
        if response.status_code == status.HTTP_404_NOT_FOUND and (code := _problem_code(response)):
            raise KorTravelForestUnavailable("forest가 모르는 대상", code=code)
        if response.status_code in (status.HTTP_404_NOT_FOUND, status.HTTP_403_FORBIDDEN):
            if latch:
                self._disabled_until = self._clock() + LATCH_SECONDS
            logger.warning(
                "kor_travel_forest.access_refused", extra={"status": response.status_code}
            )
            raise KorTravelForestUnavailable(
                "forest 조회가 꺼져 있음",
                code="UPSTREAM_DISABLED",
                status=response.status_code,
            )
        if response.status_code != status.HTTP_200_OK:
            raise KorTravelForestUnavailable(
                f"forest 응답 {response.status_code}",
                code=_problem_code(response) or "UPSTREAM_REJECTED",
                status=response.status_code,
            )
        try:
            return shape.model_validate_json(response.content)
        except ValidationError as exc:
            raise _contract(f"칸 {exc.error_count()}개가 계약과 다릅니다") from None

    async def _send(
        self,
        path: str,
        params: Mapping[str, str | int | float | list[str]],
        circuit: TransportCircuit,
    ) -> httpx.Response:
        token = circuit.acquire()
        if token is None:
            raise KorTravelForestUnavailable("forest 회로 열림", code="CIRCUIT_OPEN")
        try:
            async with asyncio.timeout(TIMEOUT_SECONDS):
                response = await self._http.get(path, params=dict(params), headers=self._headers)
        except (httpx.HTTPError, TimeoutError) as exc:
            if circuit.failure(token):
                logger.warning("kor_travel_forest.circuit_open path=%s", path)
            raise KorTravelForestUnavailable(
                f"forest 요청 실패({type(exc).__name__})", code="UPSTREAM_UNAVAILABLE"
            ) from exc
        except BaseException:
            circuit.release(token)
            raise
        if (
            response.status_code >= status.HTTP_500_INTERNAL_SERVER_ERROR
            and _problem_code(response) is None
        ):
            if circuit.failure(token):
                logger.warning("kor_travel_forest.circuit_open path=%s", path)
        else:
            circuit.success(token)
        return response


def _contract(message: str) -> KorTravelForestUnavailable:
    logger.warning("kor_travel_forest.contract_mismatch: %s", message)
    return KorTravelForestUnavailable(f"forest 응답이 계약과 다름: {message}", code="CONTRACT")


def _problem_code(response: httpx.Response) -> str | None:
    try:
        body = response.json()
    except ValueError:
        return None
    return specific_problem_code(body.get("code")) if isinstance(body, Mapping) else None


def create_kor_travel_forest_client(app_settings: Settings) -> KorTravelForestClient | None:
    """주소와 토큰이 둘 다 있어야 켜진다. 없으면 None이고 지금까지처럼 Map만 쓴다."""
    base_url = app_settings.pinvi_kor_travel_forest_base_url.strip()
    secret = app_settings.pinvi_kor_travel_forest_service_token
    token = secret.get_secret_value().strip() if secret is not None else ""
    if not base_url or not token:
        if base_url or token:
            logger.warning("kor_travel_forest.half_configured: 주소와 토큰 가운데 하나만 있음")
        return None
    http = ApiCallLoggingClient(
        base_url=base_url,
        timeout=httpx.Timeout(TIMEOUT_SECONDS),
        event_hooks=api_call_event_hooks(provider="kor_travel_forest"),
    )
    return KorTravelForestClient(http, service_token=token)


@asynccontextmanager
async def kor_travel_forest_client_lifespan(app: FastAPI) -> AsyncIterator[None]:
    # 장소 서비스가 client를 감싸므로 여기서만 불러온다(순환 import 방지).
    from app.services.forest_places import ForestPlaces

    client = create_kor_travel_forest_client(settings)
    app.state.forest_places = ForestPlaces(client) if client is not None else None
    logger.info("kor_travel_forest.%s", "ready" if client is not None else "disabled")
    try:
        yield
    finally:
        app.state.forest_places = None
        if client is not None:
            await client.aclose()
