"""장소 조회 없이 저장 좌표로 여행 날씨를 만든다."""

import asyncio
import json
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx
import pytest

from app.schemas.place_info import SafetySign
from tests import weather_detail_fixtures as fx
from tests.integration.test_weather_detail_direct_api import _detail_client

pytestmark = pytest.mark.asyncio


async def _build_view(  # type: ignore[no-untyped-def]
    session_factory,
    *,
    pois: list[tuple[int, date, str | None, dict[str, Any]]],
    map_client: Any,
    weather_client: Any,
    safety: Any = None,
) -> dict[str, Any]:
    """`pois`: `(day_index, effective_date, feature_id, feature_snapshot)` 목록."""
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.feature_cache import feature_cache
    from app.services.trip_view_builder import build_trip_view

    feature_cache.clear()
    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)
    days_by_index = {day_index: effective_date for day_index, effective_date, _fid, _snap in pois}
    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"trip_weather_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        trip = Trip(trip_id=trip_id, owner_user_id=user_id, title="T-363 테스트 여행")
        db.add(trip)
        db.add_all(
            [
                TripDay(trip_id=trip_id, day_index=day_index, date=effective_date)
                for day_index, effective_date in days_by_index.items()
            ]
        )
        await db.flush()
        db.add_all(
            [
                TripDayPoi(
                    trip_id=trip_id,
                    day_index=day_index,
                    sort_order=f"a{i:02d}",
                    feature_id=feature_id,
                    feature_snapshot=snapshot,
                    added_by_user_id=user_id,
                    currency="KRW",
                )
                for i, (day_index, _eff, feature_id, snapshot) in enumerate(pois)
            ]
        )
        await db.commit()
        await db.refresh(trip)
        view = await build_trip_view(
            db,
            trip=trip,
            kor_travel_map_client=map_client,
            weather_detail_client=weather_client,
            safety=safety,
        )
    feature_cache.clear()
    return view


def _day(view: dict[str, Any], day_index: int) -> dict[str, Any]:
    return next(d for d in view["days"] if d["day_index"] == day_index)


@pytest.mark.parametrize("status", [200, 503, 404])
async def test_manual_and_saved_share_coordinates(session_factory: Any, status: int) -> None:
    def handle(r: httpx.Request) -> httpx.Response:
        if r.url.path.endswith("/resolve/batch"):
            assert json.loads(r.content)["coordinates"] == [{"lat": 37.5, "lon": 127.0}]
            item = (
                fx.resolve_body([fx.LOC_KMA], lat=37.5, lon=127.0)["data"]
                if status != 404
                else None
            )
            return httpx.Response(200, json={"data": {"items": [item]}})
        return httpx.Response(status, json=fx.batch_body([fx.kma_bundle()]))

    client, seen = _detail_client(handle)
    day = datetime.now(fx.KST).date()
    coords = {"lat": 37.5, "lon": 127.0}
    view = await _build_view(
        session_factory,
        pois=[
            (1, day, None, {"name": "장소", **coords}),
            (1, day, "f", {"name": "장소", "coord": coords}),
        ],
        map_client=None,
        weather_client=client,
    )
    d = _day(view, 1)
    states = d["weather_by_feature_id"]
    assert len(states) == 2 and any(key.startswith("poi:") for key in states)
    assert {r["state"] for r in states.values()} == {
        {200: "found", 503: "unavailable", 404: "no_data"}[status]
    }
    assert len(d["weather_cards"]) == int(status == 200)
    assert len(seen) == (3 if status == 404 else 2)


class _Safety:
    """정한 표시를 주는 가짜 "출발 전 확인"."""

    def __init__(self, *, broken: datetime | None = None, slow: bool = False) -> None:
        self.alerts, self.broken, self.slow = self, broken, slow
        self.visits: list[Any] = []

    def broken_since(self) -> datetime | None:
        return self.broken

    def control_sign(self, visit: Any) -> SafetySign | None:
        text = "통제 공지 있음 · 출발 전 확인"
        return SafetySign(kind="trail_control", text=text, tone="warn") if visit.day else None

    async def fire_signs(self, visits: list[Any], found: dict[str, SafetySign]) -> None:
        self.visits = visits
        found[visits[0].key] = SafetySign(kind="wildfire", text="산불위험예보 높음")
        if self.slow:
            await asyncio.sleep(30)
        raise RuntimeError("남은 것은 읽지 못함")


def _weather() -> Any:
    def handle(r: httpx.Request) -> httpx.Response:
        if r.url.path.endswith("/resolve/batch"):
            item = fx.resolve_body([fx.LOC_KMA], lat=37.5, lon=127.0)["data"]
            return httpx.Response(200, json={"data": {"items": [item]}})
        return httpx.Response(200, json=fx.batch_body([fx.kma_bundle()]))

    return _detail_client(handle)[0]


async def _safe_view(session_factory: Any, safety: _Safety, days_ahead: int = 0) -> dict[str, Any]:
    day = datetime.now(fx.KST).date() + timedelta(days=days_ahead)
    spot = {"name": "백운대", "category": "01020101", "lat": 37.5, "lon": 127.0}
    return await _build_view(
        session_factory,
        pois=[(1, day, None, spot), (1, day, None, {**spot, "name": "식당"})],
        map_client=None,
        weather_client=_weather(),
        safety=safety,
    )


@pytest.mark.parametrize("slow", [False, True])
async def test_signs_found_in_time_are_shown(session_factory: Any, slow: bool) -> None:
    """산불을 다 읽지 못했거나 도중에 실패해도 그때까지 찾은 표시와 일정은 나온다."""
    safety = _Safety(slow=slow)
    view = await _safe_view(session_factory, safety)
    first, second = _day(view, 1)["pois"]
    assert [sign["kind"] for sign in first["safety_signs"]] == ["trail_control", "wildfire"]
    assert [sign["kind"] for sign in second["safety_signs"]] == ["trail_control"]
    assert [(v.category, v.point) for v in safety.visits] == [("01020101", (127.0, 37.5))] * 2
    assert view["alert_check"] is None
    assert "강풍주의보" in str(_day(view, 1)["weather_cards"])


@pytest.mark.parametrize(("days_ahead", "told"), [(0, True), (1, True), (2, False)])
async def test_a_broken_alert_feed_is_told_once_for_the_trip(
    session_factory: Any, days_ahead: int, told: bool
) -> None:
    since = datetime(2027, 1, 1, tzinfo=UTC)
    view = await _safe_view(session_factory, _Safety(broken=since), days_ahead)
    assert "강풍주의보" not in str(_day(view, 1)["weather_cards"])
    if told:
        names = ["강풍주의보"] if days_ahead == 0 else []
        assert view["alert_check"] == {"last_success_at": since, "last_alerts": names}
    else:
        assert view["alert_check"] is None


async def test_without_safety_the_view_has_empty_signs(session_factory: Any) -> None:
    view = await _safe_view(session_factory, None)  # type: ignore[arg-type]
    assert view["alert_check"] is None
    assert [poi["safety_signs"] for poi in _day(view, 1)["pois"]] == [[], []]
