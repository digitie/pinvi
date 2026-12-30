import json

import httpx
import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr

from app.clients import fcm
from app.core.config import settings
from app.services.push_crypto import decrypt_token, encrypt_token, token_fingerprint


def test_tokens_are_opaque(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        settings, "pinvi_push_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    first = encrypt_token("sample-device")
    assert first != encrypt_token("sample-device")
    assert decrypt_token(first) == "sample-device"
    assert token_fingerprint("sample-device") != token_fingerprint("another-device")


def test_unregistered_requires_explicit_fcm_detail() -> None:
    assert fcm.outcome(httpx.Response(404)).status == "rejected"
    response = httpx.Response(
        404,
        json={
            "error": {
                "details": [
                    {
                        "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
                        "errorCode": "UNREGISTERED",
                    }
                ]
            }
        },
    )
    assert fcm.outcome(response).status == "unregistered"
    assert fcm.outcome(httpx.Response(429)).retry_after == 60
    assert fcm.outcome(httpx.Response(503, headers={"Retry-After": "150"})).retry_after == 150


@pytest.mark.asyncio
async def test_direct_send_renews_once_and_preserves_utf8(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []

    def handle(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.host)
        if str(request.url) == fcm.OAUTH:
            return httpx.Response(200, json={"access_token": "fake", "expires_in": 3600})
        assert request.url.host == "fcm.googleapis.com"
        assert json.loads(request.content)["message"]["notification"]["title"] == "🌧️ 오후 비"
        return httpx.Response(
            401 if len(calls) == 2 else 200, json={"name": "projects/test/messages/123"}
        )

    monkeypatch.setattr(fcm, "_assertion", lambda: "fake")
    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as http:
        client = fcm.FCMClient(http)
        assert (await client.send({"notification": {"title": "🌧️ 오후 비"}})).status == "accepted"
        assert (await client.send({"data": {"text": "눈" * 1400}})).status == "oversize"
    assert len(calls) == 4


def test_retry_expiry_and_ambiguous_result() -> None:
    from datetime import UTC, datetime, timedelta

    from app.models.travel_notification import PushDelivery
    from app.services.push_outbox import finish

    now = datetime.now(UTC)
    row = PushDelivery(attempts=1)
    finish(row, fcm.DeliveryResult("retry", 150), now, now + timedelta(hours=1))
    assert row.status == "pending" and row.next_attempt_at == now + timedelta(seconds=150)
    finish(row, fcm.DeliveryResult("retry", 150), now, now + timedelta(minutes=1))
    assert row.status == "expired"
    finish(row, fcm.DeliveryResult("unknown"), now, now + timedelta(hours=1))
    assert row.status == "unknown"
    row.attempts = 5
    finish(row, fcm.DeliveryResult("retry"), now, now + timedelta(hours=1))
    assert row.status == "failed"


@pytest.mark.parametrize("days", [1, 2, 7])
def test_trip_departure_one_summary_per_day(days: int) -> None:
    from datetime import date, timedelta
    from uuid import uuid4

    from app.models.travel_notification import TravelNotificationPreference
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.services.push_planner import scheduled

    today = date(2026, 12, 28)
    trip = Trip(trip_id=uuid4(), title="해돋이", start_date=today + timedelta(days=days))
    pref = TravelNotificationPreference(departure_days=[1, 2, 7], daily=True)
    result = scheduled(trip, [TripDay(day_index=1)], pref, today)
    assert len(result) == 1 and result[0].kind == "departure_brief"
    assert result[0].target == trip.start_date
    trip.status = "archived"
    assert not scheduled(trip, [TripDay(day_index=1)], pref, today)


def test_weather_push_highlights_late_rain_and_counts_places_once() -> None:
    from datetime import date

    from app.schemas.place_weather_brief import Period, PlaceWeather, PlaceWeatherBrief
    from app.services.place_weather_brief import render_push_weather

    sun = Period(label="맑음", icon="sun", precipitation_probability=0, temperature_c=2)
    rain = Period(label="15:00 비", icon="rain", precipitation_probability=80, temperature_c=5)
    places = [
        PlaceWeather(name=name, times=[], morning=sun) for name in ["강구항", "산", "공원", "시장"]
    ]
    places[0].times = ["09:00"]
    places[2].afternoon = places[3].afternoon = rain
    brief = PlaceWeatherBrief(date=date(2027, 1, 5), places=places)
    title, body, expanded = render_push_weather(
        brief, "내일 출발 · 01.05 날씨", trip_title="겨울 여행"
    )
    assert title == "내일 오후 비 · 공원"
    assert body == "🌧️ 강수 확률 80% · 15:00 5°"
    assert expanded and expanded.splitlines() == [
        "1월 5일 (화) · 겨울 여행",
        "",
        "강구항 · 09:00",
        "오전 ☀️ 2° 0%  ·  오후 미제공",
        "공원",
        "오전 ☀️ 2° 0%  ·  오후 15:00 🌧️ 5° 80%",
        "시장",
        "오전 ☀️ 2° 0%  ·  오후 15:00 🌧️ 5° 80%",
        "외 1곳은 앱에서 확인하세요.",
    ]
    places[2].morning = Period(
        label="눈", icon="snow", precipitation_probability=None, temperature_c=0
    )
    assert render_push_weather(brief, "오늘 · 여행")[:2] == (
        "오늘 오후 비 · 공원",
        "🌧️ 강수 확률 80% · 15:00 5°",
    )
    # 장소와 시각이 다른 비·눈을 한 위치의 현상으로 합치지 않는다.
    places[2].afternoon = None
    assert render_push_weather(brief, "오늘 · 여행")[:2] == (
        "오늘 오후 비 · 시장",
        "🌧️ 강수 확률 80% · 15:00 5°",
    )


@pytest.mark.parametrize("lead", ["출발 7일 전", "출발 2일 전", "내일", "오늘"])
def test_push_precipitation_and_temperature_are_local_to_one_period(lead: str) -> None:
    from datetime import date

    from app.schemas.place_weather_brief import Period, PlaceWeather, PlaceWeatherBrief
    from app.services.place_weather_brief import render_push_weather

    snow = Period(label="눈", icon="snow", precipitation_probability=60, temperature_c=-1)
    sun = Period(label="맑음", icon="sun", precipitation_probability=0, temperature_c=-5)
    place = PlaceWeather(name="청송 얼음골", times=[], morning=sun, afternoon=snow)
    brief = PlaceWeatherBrief(date=date(2027, 1, 1), places=[place])
    expected = "1/1 출발일" if lead.startswith("출발 ") else lead
    assert render_push_weather(brief, lead, trip_title="새해여행") == (
        f"{expected} 오후 눈 · 청송 얼음골",
        "🌨️ 강수 확률 60% · 오후 -1°",
        "1월 1일 (금) · 새해여행\n\n청송 얼음골\n오전 ☀️ -5° 0%  ·  오후 🌨️ -1° 60%",
    )
    snow.temperature_c = 0
    snow.precipitation_probability = None
    assert render_push_weather(brief, lead)[1] == "🌨️ 오후 0°"


def test_weather_push_daily_and_unavailable() -> None:
    from datetime import date

    from app.schemas.place_weather_brief import Period, PlaceWeather, PlaceWeatherBrief
    from app.services.place_weather_brief import render_push_weather

    brief = PlaceWeatherBrief(date=date(2027, 1, 5), places=[])
    assert render_push_weather(brief, "오늘")[2] is None
    brief.places.append(PlaceWeather(name="항구", times=[]))
    assert render_push_weather(brief, "오늘")[:2] == (
        "오늘 예보 미제공 · 항구",
        "아직 확인된 날씨가 없어요.",
    )
    brief.places[0].daily = Period(
        label="흐림", icon="cloud", precipitation_probability=None, temperature_c=None
    )
    assert render_push_weather(brief, "오늘")[1] == "하루 ☁️"
    chance = Period(
        label="16:00 흐림", icon="cloud", precipitation_probability=70, temperature_c=None
    )
    brief.places.append(PlaceWeather(name="시장", times=[], afternoon=chance))
    assert render_push_weather(brief, "오늘")[:2] == (
        "오늘 날씨 · 시장",
        "오전 미제공  ·  오후 16:00 ☁️ 70%",
    )


@pytest.mark.parametrize("kind", ["daily", "departure_brief"])
def test_weather_expansion_is_device_private_and_optional(
    monkeypatch: pytest.MonkeyPatch, kind: str
) -> None:
    from datetime import UTC, datetime, timedelta
    from uuid import uuid4

    from app.models.travel_notification import PushInstallation, TravelNotificationOccurrence
    from app.services import push_outbox

    monkeypatch.setattr(push_outbox, "decrypt_token", lambda _: "device")
    now = datetime.now(UTC)
    event = TravelNotificationOccurrence(
        id=uuid4(),
        kind=kind,
        trip_id=uuid4(),
        day_index=1,
        target_date=now.date(),
        expires_at=now + timedelta(hours=1),
        payload={
            "title": "오늘 · 오후 비 예보",
            "body": "강구항에 비 예보",
            "weather_expanded": "강구항 · 시간 미정\n오후 🌧️ 비",
        },
    )
    device = PushInstallation(preview=True)
    message = push_outbox.message_for(event, device, now)
    assert message["notification"]["body"] == event.payload["body"]
    assert message["android"]["notification"]["body"] == (
        event.payload["body"] + "\n" + event.payload["weather_expanded"]
    )
    assert "weather_expanded" not in message["data"]
    assert message["android"]["notification"]["visibility"] == "PRIVATE"
    device.preview = False
    hidden = push_outbox.message_for(event, device, now)
    assert hidden["notification"] == {
        "title": "Pinvi 여행 알림",
        "body": "새로운 소식이 있어요. 앱에서 확인하세요.",
    }
    assert set(hidden["data"]) == {"v", "kind", "trip_id", "event_id", "date", "day_index"}
    assert "강구항" not in json.dumps(hidden, ensure_ascii=False)
    device.preview = True
    event.payload["weather_expanded"] = "눈" * 1400
    fallback = push_outbox.message_for(event, device, now)
    assert "weather_expanded" not in fallback["data"]
    del event.payload["weather_expanded"]
    assert fallback == push_outbox.message_for(event, device, now)


@pytest.mark.parametrize(
    "name",
    [
        "010-1234-5678",
        "me@example.org",
        "http://example.org",
        "www.example.org",
        "\uff10\uff11\uff10 \uff11\uff12\uff13\uff14 \uff15\uff16\uff17\uff18",
    ],
)
def test_weather_preview_does_not_forward_contacts_or_links(name: str) -> None:
    from datetime import date

    from app.schemas.place_weather_brief import PlaceWeather, PlaceWeatherBrief
    from app.services.place_weather_brief import render_push_weather

    brief = PlaceWeatherBrief(date=date(2027, 1, 1), places=[PlaceWeather(name=name, times=[])])
    title, _, details = render_push_weather(brief, "내일 · " + name, trip_title=name)
    assert title == "내일 예보 미제공 · 방문지"
    assert details and "1월 1일 (금) · 1곳" in details and name not in details
    brief.places.clear()
    assert render_push_weather(brief, "내일 · " + name)[0] == "내일 날씨"


def test_different_precipitation_types_keep_distinct_labels_in_expanded_text() -> None:
    from datetime import date

    from app.schemas.place_weather_brief import Period, PlaceWeather, PlaceWeatherBrief
    from app.services.place_weather_brief import render_push_weather

    snow = Period(label="15:00 눈", icon="snow", precipitation_probability=60, temperature_c=0)
    mixed = snow.model_copy(update={"label": "15:00 비/눈", "icon": "sleet"})
    shower = snow.model_copy(update={"label": "15:00 소나기", "icon": "rain"})
    brief = PlaceWeatherBrief(
        date=date(2027, 1, 5),
        places=[
            PlaceWeather(name=name, times=[], afternoon=period)
            for name, period in (("산", snow), ("광장", mixed), ("공원", shower))
        ],
    )
    title, _, expanded = render_push_weather(brief, "출발 7일 전 · 01.05 날씨")
    assert title == "1/5 출발일 오후 눈 · 산"
    assert expanded and "🌨️ 0° 60%" in expanded
    assert "🌨️ 비/눈 0° 60%" in expanded
    assert "🌧️ 소나기 0° 60%" in expanded


def test_push_alert_redacts_trip_label_without_removing_official_time() -> None:
    from datetime import UTC, datetime

    from app.clients.weather_alert_events import ScopedAlertEvent
    from app.services.push_planner import _push_alert_message
    from app.services.telegram_weather import alert_message

    stamp = datetime(2026, 12, 30, 5, 20, tzinfo=UTC)
    event = ScopedAlertEvent(
        event_id="test",
        announcement_id="notice",
        area_code="area",
        area_name="청송",
        warning_name="대설",
        stress_name="주의보",
        action="issued",
        issued_at=stamp,
        starts_at=None,
        ends_at=None,
        all_ends_at=None,
        correlation_status="unresolved",
        first_seen_at=stamp,
        scope_status="verified",
        bjd_prefixes=[],
    )
    assert _push_alert_message("새해여행", event) == alert_message("새해여행", event)
    for label in ("문의 010-0000-0000", "https://example.test", "test@example.test"):
        text = _push_alert_message(label, event)
        assert label not in text
        assert text == alert_message("여행", event)
        assert "청송 · 대설 주의보" in text
        assert "12/30 14:20 KST" in text
