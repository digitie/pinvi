"""Pinvi가 소비하는 Map 조사 접수 계약과 프로필 간 공개 범위를 고정한다."""

import json
from pathlib import Path
from typing import Any

_ROOT = Path(__file__).resolve().parents[1] / "contract"
_PATH = "/v1/service/features/{feature_id}/ai-research"


def _spec(profile: str) -> dict[str, Any]:
    value = json.loads((_ROOT / f"kor-travel-map-openapi-{profile}.json").read_bytes())
    assert isinstance(value, dict)
    return value


def test_research_is_service_only_and_admin_operations_are_private() -> None:
    service, full, user = (_spec(profile) for profile in ("service", "admin", "user"))
    assert _PATH not in user["paths"]
    assert not any("/ai-research" in path for path in user["paths"])
    assert {path for path in service["paths"] if "/ai-research" in path} == {_PATH}
    assert service["paths"][_PATH] == full["paths"][_PATH]
    assert "/v1/admin/ai-research" in full["paths"]
    for name in ("ResearchResponse_ResearchTicket_", "ResearchTicket", "Meta"):
        assert service["components"]["schemas"][name] == full["components"]["schemas"][name]


def test_research_submit_is_bodyless_and_uses_the_service_header() -> None:
    spec = _spec("service")
    token = spec["components"]["securitySchemes"]["ServiceToken"]
    assert (token["type"], token["in"], token["name"]) == (
        "apiKey",
        "header",
        "X-Kor-Travel-Map-Service-Token",
    )
    path = spec["paths"][_PATH]
    assert set(path) == {"post"}
    op = path["post"]
    assert op["security"] == [{"ServiceToken": []}]
    assert "requestBody" not in op
    (parameter,) = op["parameters"]
    assert parameter["in"] == "path" and parameter["name"] == "feature_id"
    assert parameter["required"] is True
    assert parameter["schema"] == {"title": "Feature Id", "type": "string"}


def test_research_ticket_matches_the_accepted_response() -> None:
    spec = _spec("service")
    responses = spec["paths"][_PATH]["post"]["responses"]
    assert {key for key in responses if key.startswith("2")} == {"202"}
    content = responses["202"]["content"]
    assert set(content) == {"application/json"}
    assert content["application/json"]["schema"] == {
        "$ref": "#/components/schemas/ResearchResponse_ResearchTicket_"
    }
    schemas = spec["components"]["schemas"]
    envelope = schemas["ResearchResponse_ResearchTicket_"]
    assert envelope["type"] == "object"
    assert set(envelope["required"]) == {"data", "meta"}
    assert envelope["properties"] == {
        "data": {"$ref": "#/components/schemas/ResearchTicket"},
        "meta": {"$ref": "#/components/schemas/Meta"},
    }
    assert schemas["Meta"]["type"] == "object"
    ticket = schemas["ResearchTicket"]
    assert ticket["type"] == "object"
    fields = ticket["properties"]
    assert set(ticket["required"]) == set(fields) == {"feature_id", "revision", "status"}
    assert fields["feature_id"]["type"] == "string" and fields["feature_id"]["format"] == "uuid"
    assert fields["revision"]["type"] == "integer"
    assert fields["status"]["type"] == "string"
    assert set(fields["status"]["enum"]) == {"queued", "running", "completed", "failed"}
