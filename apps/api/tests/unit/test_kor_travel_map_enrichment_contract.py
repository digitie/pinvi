"""Pinvi 장소 보강 쓰기의 서비스 전용 권한과 요청·응답 계약을 고정한다."""

import json
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1] / "contract"
_PATH = "/v1/service/features/{feature_id}/pinvi-enrichment"


def test_enrichment_requires_dedicated_service_scope_and_uuid() -> None:
    user = json.loads((_ROOT / "kor-travel-map-openapi-user.json").read_bytes())
    service = json.loads((_ROOT / "kor-travel-map-openapi-service.json").read_bytes())
    full = json.loads((_ROOT / "kor-travel-map-openapi-admin.json").read_bytes())
    assert _PATH not in user["paths"]
    assert service["paths"][_PATH] == full["paths"][_PATH]
    for name in ("PinviEnrichment", "PinviEnrichmentResponse", "PinviEnrichmentReceipt"):
        assert service["components"]["schemas"][name] == full["components"]["schemas"][name]
    path = service["paths"][_PATH]
    assert set(path) == {"put"}
    op = path["put"]
    assert op["security"] == [{"ServiceToken": []}]
    assert op["x-required-service-scope"] == "pinvi:enrichment:write"
    (feature,) = op["parameters"]
    assert feature["in"] == "path" and feature["name"] == "feature_id"
    assert feature["required"] is True and feature["schema"]["format"] == "uuid"


def test_enrichment_replacement_and_receipt() -> None:
    service = json.loads((_ROOT / "kor-travel-map-openapi-service.json").read_bytes())
    op = service["paths"][_PATH]["put"]
    schemas = service["components"]["schemas"]
    body = op["requestBody"]
    assert body["required"] is True
    assert body["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/PinviEnrichment"
    }
    request = schemas["PinviEnrichment"]
    assert set(request["required"]) == {"revision", "category_code", "data"}
    assert request["properties"]["revision"]["type"] == "integer"
    for field in ("category_code", "data"):
        assert {"type": "null"} in request["properties"][field]["anyOf"]

    assert op["responses"]["200"]["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/PinviEnrichmentResponse"
    }
    envelope = schemas["PinviEnrichmentResponse"]
    assert envelope["required"] == ["data"]
    assert envelope["properties"]["data"] == {"$ref": "#/components/schemas/PinviEnrichmentReceipt"}
    receipt = schemas["PinviEnrichmentReceipt"]
    assert set(receipt["required"]) == {"feature_id", "revision"}
    assert receipt["properties"]["feature_id"]["format"] == "uuid"
    assert receipt["properties"]["revision"]["type"] == "integer"
