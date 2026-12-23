"""Transport 전용 지도 상태 조회. 기존 장소 ID와 세대 응답 계약을 유지한다."""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from datetime import datetime
from typing import Any, Final, Literal

import httpx

from app.clients.kor_travel_transport import (
    KorTravelTransportClient,
    KorTravelTransportError,
    KorTravelTransportNotFound,
    KorTravelTransportUnavailable,
    Lane,
    _problem_code,
)

TransportDatasetPath = Literal["fuel-stations", "rest-areas", "highway-incidents", "airports"]

_LIST_PATHS: Final[dict[TransportDatasetPath, str]] = {
    "fuel-stations": "/v1/service/transport/fuel-stations",
    "rest-areas": "/v1/service/transport/rest-areas",
    "highway-incidents": "/v1/service/transport/highway-incidents",
    "airports": "/v1/service/transport/airports",
}
_DETAIL_PATHS: Final[dict[TransportDatasetPath, str]] = {
    "fuel-stations": "/v1/service/transport/fuel-stations/{feature_id}",
    "rest-areas": "/v1/service/transport/rest-areas/{feature_id}",
    "highway-incidents": "/v1/service/transport/highway-incidents/{feature_id}",
    "airports": "/v1/service/transport/airports/{feature_id}",
}
#: 묶음 근처 조회 — 주유소·돌발만 있다.
NearBatchDatasetPath = Literal["fuel-stations", "highway-incidents"]
_NEAR_BATCH_PATHS: Final[dict[NearBatchDatasetPath, str]] = {
    "fuel-stations": "/v1/service/transport/fuel-stations/near-batch",
    "highway-incidents": "/v1/service/transport/highway-incidents/near-batch",
}
_PRICE_HISTORY_PATH: Final = "/v1/service/transport/fuel-stations/{feature_id}/price-history"
_STATUS_PATH: Final = "/v1/service/transport/status"
_FUEL_UNOBSERVED_PATH: Final = "/v1/service/transport/fuel-stations/unobserved"


class StateContractError(KorTravelTransportError):
    """상태 응답이 계약에 맞지 않는다."""


class StateRejected(KorTravelTransportError):
    """조회 조건이나 세대를 원천이 거부했다."""

    def __init__(self, code: str | None = None) -> None:
        self.code = code
        super().__init__("교통 상태 조회 거부")


class StateCursorExpired(StateRejected):
    """조회 세대 만료."""


class StateBatchMissing(StateRejected):
    """묶음 조회 메서드 미지원."""


def _unique(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise StateContractError("교통 상태 응답 필드 중복")
    return obj


def _finite(value: str) -> float:
    number = float(value)
    if not math.isfinite(number):
        raise StateContractError("교통 상태 응답 숫자 오류")
    return number


def _envelope(response: httpx.Response) -> tuple[dict[str, Any], dict[str, Any]]:
    if response.status_code != 200:
        code = _problem_code(response)
        if response.status_code == 404 and code == "NOT_FOUND":
            raise KorTravelTransportNotFound("교통 항목 없음", code=code)
        if response.status_code == 409:
            raise StateCursorExpired(code)
        if response.status_code == 405:
            raise StateBatchMissing(code)
        if response.status_code in (401, 403):
            raise KorTravelTransportUnavailable("교통 상태 인증 실패", code="UPSTREAM_AUTH")
        if response.status_code >= 500:
            raise KorTravelTransportUnavailable(
                "교통 상태 조회 실패", code=code or "UPSTREAM_UNAVAILABLE"
            )
        raise StateRejected(code)
    try:
        payload = response.json(
            object_pairs_hook=_unique, parse_float=_finite, parse_constant=_finite
        )
    except (ValueError, RecursionError) as exc:
        raise StateContractError("교통 상태 응답 해석 실패") from exc
    if not isinstance(payload, dict) or not isinstance(payload.get("data"), dict):
        raise StateContractError("교통 상태 본문 누락")
    meta = payload.get("meta", {})
    if not isinstance(meta, dict):
        raise StateContractError("교통 상태 메타 오류")
    return payload["data"], meta


def _id(value: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", value):
        raise ValueError("교통 시설 식별자 오류")
    return value


class TransportStateClient:
    """서버의 Transport 연결 하나를 모든 레이어와 공유한다."""

    def __init__(self, client: KorTravelTransportClient) -> None:
        self._client = client

    async def _get(
        self, path: str, params: Mapping[str, Any] | None = None, *, lane: Lane = "state"
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        return _envelope(
            await self._client._send("GET", path, params=params, read_timeout=10.0, lane=lane)
        )

    async def list_items(
        self,
        dataset: TransportDatasetPath,
        *,
        bbox: tuple[float, float, float, float] | None = None,
        near: tuple[float, float, float] | None = None,
        limit: int | None = None,
        cursor: str | None = None,
    ) -> dict[str, Any]:
        """목록. data = ``{items, truncated, freshness, ...}`` + threaded ``next_cursor``.

        ``bbox = (min_lon, min_lat, max_lon, max_lat)``, ``near = (lon, lat, radius_m)``. Transport는 둘을 함께
        받지 않고 cursor는 조건 없는 순회에만 받는다(422) — 그 조합을 여기서 먼저 막는다.
        """
        if bbox is not None and near is not None:
            raise ValueError("bbox와 near는 함께 쓸 수 없습니다.")
        if cursor is not None and (bbox is not None or near is not None):
            raise ValueError("cursor는 조건 없는 목록 순회에만 씁니다.")
        params: dict[str, Any] = {}
        if bbox is not None:
            params.update(
                {"min_lon": bbox[0], "min_lat": bbox[1], "max_lon": bbox[2], "max_lat": bbox[3]}
            )
        if near is not None:
            params.update({"lon": near[0], "lat": near[1], "radius_m": near[2]})
        if limit is not None:
            params["limit"] = limit
        if cursor is not None:
            params["cursor"] = cursor
        data, meta = await self._get(_LIST_PATHS[dataset], params)
        page = meta.get("page")
        if isinstance(page, dict):
            data["next_cursor"] = page.get("next_cursor")
            if "total" in page:
                data["total"] = page["total"]
        return data

    async def near_batch(
        self,
        dataset: NearBatchDatasetPath,
        *,
        points: Sequence[tuple[float, float]],
        radius_m: float,
        limit: int,
    ) -> dict[str, Any]:
        """묶음 근처 조회(Map T-READ-04). data는 목록과 같은 ``{items, truncated, freshness}``.

        ``points``는 ``(lon, lat)`` 1~60곳이고 모든 중심에 같은 ``radius_m``을 쓴다. Transport가 한 세대에서
        각 중심 근처의 합집합을 가장 가까운 중심까지의 거리순으로 ``limit``건 자른다. 이 route가 없는
        옛 Transport는 405(``StateBatchMissing``)다.
        """
        body = {
            "points": [{"lon": lon, "lat": lat} for lon, lat in points],
            "radius_m": radius_m,
            "limit": limit,
        }
        data, _meta = _envelope(
            await self._client._send(
                "POST",
                _NEAR_BATCH_PATHS[dataset],
                params=None,
                body=body,
                read_timeout=5.0,
                lane="state",
            )
        )
        return data

    async def detail(self, dataset: TransportDatasetPath, feature_id: str) -> dict[str, Any]:
        """단건. data = ``{item, freshness, ...}``. 404 → ``KorTravelTransportNotFound``."""
        data, _meta = await self._get(_DETAIL_PATHS[dataset].format(feature_id=_id(feature_id)))
        return data

    async def fuel_price_history(
        self,
        feature_id: str,
        *,
        product_code: str | None = None,
        since: datetime | None = None,
        limit: int | None = None,
    ) -> dict[str, Any]:
        """주유소 가격 추이. ``history.status``가 ``unavailable``이어도 200이다.

        ``limit``은 한 페이지의 **전체 행 수(유종 합계)**다(기본 200, 최대 1000).
        """
        params: dict[str, Any] = {}
        if product_code is not None:
            params["product_code"] = product_code
        if since is not None:
            if since.tzinfo is None:
                raise ValueError("since는 aware datetime이어야 합니다.")
            params["since"] = since.isoformat()
        if limit is not None:
            params["limit"] = limit
        data, _meta = await self._get(
            _PRICE_HISTORY_PATH.format(feature_id=_id(feature_id)), params
        )
        return data

    async def unobserved_fuel_stations(self) -> dict[str, Any]:
        """90일 넘게 유가 자료에 없는 주유소 판정. data = ``{evaluation, items, undetermined}``. 옛 서버는 404다."""
        data, _meta = await self._get(_FUEL_UNOBSERVED_PATH, lane="fuel_unobserved")
        return data

    async def status(self) -> dict[str, Any]:
        """Valkey 연결과 데이터셋별 적재·신선도. data = ``{store, datasets}``."""
        data, _meta = await self._get(_STATUS_PATH)
        return data
