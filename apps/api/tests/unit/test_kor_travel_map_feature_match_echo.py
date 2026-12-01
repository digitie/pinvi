"""in-bounds 선택자 echo fail closed + Map 422 `details` 전달 (Map ADR-134, PinVi PR-2b).

실제 client 해석 경로(`httpx.MockTransport` → `_send` → `_payload` → echo 대조)를 지나서 본다. echo 모양
(`FeatureMatchMeta = {match: [str], exclude: [str]}`)은 Map `feat/feature-match-selectors`(#1593) OpenAPI 기준이고,
vendored 스냅샷은 PR-2a 재vendor 뒤에 이 모양을 담는다(`test_kor_travel_map_contract.py`가 그때 고정한다).
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from typing import Any

import httpx
import pytest
from fastapi import HTTPException

from app.api.v1.features import _map_kor_travel_map_errors
from app.clients.kor_travel_map import (
    KorTravelMapBadRequest,
    KorTravelMapClient,
    KorTravelMapContractError,
    KorTravelMapFilterEchoMismatch,
)

Handler = Callable[[httpx.Request], httpx.Response]

_MATCH = ["place", "event", "place:02010000"]
_EXCLUDE = ["place:06020000", "event:06020000"]


def _client(handler: Handler) -> KorTravelMapClient:
    http = httpx.AsyncClient(
        base_url="http://kor_travel_map.test", transport=httpx.MockTransport(handler)
    )
    return KorTravelMapClient(http, max_attempts=1, backoff_base_seconds=0.0)


def _respond(meta: dict[str, Any]) -> Handler:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"data": {"items": [], "clusters": []}, "meta": meta})

    return handler


async def _in_bounds(client: KorTravelMapClient) -> dict[str, Any]:
    return await client.features_in_bounds(
        min_lon=126.9,
        min_lat=37.4,
        max_lon=127.1,
        max_lat=37.6,
        zoom=14,
        match=_MATCH,
        exclude=_EXCLUDE,
    )


# Map은 중복 제거·코드포인트 순으로 정렬해 되돌린다 — 순서만 다른 echo는 같은 집합이다.
_GOOD_ECHO = {"match": sorted(_MATCH), "exclude": sorted(_EXCLUDE)}


async def test_echo_with_same_selector_sets_in_another_order_passes() -> None:
    client = _client(_respond({"feature_match": _GOOD_ECHO}))
    try:
        assert await _in_bounds(client) == {"items": [], "clusters": []}
    finally:
        await client.aclose()


@pytest.mark.parametrize(
    "meta",
    [
        pytest.param({}, id="echo-missing"),
        pytest.param({"feature_match": None}, id="echo-null"),
        pytest.param({"feature_match": "place"}, id="echo-string"),
        pytest.param({"feature_match": {"match": "place", "exclude": []}}, id="match-not-list"),
        pytest.param(
            {"feature_match": {"match": [*_MATCH[:2], 1], "exclude": _EXCLUDE}},
            id="non-string-item",
        ),
        pytest.param({"feature_match": {"match": _MATCH}}, id="exclude-key-missing"),
        pytest.param(
            {"feature_match": {"match": ["place"], "exclude": _EXCLUDE}}, id="match-set-differs"
        ),
        pytest.param({"feature_match": {"match": _MATCH, "exclude": []}}, id="exclude-set-differs"),
    ],
)
async def test_missing_or_mismatched_echo_fails_closed_as_503_with_its_own_code(
    meta: dict[str, Any], caplog: pytest.LogCaptureFixture
) -> None:
    client = _client(_respond(meta))
    try:
        with caplog.at_level(logging.ERROR, logger="app.clients.kor_travel_map"):
            with pytest.raises(KorTravelMapFilterEchoMismatch) as raised:
                await _in_bounds(client)
    finally:
        await client.aclose()
    # 계약 위반의 하위 — 장애(KorTravelMapUnavailable)가 아니다.
    assert isinstance(raised.value, KorTravelMapContractError)
    record = next(r for r in caplog.records if "feature_filter_unverified" in r.getMessage())
    assert record.levelno == logging.ERROR
    assert "FeatureFilterEchoMismatch" in record.getMessage()
    assert "place:02010000" in record.getMessage()  # 보낸 선택자를 남긴다.

    # 라우터 변환: 500이 아니라 503, 장애(`FEATURE_SERVICE_UNAVAILABLE`)와 구분되는 code.
    with pytest.raises(HTTPException) as http_error:
        with _map_kor_travel_map_errors(forward_details=True):
            raise raised.value
    assert http_error.value.status_code == 503
    assert isinstance(http_error.value.detail, dict)
    assert http_error.value.detail["code"] == "FEATURE_FILTER_UNVERIFIED"


async def test_repeated_echo_mismatch_does_not_open_the_viewport_circuit() -> None:
    """echo 검사는 `_send`가 돌아온 뒤라 회로가 이미 성공으로 셌다 — 불일치를 회로 실패로 세지 않는다."""
    sent = 0
    meta: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        return httpx.Response(200, json={"data": {"items": []}, "meta": meta})

    client = _client(handler)
    try:
        for _ in range(10):
            with pytest.raises(KorTravelMapFilterEchoMismatch):
                await _in_bounds(client)
        # 회로가 열렸다면 여기서 CIRCUIT_OPEN(KorTravelMapUnavailable)이 나고 Map에 닿지 않는다.
        meta["feature_match"] = _GOOD_ECHO
        await _in_bounds(client)
    finally:
        await client.aclose()
    assert sent == 11


@pytest.mark.parametrize("match", [None, [], ()])
async def test_in_bounds_requires_a_non_empty_match(match: Any) -> None:
    """`match`가 없으면 echo 검사를 건너뛸 길이 생긴다 — 호출 전에 막는다(Map을 부르지 않는다)."""
    sent: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return httpx.Response(200, json={"data": {"items": []}, "meta": {}})

    client = _client(handler)
    try:
        with pytest.raises(ValueError, match="match"):
            await client.features_in_bounds(
                min_lon=126.9, min_lat=37.4, max_lon=127.1, max_lat=37.6, match=match
            )
    finally:
        await client.aclose()
    assert sent == []


async def test_map_422_details_reach_the_pinvi_422_body() -> None:
    problem = {
        "type": "about:blank",
        "title": "Unprocessable Entity",
        "status": 422,
        "code": "VALIDATION_ERROR",
        "details": {"unknown_categories": ["02019900"]},
    }

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            422, json=problem, headers={"content-type": "application/problem+json"}
        )

    client = _client(handler)
    try:
        with pytest.raises(KorTravelMapBadRequest) as raised:
            await _in_bounds(client)
    finally:
        await client.aclose()
    assert raised.value.code == "VALIDATION_ERROR"
    assert raised.value.details == {"unknown_categories": ["02019900"]}

    with pytest.raises(HTTPException) as forwarded:
        with _map_kor_travel_map_errors(forward_details=True):
            raise raised.value
    assert forwarded.value.status_code == 422
    assert forwarded.value.detail == {
        "code": "VALIDATION_ERROR",
        "message": "잘못된 feature 요청입니다.",
        "details": {"unknown_categories": ["02019900"]},
    }
    # 다른 경로(기본)는 Map 내부 details를 싣지 않는다.
    with pytest.raises(HTTPException) as plain:
        with _map_kor_travel_map_errors():
            raise raised.value
    assert isinstance(plain.value.detail, dict)
    assert "details" not in plain.value.detail


async def test_forwarded_map_422_details_keep_only_selector_keys() -> None:
    """선택자 검증 키만 옮긴다 — Map 내부 파라미터 이름·되돌린 입력 같은 키는 PinVi 본문에 싣지 않는다."""
    details = {
        "unknown_kinds": ["bogus"],
        "parameter": "match",
        "max_length": 25,
        "errors": [{"loc": ["query", "kind"], "input": "place"}],
        "conflicting_parameters": ["kind", "match"],
        "echo": ["place:02019900"],
    }
    with pytest.raises(HTTPException) as forwarded:
        with _map_kor_travel_map_errors(forward_details=True):
            raise KorTravelMapBadRequest(
                "kor-travel-map 422", code="VALIDATION_ERROR", details=details
            )
    assert isinstance(forwarded.value.detail, dict)
    assert forwarded.value.detail["details"] == {
        "unknown_kinds": ["bogus"],
        "parameter": "match",
        "max_length": 25,
    }

    with pytest.raises(HTTPException) as nothing_left:
        with _map_kor_travel_map_errors(forward_details=True):
            raise KorTravelMapBadRequest(
                "kor-travel-map 422", code="VALIDATION_ERROR", details={"errors": []}
            )
    assert isinstance(nothing_left.value.detail, dict)
    assert "details" not in nothing_left.value.detail
