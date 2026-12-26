import os

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.transport import router
from app.clients.kor_travel_transport import (
    KorTravelTransportClient,
    get_optional_kor_travel_transport_client,
)
from app.core.deps import get_current_user_id
from app.schemas.feature import PlaceDetailCard
from app.services.feature_detail import build_detail_card


def api(upstream):
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_current_user_id] = lambda: "test"
    app.dependency_overrides[get_optional_kor_travel_transport_client] = lambda: upstream
    return TestClient(app)


def test_ev():
    def upstream(request):
        assert request.url.path == "/v1/service/exports/mobility/ev"
        assert dict(request.url.params) == {"q": "서울", "limit": "1", "offset": "2"}
        return httpx.Response(
            200,
            json=dict(
                items=[
                    dict(
                        provider_id="1",
                        name="서울",
                        total=1,
                        available=0,
                        chargers=[dict(id="1", status="3", raw="hidden")],
                    )
                ],
                has_more=True,
                collected_at="2026-12-20T02:00:00Z",
            ),
        )

    http = httpx.AsyncClient(
        transport=httpx.MockTransport(upstream), base_url="https://example.org"
    )
    with api(KorTravelTransportClient(http, service_token="test")) as client:
        data = client.get("/transport/mobility/ev?q=서울&limit=1&offset=2").json()["data"]
        assert data["dataset"] == "ev" and data["has_more"]
        assert data["items"][0]["available"] == 0
        assert "raw" not in data["items"][0]["chargers"][0]
        assert client.get("/transport/mobility/ev?limit=501").status_code == 422
        assert client.get("/transport/mobility/specs").status_code == 422
    with api(None) as client:
        assert client.get("/transport/mobility/ev").status_code == 404


def test_shelter_card():
    card = build_detail_card(
        dict(
            feature_id="1",
            kind="place",
            name="태인",
            category="06040101",
            detail=dict(
                place_kind="drowsy_shelter",
                facility_info=dict(facility_type="rest_area", parking_spaces=0, has_toilet=False),
            ),
        )
    )
    assert isinstance(card, PlaceDetailCard)
    assert card.facility_type == "rest_area" and card.shelter
    assert card.shelter.parking_spaces == 0 and card.shelter.has_toilet is False
    assert not card.rest_area_insights_available


@pytest.mark.skipif(not os.getenv("PINVI_TEST_MOBILITY_PORT"), reason="로컬 transport 수집본 필요")
def test_local_export():
    port = int(os.environ["PINVI_TEST_MOBILITY_PORT"])
    http = httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}", trust_env=False)
    with api(KorTravelTransportClient(http, service_token="test")) as client:
        for dataset, count in (("parking", 500), ("shelters", 253)):
            res = client.get(f"/transport/mobility/{dataset}?limit=500")
            assert res.status_code == 200
            data = res.json()["data"]
            assert len(data["items"]) == count
            assert data["has_more"] == (dataset == "parking")
            if dataset == "shelters":
                assert all(i["facility_type"] == "rest_area" for i in data["items"])


def test_parking_and_legacy_service_area():
    place = dict(feature_id="1", kind="place", name="주차장")
    card = build_detail_card(
        {
            **place,
            "detail": dict(
                place_kind="parking", facility_info=dict(prkcmprt=0, parkingchrge_info="무료")
            ),
        }
    )
    assert isinstance(card, PlaceDetailCard) and card.parking_lot
    assert card.parking_lot.capacity == 0 and card.parking_lot.fee == "무료"
    area = build_detail_card({**place, "detail": {"place_kind": "rest_area"}})
    assert isinstance(area, PlaceDetailCard) and area.facility_type == "service_area"


def test_bad_export_is_hidden():
    def upstream(request):
        return httpx.Response(200, json={"items": [{"raw": "hidden"}]})

    http = httpx.AsyncClient(
        transport=httpx.MockTransport(upstream), base_url="https://example.org"
    )
    with api(KorTravelTransportClient(http, service_token="test")) as client:
        res = client.get("/transport/mobility/parking-live")
        assert res.status_code == 503 and "hidden" not in res.text
