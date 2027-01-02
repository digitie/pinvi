"""`GET /features/in-bounds` 라우터 — 선택자 전달, 옛 `category` tombstone, overfetch·후거르기 없음 (PR-2b).

라우터 함수를 fake client로 직접 부른다(인증·DB 없이). HTTP 경로 전체는
`tests/integration/test_features_api.py`가 본다.
"""

from __future__ import annotations

import asyncio
from typing import Any

import pytest
from fastapi import HTTPException
from prometheus_client import REGISTRY
from structlog.testing import capture_logs as structlog_capture

from app.api.v1.features import features_in_bounds
from app.clients.kor_travel_map import (
    KorTravelMapBadRequest,
    KorTravelMapFilterEchoMismatch,
    KorTravelMapRateLimited,
    KorTravelMapUnavailable,
)

FUEL = "06020000"
RESTROOM = "place:05060000"


class _FakeClient:
    def __init__(self, data: dict[str, Any] | None = None) -> None:
        self.calls: list[dict[str, Any]] = []
        self._data = data or {"items": [], "clusters": [], "cluster_unit": "individual"}

    async def features_in_bounds(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(kwargs)
        return dict(self._data)

    async def categories(self) -> dict[str, Any]:
        return {"items": []}


async def _call(client: _FakeClient, **kwargs: Any) -> Any:
    params: dict[str, Any] = {
        "kinds": None,
        "category_groups": None,
        "category": None,
        "cluster_unit": None,
        "limit": 500,
        "include_geometry": False,
        "forest": None,
    }
    params.update(kwargs)
    return await features_in_bounds(
        "user-1",
        client,  # type: ignore[arg-type]
        bbox=params.pop("bbox", "129.0,35.0,129.2,35.2"),
        zoom=params.pop("zoom", 15),
        **params,
    )


def _hits(parameter: str) -> float:
    value = REGISTRY.get_sample_value(
        "pinvi_api_removed_parameter_hits_total",
        {"route": "/features/in-bounds", "parameter": parameter},
    )
    return value or 0.0


async def test_default_request_sends_three_kinds_with_per_kind_fuel_exclude() -> None:
    client = _FakeClient()
    await _call(client)
    call = client.calls[0]
    # price는 기본에서 뺐다(2026-12-02 — Map PG 유가 feature 퇴역, 휴게소 유가는 휴게소 장소 상세).
    assert call["match"] == ["place", "event", "notice"]
    assert call["exclude"] == [*(f"{k}:{FUEL}" for k in ("place", "event", "notice")), RESTROOM]
    # 옛 AND 계열은 보내지 않는다.
    assert "kinds" not in call and "category" not in call


async def test_category_groups_go_to_place_selectors() -> None:
    client = _FakeClient()
    await _call(client, kinds=["event"], category_groups=["02010000", "02020000"])
    call = client.calls[0]
    assert call["match"] == ["event", "place:02010000", "place:02020000"]
    assert call["exclude"] == [f"event:{FUEL}", f"place:{FUEL}", RESTROOM]


async def test_route_kind_gets_its_own_fuel_exclude() -> None:
    client = _FakeClient()
    await _call(client, kinds=["route"])
    assert client.calls[0]["exclude"] == [f"route:{FUEL}"]


async def test_removed_category_parameter_is_422_and_counted() -> None:
    client = _FakeClient()
    before = _hits("category")
    with pytest.raises(HTTPException) as raised:
        await _call(client, category="06020000")
    assert raised.value.status_code == 422
    assert raised.value.detail == {
        "code": "PARAMETER_REMOVED",
        "message": "category는 category_groups로 바뀌었습니다.",
    }
    assert _hits("category") == before + 1
    assert client.calls == []  # Map을 부르지 않는다.


@pytest.mark.parametrize(
    ("kwargs", "details"),
    [
        (
            {"category_groups": ["0201"]},
            {"parameter": "category_groups", "invalid_values": ["0201"]},
        ),
        (
            {
                "kinds": ["place", "event", "notice", "price", "weather", "route", "area"],
                "category_groups": [f"0{i}010000" for i in range(1, 8)]
                + ["02020000", "03020000", "04020000"],
            },
            {"max_items": 16, "received": 17},
        ),
    ],
)
async def test_selection_validation_is_422_with_details(
    kwargs: dict[str, Any], details: dict[str, Any]
) -> None:
    client = _FakeClient()
    with pytest.raises(HTTPException) as raised:
        await _call(client, **kwargs)
    assert raised.value.status_code == 422
    assert isinstance(raised.value.detail, dict)
    assert raised.value.detail["code"] == "VALIDATION_ERROR"
    assert raised.value.detail["details"] == details
    assert client.calls == []


async def test_no_overfetch_no_post_filter_and_truncated_is_maps() -> None:
    """Map이 주유소를 술어 안에서 뺀다 — PinVi는 더 청하지도, 거르지도 않는다. truncated는 Map 값이다."""
    items = [
        {"feature_id": "f1", "kind": "place", "name": "가", "category": "01070100"},
        # Map이 돌려준 항목은 손대지 않는다 — 걸러내기는 Map 술어 몫이다.
        {"feature_id": "f2", "kind": "place", "name": "나", "category": FUEL},
    ]
    client = _FakeClient({"items": items, "clusters": [], "truncated": False})
    result = await _call(client, limit=2)
    assert client.calls[0]["max_items"] == 2
    data = result.data
    assert [item.feature_id for item in data.items] == ["f1", "f2"]
    assert data.truncated is False

    truncated = _FakeClient({"items": items[:1], "clusters": [], "truncated": True})
    assert (await _call(truncated, limit=1)).data.truncated is True
    assert truncated.calls[0]["max_items"] == 1


class _SplitClient(_FakeClient):
    """묶음 요청과 항목 요청에 다르게 답한다."""

    async def features_in_bounds(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(kwargs)
        if kwargs["zoom"] < 14:
            cluster = {"cluster_key": "11", "feature_count": 7, "lon": 129.1, "lat": 35.1}
            return {"items": [], "clusters": [cluster], "cluster_unit": "sido"}
        airport = {"feature_id": "a1", "kind": "place", "name": "공항", "category": "06050000"}
        return {"items": [airport], "clusters": [], "truncated": False}


async def test_low_zoom_counts_leave_out_stations_and_airports() -> None:
    """낮은 확대의 전체: 역은 아예 빠지고, 공항은 묶음에서 빠져 하나씩 온다."""
    client = _SplitClient()
    result = await _call(
        client,
        zoom=10,
        exclude_category_groups=["06030300", "06030200"],
        unclustered_category_groups=["06050000"],
    )
    clustered, single = client.calls
    assert clustered["zoom"] == 10
    assert {"place:06030300", "place:06030200", "place:06050000"} <= set(clustered["exclude"])
    assert single["zoom"] == 14
    assert single["match"] == ["place:06050000"]
    assert [item.feature_id for item in result.data.items] == ["a1"]
    assert [cluster.feature_count for cluster in result.data.clusters] == [7]


class _FailingSplitClient(_SplitClient):
    """둘이 함께 떠 있어야 답한다. 하나씩 보내면 시간 초과로 실패한다."""

    def __init__(
        self, *, items: Exception | None = None, clusters: Exception | None = None
    ) -> None:
        super().__init__()
        self._errors = {True: items, False: clusters}
        self._both = asyncio.Event()

    async def features_in_bounds(self, **kwargs: Any) -> dict[str, Any]:
        body = await super().features_in_bounds(**kwargs)
        if len(self.calls) == 2:
            self._both.set()
        await asyncio.wait_for(self._both.wait(), 1)
        error = self._errors[kwargs["zoom"] >= 14]
        if error is not None:
            raise error
        return body


def _low_zoom(client: _FakeClient) -> Any:
    return _call(client, zoom=10, unclustered_category_groups=["06050000"])


async def test_cluster_and_item_requests_run_together() -> None:
    result = await _low_zoom(_FailingSplitClient())
    assert [item.feature_id for item in result.data.items] == ["a1"]
    assert result.data.truncated is False


@pytest.mark.parametrize(
    "error",
    [
        KorTravelMapUnavailable("timeout"),
        KorTravelMapRateLimited("busy"),
        KorTravelMapFilterEchoMismatch("echo", sent_match=[], sent_exclude=[], received=None),
    ],
    ids=lambda error: type(error).__name__,
)
async def test_failed_item_request_keeps_the_clusters_as_truncated(error: Exception) -> None:
    result = await _low_zoom(_FailingSplitClient(items=error))
    assert [cluster.feature_count for cluster in result.data.clusters] == [7]
    assert result.data.items == []
    assert result.data.truncated is True


@pytest.mark.parametrize(
    ("client", "status_code"),
    [
        # 묶음이 실패하면 지도에 보일 것이 없다.
        (_FailingSplitClient(clusters=KorTravelMapUnavailable("timeout")), 503),
        # 잘못된 분류는 부른 쪽이 고칠 일이라 숨기지 않는다.
        (_FailingSplitClient(items=KorTravelMapBadRequest("bad")), 422),
    ],
    ids=["clusters", "bad-request"],
)
async def test_other_failures_are_errors(client: _FailingSplitClient, status_code: int) -> None:
    with pytest.raises(HTTPException) as raised:
        await _low_zoom(client)
    assert raised.value.status_code == status_code


async def test_unclustered_only_selection_skips_the_cluster_request() -> None:
    client = _SplitClient()
    result = await _call(
        client,
        zoom=10,
        category_groups=["06050000"],
        unclustered_category_groups=["06050000"],
    )
    assert [call["match"] for call in client.calls] == [["place:06050000"]]
    assert result.data.clusters == []


async def test_item_responses_are_not_split() -> None:
    """줌 12부터는 서버가 묶지 않으므로 한 번만 조회한다."""
    for zoom in (12, 15):
        client = _FakeClient()
        await _call(client, zoom=zoom, unclustered_category_groups=["06050000"])
        assert len(client.calls) == 1
        assert "place:06050000" not in client.calls[0]["exclude"]


async def test_items_over_max_items_are_trimmed_with_a_warning(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Map이 상한을 넘겨 주면(계약 위반) 남기고 잘라 truncated로 알린다 — 값싼 방어."""
    items = [
        {"feature_id": f"f{i}", "kind": "place", "name": str(i), "category": "01070100"}
        for i in range(3)
    ]
    client = _FakeClient({"items": items, "clusters": [], "truncated": False})
    with structlog_capture() as logs:
        result = await _call(client, limit=2)
    assert [item.feature_id for item in result.data.items] == ["f0", "f1"]
    assert result.data.truncated is True
    # structlog가 앞선 시험에서 stdlib logging으로 구성됐으면 capture가 아니라 caplog에 남는다 —
    # 실행 순서와 무관하게 둘 중 한 곳에 경고가 있어야 한다.
    in_structlog = any(
        entry["event"] == "features_in_bounds.trimmed_over_max_items"
        and entry["received"] == 3
        and entry["max_items"] == 2
        and entry["log_level"] == "warning"
        for entry in logs
    )
    in_stdlib = any(
        record.levelname == "WARNING"
        and "features_in_bounds.trimmed_over_max_items" in record.getMessage()
        and '"received": 3' in record.getMessage()
        for record in caplog.records
    )
    assert in_structlog or in_stdlib


async def test_geometry_request_still_clamps_items() -> None:
    client = _FakeClient()
    await _call(client, bbox="127,37.5,127.1,37.6", zoom=14, kinds=["route"], include_geometry=True)
    assert client.calls[0]["max_items"] == 200
    assert client.calls[0]["match"] == ["route"]


@pytest.mark.asyncio
async def test_official_membership_with_categories_and_duplicate_marker() -> None:
    place = {
        "name": "궁궐",
        "feature_id": "f_one",
        "kind": "place",
        "category": "01070200",
        "lon": 129.1,
        "lat": 35.1,
    }
    campaign = {
        "collection_key": "heritage-visit-campaign:royal-family-route:current",
        "title": "왕가의 길",
        "status": "included",
        "provider": "korea-heritage-agency",
    }
    tourism = {
        "collection_key": "korean-tourism-100:2025-2026",
        "title": "한국관광 100선",
        "status": "included",
        "provider": "korea-tourism-organization",
    }

    class Official(_FakeClient):
        async def public_curation_groups(self, **kwargs: Any) -> dict[str, Any]:
            if not kwargs["cursor"]:
                return {"items": [], "next_cursor": "more"}
            return {
                "items": [
                    {"feature": place, "curations": [campaign, tourism]},
                    {
                        "feature": dict(place, feature_id="f_other", category="02010100"),
                        "curations": [tourism],
                    },
                    {
                        "feature": dict(place, feature_id="f_hidden"),
                        "curations": [dict(campaign, status="excluded")],
                    },
                    {
                        "feature": dict(place, feature_id="f_old"),
                        "curations": [dict(tourism, collection_key="korean-tourism-100:2023-2024")],
                    },
                ]
            }

    client = Official({"items": [place], "clusters": []})
    official = await _call(
        client, recommendations=["campaign", "tourism100"], category_groups=["01000000"]
    )
    assert [i.feature_id for i in official.data.items] == ["f_one", "f_old"]
    assert not client.calls
    mixed = await _call(client, recommendations=["campaign", "heritage"], zoom=10)
    assert len(mixed.data.items) == 1
    assert client.calls[0]["zoom"] == 14
    assert client.calls[0]["providers"] == ["python-krheritage-api"]
    limited = await _call(client, recommendations=["tourism100"], limit=1)
    assert len(limited.data.items) == 1 and limited.data.truncated


def test_stamp_tours_are_distinct_and_require_the_official_provider() -> None:
    from app.services.map_recommendations import official_collections

    results = official_collections(
        [
            {"provider": provider, "collection_key": key, "status": "included", "title": name}
            for provider, key, name in [
                (
                    "korea-heritage-agency",
                    "heritage-visit-campaign:modern:passport-2",
                    "근대유산의 길",
                ),
                (
                    "korea-institute-of-aids-to-navigation",
                    "lighthouse-stamp-tour:beautiful-lighthouses:season-1",
                    "등대",
                ),
                (
                    "korea-arboreta-and-gardens-institute",
                    "arboretum-garden-stamp-tour:2026",
                    "정원",
                ),
                ("korea-tourism-organization", "korean-tourism-100:2013-2014", "첫 회"),
                ("other", "korean-tourism-100:2013-2014", "제외"),
            ]
        ]
    )
    assert results == {
        "passport2": ["근대유산의 길"],
        "lighthouse": ["등대"],
        "arboretum": ["정원"],
        "tourism100": ["첫 회"],
    }
