"""`GET /features/in-bounds` 라우터 — 선택자 전달, 옛 `category` tombstone, overfetch·후거르기 없음 (PR-2b).

라우터 함수를 fake client로 직접 부른다(인증·DB 없이). HTTP 경로 전체는
`tests/integration/test_features_api.py`가 본다.
"""

from __future__ import annotations

from typing import Any

import pytest
from fastapi import HTTPException
from prometheus_client import REGISTRY
from structlog.testing import capture_logs as structlog_capture

from app.api.v1.features import features_in_bounds

FUEL = "06020000"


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
    assert call["exclude"] == [f"{k}:{FUEL}" for k in ("place", "event", "notice")]
    # 옛 AND 계열은 보내지 않는다.
    assert "kinds" not in call and "category" not in call


async def test_category_groups_go_to_place_selectors() -> None:
    client = _FakeClient()
    await _call(client, kinds=["event"], category_groups=["02010000", "02020000"])
    call = client.calls[0]
    assert call["match"] == ["event", "place:02010000", "place:02020000"]
    assert call["exclude"] == [f"event:{FUEL}", f"place:{FUEL}"]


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
