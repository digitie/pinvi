"""장소 날씨 상세 — kor-travel-weather service 표면 직접(ADR-086) 라우트·관리자 전환.

- `GET /trips/{trip_id}/pois/{poi_id}/weather/detail`: token 없음 → 404 `WEATHER_DETAIL_DISABLED`(화면은 기본 카드), 있음 →
  weather 직접(기본 카드 경로·Map은 부르지 않는다), weather 503 → 503 `WEATHER_DETAIL_UNAVAILABLE` + `Retry-After`.
- 기본 카드 `GET .../weather`는 token이 있어도 지금 소스(Map·공개 weather)를 그대로 읽는다 — 상세 client를 부르지 않는다.
- `GET /admin/features/{id}/weather-values`: token이 있으면 weather 직접, 없으면 기존 경로(기존 시험 파일들이 덮는다).
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

from app.clients.kor_travel_map_admin import get_kor_travel_map_admin_client
from app.clients.kor_travel_weather import get_optional_kor_travel_weather_client
from app.clients.kor_travel_weather_detail import (
    SERVICE_TOKEN_HEADER,
    KorTravelWeatherDetailClient,
    get_optional_kor_travel_weather_detail_client,
)
from app.core.time import KST
from app.main import app
from app.services.weather_resolve_worker import get_weather_resolve_worker
from tests import weather_detail_fixtures as fx
from tests.integration.test_admin_features_weather_cutover import _FakeAdminClient
from tests.integration.test_features_weather_cutover import (
    _background_clients,
    _close_background_resolvers,  # noqa: F401 — autouse fixture: worker 정리
    _FakeWeatherClient,
)
from tests.integration.test_pois_reorder import _make_trip

pytestmark = pytest.mark.asyncio

_LAT, _LON = 37.5665, 126.978
_BATCH = "/v1/service/weather/locations/batch"
_RESOLVE = "/v1/service/weather/resolve"

Handler = Callable[[httpx.Request], httpx.Response]


def _default_handler(request: httpx.Request) -> httpx.Response:
    if request.url.path == _RESOLVE:
        return httpx.Response(200, json=fx.resolve_body())
    return httpx.Response(200, json=fx.batch_body([fx.kma_bundle()], [fx.LOC_AIR]))


def _detail_client(handler: Handler = _default_handler) -> tuple[Any, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    http = httpx.AsyncClient(base_url="http://weather.test", transport=httpx.MockTransport(record))
    return KorTravelWeatherDetailClient(http, service_token=fx.TOKEN), seen


def _install(detail_client: Any, weather_client: Any = None) -> None:
    app.dependency_overrides[get_optional_kor_travel_weather_detail_client] = lambda: detail_client
    app.dependency_overrides[get_optional_kor_travel_weather_client] = lambda: weather_client
    if weather_client is not None:
        _background_clients.append(weather_client)


def _clear() -> None:
    app.dependency_overrides.pop(get_optional_kor_travel_weather_detail_client, None)
    app.dependency_overrides.pop(get_optional_kor_travel_weather_client, None)
    app.dependency_overrides.pop(get_kor_travel_map_admin_client, None)


async def _poi(client: Any, cookies: Any, **body: Any) -> tuple[str, dict[str, Any]]:
    trip_id = await _make_trip(client, cookies)
    resp = await client.post(
        f"/trips/{trip_id}/pois",
        json={
            "day_index": 1,
            "sort_order": "a0",
            "feature_id": "f_detail",
            "feature_snapshot": {"name": "시청", "coord": {"lon": _LON, "lat": _LAT}},
            **body,
        },
        cookies=cookies,
    )
    assert resp.status_code == 201, resp.text
    return trip_id, resp.json()["data"]


async def test_detail_is_404_disabled_without_token(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    cookies = auth_cookies(verified_user[0])
    trip_id, poi = await _poi(client, cookies)
    _install(None)
    try:
        resp = await client.get(
            f"/trips/{trip_id}/pois/{poi['attachment_id']}/weather/detail", cookies=cookies
        )
    finally:
        _clear()
    assert resp.status_code == 404
    assert resp.json()["error"]["code"] == "WEATHER_DETAIL_DISABLED"


async def test_detail_reads_weather_direct_and_basic_card_keeps_its_source(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    cookies = auth_cookies(verified_user[0])
    trip_id, poi = await _poi(client, cookies)
    detail, seen = _detail_client()
    basic = _FakeWeatherClient()
    _install(detail, basic)
    base = f"/trips/{trip_id}/pois/{poi['attachment_id']}"
    try:
        resp = await client.get(f"{base}/weather/detail", cookies=cookies)
        after_detail = len(seen)
        # 상세는 기본 카드 소스(공개 weather·Map)를 부르지 않는다 — 기본 카드를 부르기 **전에** 본다(기본 카드의 캐시
        # 미스는 배경 해석으로 basic.resolve를 부른다. CI shard 4가 그 호출을 상세 탓으로 잘못 셌다).
        basic_calls_after_detail = {name: list(calls) for name, calls in basic.calls.items()}
        basic_resp = await client.get(f"{base}/weather", cookies=cookies)
    finally:
        _clear()
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["feature_id"] == "f_detail"
    assert data["asof"] is None
    styles = {m["forecast_style"] for m in data["metrics"]}
    assert {"observed", "ultra_short", "short", "advisory"} <= styles
    assert [r.url.path for r in seen] == [_RESOLVE, _BATCH]
    assert all(r.headers[SERVICE_TOKEN_HEADER] == fx.TOKEN for r in seen)
    assert (seen[0].url.params["lat"], seen[0].url.params["lon"]) == (str(_LAT), str(_LON))
    assert basic_calls_after_detail == {"resolve": [], "latest": [], "forecast": []}
    # 기본 카드는 token이 있어도 상세 client를 부르지 않는다(ADR-086 — 늘 보이는 기본 화면은 그대로).
    assert basic_resp.status_code == 200, basic_resp.text
    assert len(seen) == after_detail


async def test_detail_with_past_date_reads_that_day_summary(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    cookies = auth_cookies(verified_user[0])
    trip_id, poi = await _poi(client, cookies)
    yesterday = datetime.now(KST).date() - timedelta(days=1)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == _RESOLVE:
            return httpx.Response(200, json=fx.resolve_body())
        only_daily = fx.bundle(
            fx.LOC_KMA, daily=fx.daily_section(slots=[fx.daily_slot(yesterday, "evening")])
        )
        return httpx.Response(200, json=fx.batch_body([only_daily], [fx.LOC_AIR]))

    detail, seen = _detail_client(handler)
    _install(detail)
    try:
        resp = await client.get(
            f"/trips/{trip_id}/pois/{poi['attachment_id']}/weather/detail",
            params={"date": yesterday.isoformat()},
            cookies=cookies,
        )
    finally:
        _clear()
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["asof"].startswith(yesterday.isoformat())
    assert {m["forecast_style"] for m in data["metrics"]} == {"daily_summary"}
    assert {m["timeline_bucket"] for m in data["metrics"]} == {"evening"}
    body = json.loads(seen[-1].content)
    assert body["sections"] == ["daily_summaries"] and body["daily_days"] == 3


async def test_detail_503_carries_reason_and_retry_after(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    cookies = auth_cookies(verified_user[0])
    trip_id, poi = await _poi(client, cookies)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == _RESOLVE:
            return httpx.Response(200, json=fx.resolve_body())
        return httpx.Response(
            503, json=fx.problem_body(503, "DETAIL_UNAVAILABLE"), headers={"retry-after": "5"}
        )

    detail, _ = _detail_client(handler)
    _install(detail)
    try:
        resp = await client.get(
            f"/trips/{trip_id}/pois/{poi['attachment_id']}/weather/detail", cookies=cookies
        )
    finally:
        _clear()
    assert resp.status_code == 503
    error = resp.json()["error"]
    assert error["code"] == "WEATHER_DETAIL_UNAVAILABLE"
    # 화면용 이유는 하나다(구체적인 code는 로그에만).
    assert error["details"] == {"reason": "temporarily_unavailable"}
    assert resp.headers.get("Retry-After") == "5"
    assert fx.TOKEN not in resp.text


async def test_detail_401_from_weather_is_503_upstream_auth(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    cookies = auth_cookies(verified_user[0])
    trip_id, poi = await _poi(client, cookies)
    detail, _ = _detail_client(
        lambda _r: httpx.Response(401, json=fx.problem_body(401, "HTTP_ERROR"))
    )
    _install(detail)
    try:
        resp = await client.get(
            f"/trips/{trip_id}/pois/{poi['attachment_id']}/weather/detail", cookies=cookies
        )
    finally:
        _clear()
    assert resp.status_code == 503
    assert resp.json()["error"]["details"] == {"reason": "temporarily_unavailable"}
    # 인증 거절은 60초 기억한다 — 클라이언트에도 그만큼 기다리라고 알린다(Retry-After는 늘 있다).
    assert resp.headers.get("Retry-After") == "60"


async def test_detail_transport_failure_still_sends_retry_after(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    cookies = auth_cookies(verified_user[0])
    trip_id, poi = await _poi(client, cookies)

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    detail, _ = _detail_client(handler)
    _install(detail)
    try:
        resp = await client.get(
            f"/trips/{trip_id}/pois/{poi['attachment_id']}/weather/detail", cookies=cookies
        )
    finally:
        _clear()
    assert resp.status_code == 503
    assert resp.headers.get("Retry-After") == "5"


async def test_detail_with_an_unknown_part_is_503_not_a_confident_card(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    cookies = auth_cookies(verified_user[0])
    trip_id, poi = await _poi(client, cookies)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == _RESOLVE:
            return httpx.Response(200, json=fx.resolve_body())
        kma = fx.kma_bundle()
        kma["current"] = fx.current_section("unavailable")
        return httpx.Response(200, json=fx.batch_body([kma], [fx.LOC_AIR]))

    detail, _ = _detail_client(handler)
    _install(detail)
    try:
        resp = await client.get(
            f"/trips/{trip_id}/pois/{poi['attachment_id']}/weather/detail", cookies=cookies
        )
    finally:
        _clear()
    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "WEATHER_DETAIL_UNAVAILABLE"
    assert resp.headers.get("Retry-After") == "5"


async def test_detail_requires_membership_and_calls_nothing_for_strangers(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, session_factory: Any
) -> None:
    from app.models.user import User

    cookies = auth_cookies(verified_user[0])
    trip_id, poi = await _poi(client, cookies)
    async with session_factory() as db:
        stranger = User(
            email=f"stranger_{uuid.uuid4().hex[:8]}@pinvi.test",
            password_hash=None,
            nickname="남",
            status="active",
            email_verified_at=datetime.now(UTC),
        )
        db.add(stranger)
        await db.commit()
        await db.refresh(stranger)
    detail, seen = _detail_client()
    _install(detail)
    try:
        url = f"/trips/{trip_id}/pois/{poi['attachment_id']}/weather/detail"
        forbidden = await client.get(url, cookies=auth_cookies(str(stranger.user_id)))
        missing = await client.get(
            f"/trips/{trip_id}/pois/{uuid.uuid4()}/weather/detail", cookies=cookies
        )
    finally:
        _clear()
    assert forbidden.status_code == 403
    assert missing.status_code == 404
    assert seen == []


async def test_detail_poi_without_coord_is_empty_without_call(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    cookies = auth_cookies(verified_user[0])
    trip_id, poi = await _poi(client, cookies, feature_snapshot={"name": "좌표 없음"})
    detail, seen = _detail_client()
    _install(detail)
    try:
        resp = await client.get(
            f"/trips/{trip_id}/pois/{poi['attachment_id']}/weather/detail", cookies=cookies
        )
    finally:
        _clear()
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["metrics"] == []
    assert seen == []


async def test_detail_rejects_a_malformed_date(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    cookies = auth_cookies(verified_user[0])
    trip_id, poi = await _poi(client, cookies)
    detail, seen = _detail_client()
    _install(detail)
    try:
        resp = await client.get(
            f"/trips/{trip_id}/pois/{poi['attachment_id']}/weather/detail",
            params={"date": "어제"},
            cookies=cookies,
        )
    finally:
        _clear()
    assert resp.status_code == 422
    assert seen == []


# ── 관리자 weather-values ─────────────────────────────────────────────────────────────────


async def _admin_cookies(session_factory: Any, auth_cookies: Any) -> Any:
    from app.models.user import User

    async with session_factory() as db:
        admin = User(
            email=f"admin_detail_{uuid.uuid4().hex[:8]}@example.com",
            password_hash="x",
            status="active",
            roles=["user", "admin"],
            email_verified_at=datetime.now(UTC),
        )
        db.add(admin)
        await db.commit()
        await db.refresh(admin)
    return auth_cookies(str(admin.user_id))


async def test_admin_weather_values_read_weather_direct_when_token_is_set(
    client: Any, session_factory: Any, auth_cookies: Any
) -> None:
    cookies = await _admin_cookies(session_factory, auth_cookies)
    detail, seen = _detail_client()
    basic = _FakeWeatherClient()
    _install(detail, basic)
    app.dependency_overrides[get_kor_travel_map_admin_client] = lambda: _FakeAdminClient()
    try:
        resp = await client.get("/admin/features/f_admin_detail/weather-values", cookies=cookies)
    finally:
        _clear()
    assert resp.status_code == 200, resp.text
    items = resp.json()["data"]["items"]
    assert {item["forecast_style"] for item in items} >= {"observed", "short", "advisory"}
    # 특보는 원천 dataset_key를 보존하고, 묶음 값은 원천 키가 없어 null이다(지어내지 않는다).
    advisory = [item for item in items if item["forecast_style"] == "advisory"]
    assert advisory[0]["dataset_key"] == "kma.weather_alert"
    assert {item["dataset_key"] for item in items if item["forecast_style"] == "observed"} == {None}
    assert [r.url.path for r in seen] == [_RESOLVE, _BATCH]
    assert basic.calls["resolve"] == []


async def test_admin_weather_values_failure_is_empty_without_fallback(
    client: Any, session_factory: Any, auth_cookies: Any
) -> None:
    cookies = await _admin_cookies(session_factory, auth_cookies)
    detail, _ = _detail_client(lambda _r: httpx.Response(502, text="bad gateway"))
    basic = _FakeWeatherClient()
    _install(detail, basic)
    app.dependency_overrides[get_kor_travel_map_admin_client] = lambda: _FakeAdminClient()
    try:
        resp = await client.get("/admin/features/f_admin_down/weather-values", cookies=cookies)
    finally:
        _clear()
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["items"] == []
    assert basic.calls["resolve"] == []  # Map·공개 weather로 숨은 fallback을 하지 않는다


async def test_admin_weather_values_fall_back_to_the_existing_path_when_weather_rejects_the_token(
    client: Any, session_factory: Any, auth_cookies: Any
) -> None:
    cookies = await _admin_cookies(session_factory, auth_cookies)
    detail, seen = _detail_client(
        lambda _r: httpx.Response(401, json=fx.problem_body(401, "HTTP_ERROR"))
    )
    basic = _FakeWeatherClient()
    _install(detail, basic)
    app.dependency_overrides[get_kor_travel_map_admin_client] = lambda: _FakeAdminClient()
    try:
        resp = await client.get("/admin/features/f_admin_auth/weather-values", cookies=cookies)
        await get_weather_resolve_worker(basic).drain()
    finally:
        _clear()
    assert resp.status_code == 200, resp.text
    assert [r.url.path for r in seen] == [_RESOLVE]
    # 설정 문제(인증 거절)는 기존 경로(공개 weather — 이 시험의 기본 소스)로 읽는다.
    assert basic.calls["resolve"]


# ── trip view 기능 표시 ───────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("configured", [False, True])
async def test_trip_view_tells_the_web_whether_detail_is_available(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, configured: bool
) -> None:
    cookies = auth_cookies(verified_user[0])
    trip_id, _poi_data = await _poi(client, cookies)
    detail, seen = _detail_client()
    _install(detail if configured else None, _FakeWeatherClient())
    try:
        resp = await client.get(f"/trips/{trip_id}", cookies=cookies)
    finally:
        _clear()
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["weather_detail_available"] is configured
    assert seen == []  # trip view는 상세를 부르지 않는다
