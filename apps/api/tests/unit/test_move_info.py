"""공항 출발 수속과 버스, 항구 보강 자료, 국립공원 주차장, 남은 자리 — 짝은 번호로만 잇고 없는 값은 지어내지 않는다."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.transport import router
from app.clients.kor_travel_transport import (
    EXTRA_READ_TIMEOUT_SECONDS,
    KorTravelTransportClient,
    get_optional_kor_travel_transport_client,
)
from app.core.config import settings
from app.core.deps import get_current_user_id

AT = "2027-01-09T14:05:00+09:00"
PORT = "data_go_kr_maritime:SEA1"


class Upstream:
    def __init__(self, answers: dict[str, Any]) -> None:
        self.answers = answers
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        found = self.answers.get(request.url.path)
        if isinstance(found, Callable):  # type: ignore[arg-type]
            found = found(request)
        if isinstance(found, httpx.Response):
            return found
        return httpx.Response(404, json={}) if found is None else httpx.Response(200, json=found)


@pytest.fixture
def ask(monkeypatch: pytest.MonkeyPatch) -> Callable[..., tuple[TestClient, Upstream]]:
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_transport_enabled", True)

    def build(answers: dict[str, Any]) -> tuple[TestClient, Upstream]:
        upstream = Upstream(answers)
        http = httpx.AsyncClient(
            base_url="http://transport.test", transport=httpx.MockTransport(upstream)
        )
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_current_user_id] = lambda: "user"
        app.dependency_overrides[get_optional_kor_travel_transport_client] = lambda: (
            KorTravelTransportClient(http, service_token="t")
        )
        return TestClient(app), upstream

    return build


def _seen(**over: Any) -> dict[str, Any]:
    return {"observed_at": AT, "collected_at": AT, "is_stale": False, **over}


def test_airport_departure_is_read_shortly(ask: Any) -> None:
    client, upstream = ask(
        {
            "/v1/service/exports/airports/GMP/departure": {
                "airport_code": "GMP",
                "congestion": _seen(
                    overall_level=2,
                    overall_label="보통",
                    sections=[{"name": "체크인~신분확인", "level": 2, "label": "보통"}],
                ),
                "process_time": _seen(
                    operating=True,
                    total_seconds=1500,
                    sections=[{"name": "체크인~신분확인", "seconds": 480}],
                ),
                "departure_gates": [],
                "sources": [{"name": "공항 혼잡도"}],
            }
        }
    )
    data = client.get("/transport/airports/iata/gmp/departure").json()["data"]
    assert data["process_time"]["total_seconds"] == 1500
    assert data["congestion"]["overall_label"] == "보통"
    assert "sources" not in data
    assert upstream.requests[0].extensions["timeout"]["read"] == EXTRA_READ_TIMEOUT_SECONDS


@pytest.mark.parametrize("kind", ["departure", "buses"])
@pytest.mark.parametrize(
    ("answer", "status", "reason"),
    [
        (httpx.Response(404, json={"code": "%"}), 404, None),
        (httpx.Response(404, json={}), 503, "upstream_auth"),
        (httpx.Response(503, json={"code": "EXPORT_NO_HISTORY"}), 503, "no_history"),
        (httpx.Response(200, json={"airport_code": "GMP"}), 503, "upstream_contract"),
    ],
    ids=["없는 공항", "인증", "수집 전", "계약"],
)
def test_airport_extras_that_cannot_be_read(
    ask: Any, kind: str, answer: httpx.Response, status: int, reason: str | None
) -> None:
    if reason is None:
        code = {"departure": "AIRPORT_DEPARTURE_UNSUPPORTED", "buses": "AIRPORT_BUS_NOT_FOUND"}
        answer = httpx.Response(404, json={"code": code[kind]})
    client, _ = ask({f"/v1/service/exports/airports/GMP/{kind}": answer})
    response = client.get(f"/transport/airports/iata/GMP/{kind}")
    assert response.status_code == status
    if reason:
        assert response.json()["detail"]["details"]["reason"] == reason


def _lot(number: str, park: str) -> dict[str, Any]:
    return {
        "provider_id": number,
        "name": f"시험 {number}",
        "address": "전남 구례군",
        "capacity": 119,
        "large_spaces": 14,
        "small_spaces": None,
        "park_id": park,
        "park_name": "지리산",
        "reference_date": "2025-12-31",
    }


def test_park_lots_match_by_the_same_number_only(ask: Any) -> None:
    path = "/v1/service/exports/mobility/park-parking"
    rows = [
        _lot("1", "jirisan"),
        _lot("2", "jirisan-nambu"),
        {**_lot("3", "etc"), "name": "jirisan"},
    ]
    client, upstream = ask({path: {"items": rows, "has_more": False, "collected_at": AT}})
    data = client.get("/transport/national-parks/parking?park_id=jirisan").json()["data"]
    assert [row["provider_id"] for row in data["items"]] == ["1"]
    assert (data["park_name"], data["reference_date"]) == ("지리산", "2025-12-31")
    assert upstream.requests[0].url.params["q"] == "jirisan"
    empty = client.get("/transport/national-parks/parking?park_id=jiri").json()["data"]
    assert empty["items"] == []
    for bad in ("", "지리산", "a b"):
        assert (
            client.get("/transport/national-parks/parking", params={"park_id": bad}).status_code
            == 422
        )


def _live(number: str) -> dict[str, Any]:
    return {"provider_id": number, "name": "시험", "source": "15099883", "capacity": 50}


def _space(number: str, free: int | None, *, stale: bool = False) -> dict[str, Any]:
    return {
        "provider_id": number,
        "available_spaces": free,
        "reported_spaces": free or 0,
        "availability_collected_at": AT,
        "is_stale": stale,
    }


def _parking(ask: Any, spaces: Any, query: str = "?q=시험") -> tuple[list[Any], Upstream]:
    client, upstream = ask(
        {
            "/v1/service/exports/mobility/parking-live": {
                "items": [_live("1"), _live("2"), _live("3"), _live("4")],
                "has_more": False,
                "collected_at": AT,
            },
            "/v1/service/exports/mobility/parking-spaces": spaces,
        }
    )
    rows = client.get(f"/transport/mobility/parking-live{query}").json()["data"]["items"]
    return [
        (row["available_spaces"], bool(row["availability_collected_at"])) for row in rows
    ], upstream


def test_spaces_join_by_number_and_zero_is_unknown(ask: Any) -> None:
    spaces = {"items": [_space("1", 12), _space("2", None), _space("3", 5, stale=True)]}
    found, _ = _parking(ask, spaces)
    # 0은 시각만 남아 "모른다"가 되고, 오래됐거나 짝이 없으면 아무것도 붙지 않는다.
    assert found == [(12, True), (None, True), (None, False), (None, False)]


@pytest.mark.parametrize(
    "spaces",
    [
        httpx.Response(503, json={"code": "EXPORT_NO_HISTORY"}),
        {"items": [{"provider_id": "1"}]},
        {"items": [{**_space("1", 3), "available_spaces": "많음"}]},
    ],
)
def test_lots_stay_when_spaces_cannot_be_read(ask: Any, spaces: Any) -> None:
    found, _ = _parking(ask, spaces)
    assert found == [(None, False)] * 4


def test_spaces_are_not_read_without_a_name(ask: Any) -> None:
    _, upstream = _parking(ask, {"items": []}, query="")
    assert len(upstream.requests) == 1


def test_small_ferries_have_no_position(ask: Any) -> None:
    path = "/v1/service/exports/mobility/small-ferry"
    row = {"provider_id": "0", "name": "시험나루", "arrival_name": "건너", "distance_km": 0.4}
    client, _ = ask({path: {"items": [row], "has_more": False, "collected_at": AT}})
    data = client.get("/transport/mobility/small-ferry").json()["data"]
    assert (data["items"][0]["arrival_name"], data["items"][0]["latitude"]) == ("건너", None)


def _supplement(**over: Any) -> dict[str, Any]:
    stop = {"order": 1, "port_code": "A", "port_name": "하조_창유", "stops_forward": True}
    route = {
        "licensed_route_code": "R1",
        "licensed_route_name": "인천-이작",
        "recently_operated": True,
        "monthly": [
            {
                "month": "202612",
                "planned_sailings": 124,
                "operated_sailings": 109,
                "weather_cancellations": None,
            }
        ],
        "services": [{"name": None, "stops": [{**stop, "stops_reverse": None}]}],
    }
    data = {
        "port_key": PORT,
        "port_name": "인천",
        "routes": [route],
        "monthly": [],
        "facilities": [],
        "collected_at": {"routes": AT, "route_monthly": None, "facilities": None},
        **over,
    }
    return {"data": data, "meta": {}}


def test_ferry_supplement(ask: Any) -> None:
    path = f"/v1/service/transport/ferry-ports/{PORT}/supplement"
    client, upstream = ask({path: _supplement()})
    data = client.get("/transport/ferry-ports/supplement", params={"port_key": PORT}).json()["data"]
    assert data["routes"][0]["services"][0]["stops"][0]["port_name"] == "하조 창유"
    assert data["routes"][0]["monthly"][0]["weather_cancellations"] is None
    assert len(upstream.requests) == 1


@pytest.mark.parametrize(
    ("answer", "status"),
    [
        (httpx.Response(404, json={"detail": "Not Found"}), 404),
        (httpx.Response(503, json={"code": "TRANSIENT_DB"}), 503),
        (_supplement(port_key="data_go_kr_maritime:SEA2"), 503),
        (_supplement(routes=None), 503),
    ],
    ids=["옛 서버", "장애", "다른 항구", "계약"],
)
def test_ferry_supplement_that_cannot_be_read(ask: Any, answer: Any, status: int) -> None:
    client, _ = ask({f"/v1/service/transport/ferry-ports/{PORT}/supplement": answer})
    response = client.get("/transport/ferry-ports/supplement", params={"port_key": PORT})
    assert response.status_code == status
