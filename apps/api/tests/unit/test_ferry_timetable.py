"""`GET /transport/ferry-ports/timetable` — 날짜 범위, 받지 못함과 장애의 구분, 화면에 줄 모양."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date, timedelta
from typing import Any

import httpx
import pytest
from fastapi import HTTPException

from app.api.v1 import transport as transport_api
from app.clients.kor_travel_transport import KorTravelTransportClient
from app.core.config import settings
from app.core.time import kst_now

KEY = "data_go_kr_maritime:SEA1"
Answer = Callable[[httpx.Request], httpx.Response]


def _body(day: str, **over: Any) -> dict[str, Any]:
    return {
        "data": {
            "port_key": KEY,
            "feature_id": "01a161cc-0000-7000-8000-0000000000a1",
            "previous_feature_ids": [],
            "port_name": "인천",
            "service_date": day,
            "status": "available",
            "collected_at": "2026-12-23T03:00:00+09:00",
            "stale": False,
            "source_name": "국내선박운항정보",
            "operation_status_basis": "timetable_only",
            "departures": [
                {
                    "departure_time": f"{day}T08:30:00+09:00",
                    "vessel_name": "예시호",
                    "destinations": [
                        {"port_name": "하조_창유", "fare_krw": None},
                        {"port_name": "홍도", "fare_krw": 46000},
                    ],
                }
            ],
            **over,
        },
        "meta": {"duration_ms": 1, "request_id": "r"},
    }


def _today(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json=_body(request.url.params["date"]))


class _Asked:
    def __init__(self, answer: Answer = _today) -> None:
        self.answer = answer
        self.requests: list[httpx.Request] = []
        http = httpx.AsyncClient(
            base_url="http://transport.test", transport=httpx.MockTransport(self._handle)
        )
        self.client = KorTravelTransportClient(http, service_token="t")

    def _handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return self.answer(request)

    async def get(self, day: date | None = None) -> Any:
        return (await transport_api.ferry_timetable("user", self.client, KEY, day)).data


@pytest.fixture(autouse=True)
def _transport_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_transport_enabled", True)


async def test_today_is_read_once_and_names_are_readable() -> None:
    asked = _Asked()
    data = await asked.get()
    assert data.service_date == kst_now().date()
    assert [(stop.port_name, stop.fare_krw) for stop in data.departures[0].destinations] == [
        ("하조 창유", None),
        ("홍도", 46000),
    ]
    assert await asked.get() == data
    assert [request.url.path for request in asked.requests] == [
        f"/v1/service/transport/ferry-ports/{KEY}/timetable"
    ]


async def test_only_seven_days_can_be_chosen() -> None:
    asked = _Asked()
    today = kst_now().date()
    assert (await asked.get(today + timedelta(days=6))).service_date == today + timedelta(days=6)
    for day in (today - timedelta(days=1), today + timedelta(days=7)):
        with pytest.raises(HTTPException) as raised:
            await asked.get(day)
        assert raised.value.status_code == 422
    assert len(asked.requests) == 1


@pytest.mark.parametrize(
    ("answer", "status"),
    [
        (lambda _: httpx.Response(404, json={"detail": "Not Found"}), 404),
        (lambda _: httpx.Response(404, json={"code": "NOT_FOUND"}), 404),
        (lambda _: httpx.Response(503, json={"code": "TRANSIENT_DB"}), 503),
        (lambda _: httpx.Response(401), 503),
        (lambda _: httpx.Response(422, json={"code": "VALIDATION_ERROR"}), 503),
        (lambda _: httpx.Response(200, json=_body("2020-01-01")), 503),
        (
            lambda request: httpx.Response(
                200, json=_body(request.url.params["date"], status="cancelled")
            ),
            503,
        ),
    ],
    ids=["옛 서버", "없는 항구", "장애", "인증", "거절", "다른 날", "모르는 상태"],
)
async def test_what_cannot_be_read_is_never_an_empty_timetable(answer: Answer, status: int) -> None:
    asked = _Asked(answer)
    for _ in range(2):  # 실패는 보관하지 않는다.
        with pytest.raises(HTTPException) as raised:
            await asked.get()
        assert raised.value.status_code == status
    assert len(asked.requests) == 2


async def test_a_disabled_transport_is_not_asked(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_transport_enabled", False)
    asked = _Asked()
    with pytest.raises(HTTPException) as raised:
        await asked.get()
    assert raised.value.detail["code"] == "TRANSPORT_EXPORT_DISABLED"  # type: ignore[index]
    assert asked.requests == []


def _with(day: str, departure: dict[str, Any], **over: Any) -> dict[str, Any]:
    body = _body(day, **over)
    body["data"]["departures"][0].update(departure)
    return body


async def test_an_older_transport_says_nothing_about_cancellations() -> None:
    data = await _Asked().get()
    boat = data.departures[0]
    assert (boat.forecast_status, boat.forecast_reason, data.forecast_collected_at) == (
        "unknown",
        None,
        None,
    )


@pytest.mark.parametrize(
    ("departure", "expected"),
    [
        (
            {"forecast_status": "not_operating", "forecast_reason": " 풍랑  주의보 "},
            ("not_operating", "풍랑 주의보"),
        ),
        ({"forecast_status": "not_operating", "forecast_reason": None}, ("not_operating", None)),
        ({"forecast_status": "not_operating", "forecast_reason": 7}, ("not_operating", None)),
        (
            {"forecast_status": "not_operating", "forecast_reason": "가" * 101},
            ("not_operating", "가" * 100),
        ),
        ({"forecast_status": "operating", "forecast_reason": "안개"}, ("operating", None)),
        ({"forecast_status": "unknown", "forecast_reason": "안개"}, ("unknown", None)),
        ({"forecast_status": "delayed", "forecast_reason": "안개"}, ("unknown", None)),
        ({"forecast_status": None}, ("unknown", None)),
        ({"forecast_status": ["not_operating"]}, ("unknown", None)),
    ],
)
async def test_only_a_known_cancellation_is_passed_on(
    departure: dict[str, Any], expected: tuple[str, str | None]
) -> None:
    asked = _Asked(
        lambda request: httpx.Response(200, json=_with(request.url.params["date"], departure))
    )
    boat = (await asked.get()).departures[0]
    assert (boat.forecast_status, boat.forecast_reason) == expected


@pytest.mark.parametrize(
    ("value", "known"),
    [
        ("2026-12-23T07:07:00+09:00", True),
        (None, False),
        ("어제", False),
        ("2026-12-23T07:07:00", False),
    ],
)
async def test_a_broken_forecast_time_does_not_hide_the_timetable(
    value: str | None, known: bool
) -> None:
    asked = _Asked(
        lambda request: httpx.Response(
            200, json=_with(request.url.params["date"], {}, forecast_collected_at=value)
        )
    )
    data = await asked.get()
    assert (data.forecast_collected_at is not None) is known
    assert data.departures


async def test_vessel_extras_and_notices_never_drop_the_timetable() -> None:
    def answer(extra: dict[str, Any], **over: Any) -> Answer:
        return lambda request: httpx.Response(
            200, json=_with(request.url.params["date"], extra, **over)
        )

    notice = {
        "title": "안내",
        "provider": "인천광역시",
        "url": "https://example.test/a",
        "checked_on": "2027-01-02",
    }
    data = await _Asked(
        answer(
            {"vehicle_capacity": 0, "booking_url": "http://booking.test"},
            notices=[notice, {**notice, "url": "javascript:alert(1)"}],
        )
    ).get()
    assert data.departures[0].vehicle_capacity == 0
    assert data.departures[0].booking_url == "http://booking.test"
    assert [row.url for row in data.notices or []] == ["https://example.test/a", None]

    odd = await _Asked(
        answer({"vehicle_capacity": "많음", "booking_url": "javascript:alert(1)"}, notices="?")
    ).get()
    assert (odd.departures[0].vehicle_capacity, odd.departures[0].booking_url) == (None, None)
    assert odd.notices is None

    old = await _Asked().get()
    assert (old.departures[0].vehicle_capacity, old.notices) == (None, None)
