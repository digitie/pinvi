"""offset 없는 시각은 거절하고, 웹과 모바일이 보내는 모양은 받는다(API 규약 M7)."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from pydantic import BaseModel, ValidationError

from app.schemas.admin import AdminPoiCreateRequest, AdminSecurityIncidentCreateRequest
from app.schemas.mcp import AdminMcpTokenIssueRequest, McpTokenIssueRequest
from app.schemas.poi import PoiCreate, PoiUpdate

_POI: dict[str, Any] = {"day_index": 1, "sort_order": "0100"}
CASES: list[tuple[type[BaseModel], str, dict[str, Any]]] = [
    (PoiCreate, "planned_arrival_at", _POI),
    (PoiUpdate, "planned_departure_at", {}),
    (
        AdminPoiCreateRequest,
        "planned_arrival_at",
        {**_POI, "trip_id": uuid.UUID(int=1), "access_reason": "r"},
    ),
    (McpTokenIssueRequest, "expires_at", {"name": "n"}),
    (
        AdminMcpTokenIssueRequest,
        "expires_at",
        {"name": "n", "user_id": uuid.UUID(int=1), "access_reason": "r"},
    ),
    (
        AdminSecurityIncidentCreateRequest,
        "detected_at",
        {"incident_type": "t", "severity": "low", "summary": "s", "access_reason": "r"},
    ),
]


@pytest.mark.parametrize(("model", "field", "base"), CASES)
def test_an_instant_needs_its_offset(
    model: type[BaseModel], field: str, base: dict[str, Any]
) -> None:
    for sent in ("2099-06-01T00:00:00.000Z", "2099-06-01T09:00:00+09:00"):
        value = getattr(model.model_validate({**base, field: sent}), field)
        assert value.utcoffset() is not None
    with pytest.raises(ValidationError) as caught:
        model.model_validate({**base, field: "2099-06-01T09:00:00"})
    assert [error["type"] for error in caught.value.errors()] == ["timezone_aware"]
