"""지도 범위는 `bbox` 하나나 네 값으로 받고, 섞이거나 빠지면 거절한다(API 규약 M6)."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.testclient import TestClient

from app.core.bbox import OptionalViewportQuery, ViewportQuery, parse_bbox
from app.core.errors import http_exception_handler, validation_exception_handler
from app.main import app as pinvi
from app.schemas.feature import BBox

EDGES = {"min_lon": "126.9", "min_lat": "37.4", "max_lon": "127.1", "max_lat": "37.6"}
PATHS = (
    "/features/in-bounds",
    "/search",
    "/transport/markers-in-bounds",
    "/weather/markers-in-bounds",
)


@pytest.fixture
def client() -> TestClient:
    app = FastAPI()
    app.add_exception_handler(HTTPException, http_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)

    @app.get("/required")
    def required(bbox: ViewportQuery) -> BBox:
        return parse_bbox(bbox)

    @app.get("/optional")
    def optional(bbox: OptionalViewportQuery) -> str | None:
        return bbox

    return TestClient(app)


def test_four_values_and_bbox_mean_the_same(client: TestClient) -> None:
    old = client.get("/required", params={"bbox": ",".join(EDGES.values())})
    new = client.get("/required", params=EDGES)
    assert old.status_code == new.status_code == 200
    assert old.json() == new.json()
    body = new.json()
    assert [body[name] for name in EDGES] == [126.9, 37.4, 127.1, 37.6]
    assert [body[name] for name in ("lng_min", "lat_min", "lng_max", "lat_max")] == [
        126.9,
        37.4,
        127.1,
        37.6,
    ]


@pytest.mark.parametrize(
    "params",
    [
        {**EDGES, "bbox": "126.9,37.4,127.1,37.6"},
        {**EDGES, "bbox": ""},
        {key: value for key, value in EDGES.items() if key != "max_lat"},
        {**EDGES, "max_lon": "nan"},
        {**EDGES, "min_lon": "128"},
    ],
)
def test_mixed_missing_or_broken_edges_are_refused(
    client: TestClient, params: dict[str, Any]
) -> None:
    response = client.get("/required", params=params)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_no_bounds_is_still_a_missing_parameter(client: TestClient) -> None:
    assert client.get("/required").status_code == 422
    assert client.get("/optional").json() is None


def test_every_map_path_documents_both_forms() -> None:
    paths = pinvi.openapi()["paths"]
    for path in PATHS:
        names = {item["name"] for item in paths[path]["get"]["parameters"]}
        assert {"bbox", *EDGES} <= names, path
