"""Feature API contract regressions — kor_travel_map REST cutover (T-173/174/176/178).

kor-travel-map HTTP client(`app.clients.kor_travel_map`)를 `app.dependency_overrides`로
fake 주입한다. fake는 client가 envelope를 푼 뒤의 **data-level 셰입**(평면 lon/lat,
items/clusters, found/missing, metrics)을 반환한다.
"""

from __future__ import annotations

from typing import Any, ClassVar

import httpx
import pytest

from app.clients.kor_travel_map import (
    KorTravelMapBadRequest,
    KorTravelMapClient,
    KorTravelMapUnavailable,
    get_kor_travel_map_client,
)
from app.main import app

pytestmark = pytest.mark.asyncio


class _FakeKorTravelMapClient:
    """features.py 가 호출하는 메서드만 구현 — kor_travel_map data-level 셰입 반환."""

    def __init__(self) -> None:
        self.calls: dict[str, dict[str, Any]] = {}

    async def features_in_bounds(self, **kwargs: Any) -> dict[str, Any]:
        self.calls["in_bounds"] = kwargs
        return {
            "items": [
                {
                    "feature_id": "f_1168010100_p_abc",
                    "kind": "place",
                    "name": "광안리 해수욕장",
                    "category": "해수욕장",
                    "lon": 129.118,
                    "lat": 35.155,
                    "marker_color": "P-07",
                    "marker_icon": "swimming",
                }
            ],
            "clusters": [
                {"cluster_key": "11680", "feature_count": 47, "lon": 127.04, "lat": 37.52}
            ],
            "cluster_unit": "sigungu",
        }

    async def features_nearby(self, **kwargs: Any) -> dict[str, Any]:
        self.calls["nearby"] = kwargs
        return {
            "origin": {
                "lon": kwargs["lon"],
                "lat": kwargs["lat"],
                "radius_m": kwargs["radius_m"],
            },
            "items": [
                {
                    "feature_id": "f_x_p_1",
                    "kind": "place",
                    "name": "근처 장소",
                    "category": None,
                    "lon": kwargs["lon"],
                    "lat": kwargs["lat"],
                    "distance_m": 123.4,
                }
            ],
            "next_cursor": None,
        }

    async def search_features(self, **kwargs: Any) -> dict[str, Any]:
        self.calls["search"] = kwargs
        return {"items": [], "next_cursor": None}

    async def get_feature(self, feature_id: str) -> dict[str, Any] | None:
        self.calls["get"] = {"feature_id": feature_id}
        if feature_id == "missing":
            return None
        return {
            "feature_id": feature_id,
            "kind": "place",
            "name": "상세 장소",
            "category": "카페",
            "lon": 129.0,
            "lat": 35.0,
            "address": {"road": "부산 광안로 1"},
            "legal_dong_code": "1168010100",
            "sido_code": "11",
            "sigungu_code": "11680",
            "marker_color": "P-07",
            "marker_icon": "cafe",
            "urls": {"homepage": "https://example.test"},
            "detail": {"phones": ["051-000-0000"]},
            "updated_at": "2026-06-10T12:00:00+09:00",
        }

    async def categories(self, *, include_counts: bool = False) -> dict[str, Any]:
        # 시그니처는 실제 client와 같다 — Map `/v1/categories`는 `include_counts` 하나만
        # 받는다(`active_only`는 T-VN-04 F-1에서 삭제). `active_only`는 라우터가 응답
        # `is_active`로 직접 거른다.
        self.calls["categories"] = {"include_counts": include_counts}
        return {
            "include_counts": include_counts,
            "items": [
                {
                    "code": "01070100",
                    "label": "해수욕장",
                    "parent_code": "010701",
                    "depth": 3,
                    "path": ["자연", "해안", "해수욕장"],
                    "maki_icon": "swimming",
                    "is_active": True,
                    "sort_order": 5,
                },
                {
                    "code": "99990000",
                    "label": "폐기 카테고리",
                    "parent_code": None,
                    "depth": 1,
                    "path": ["폐기 카테고리"],
                    "maki_icon": "marker",
                    "is_active": False,
                    "sort_order": 999,
                },
            ],
        }


class _UnavailableClient(_FakeKorTravelMapClient):
    async def features_in_bounds(self, **kwargs: Any) -> dict[str, Any]:
        raise KorTravelMapUnavailable("kor-travel-map down")


def _override(fake: Any) -> None:
    app.dependency_overrides[get_kor_travel_map_client] = lambda: fake


def _clear() -> None:
    app.dependency_overrides.pop(get_kor_travel_map_client, None)


async def test_in_bounds_maps_kor_travel_map_shape(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _email = verified_user
    fake = _FakeKorTravelMapClient()
    _override(fake)
    try:
        resp = await client.get(
            "/features/in-bounds?bbox=129.0,35.0,129.2,35.2&zoom=12&kinds=place",
            cookies=auth_cookies(user_id),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["cluster_unit"] == "sigungu"
    assert data["items"][0]["name"] == "광안리 해수욕장"
    assert data["items"][0]["coord"] == {"lon": 129.118, "lat": 35.155}
    # Map 3축 cutover(`1f2bdc3a`)로 사라진 `status`는 공개 응답 키에도 없다(T-VN-42).
    assert "status" not in data["items"][0]
    assert data["clusters"][0]["cluster_key"] == "11680"
    assert data["clusters"][0]["coord"] == {"lon": 127.04, "lat": 37.52}
    # client 가 min_lon/.../max_items 로 호출됐는지 (구 limit/bbox tuple 폐기)
    assert fake.calls["in_bounds"]["min_lon"] == 129.0
    assert fake.calls["in_bounds"]["zoom"] == 14
    # 응답을 거르지 않으므로 여유분 없이 limit을 그대로 청한다(주유소는 Map exclude가 뺀다).
    assert fake.calls["in_bounds"]["max_items"] == 500
    assert fake.calls["in_bounds"]["match"] == ["place"]
    assert fake.calls["in_bounds"]["exclude"] == ["place:06020000", "place:05060000"]


async def test_nearby_uses_lon_lat_and_distance(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    grant_location_consent: Any,
) -> None:
    user_id, _email = verified_user
    # 좌표 endpoint는 위치 동의를 요구한다(T-327).
    await grant_location_consent(user_id)
    fake = _FakeKorTravelMapClient()
    _override(fake)
    try:
        resp = await client.get(
            "/features/nearby?lon=129.118&lat=35.155&radius_m=5000&kinds=place",
            cookies=auth_cookies(user_id),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    body = resp.json()["data"]
    assert body[0]["coord"] == {"lon": 129.118, "lat": 35.155}
    assert body[0]["distance_m"] == 123.4
    assert "status" not in body[0]
    assert fake.calls["nearby"]["lon"] == 129.118
    assert fake.calls["nearby"]["page_size"] == 120


async def test_nearby_rejects_legacy_lng_query(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    grant_location_consent: Any,
) -> None:
    user_id, _email = verified_user
    # 좌표 endpoint는 위치 동의를 요구한다(T-327).
    await grant_location_consent(user_id)
    _override(_FakeKorTravelMapClient())
    try:
        resp = await client.get(
            "/features/nearby?lng=129.118&lat=35.155&radius_m=5000",
            cookies=auth_cookies(user_id),
        )
    finally:
        _clear()

    assert resp.status_code == 422


async def test_feature_detail_maps_structured_address(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _email = verified_user
    _override(_FakeKorTravelMapClient())
    try:
        resp = await client.get("/features/f_1168010100_p_abc", cookies=auth_cookies(user_id))
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["name"] == "상세 장소"
    assert data["address"] == {"road": "부산 광안로 1"}
    assert data["sigungu_code"] == "11680"
    assert data["urls"] == {"homepage": "https://example.test"}
    assert "status" not in data


async def test_feature_detail_returns_404_when_missing(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _email = verified_user
    _override(_FakeKorTravelMapClient())
    try:
        resp = await client.get("/features/missing", cookies=auth_cookies(user_id))
    finally:
        _clear()

    assert resp.status_code == 404


async def test_in_bounds_returns_503_when_kor_travel_map_unavailable(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _email = verified_user
    _override(_UnavailableClient())
    try:
        resp = await client.get(
            "/features/in-bounds?bbox=129.0,35.0,129.2,35.2&zoom=12",
            cookies=auth_cookies(user_id),
        )
    finally:
        _clear()

    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "FEATURE_SERVICE_UNAVAILABLE"


async def test_categories_maps_catalog(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _email = verified_user
    fake = _FakeKorTravelMapClient()
    _override(fake)
    try:
        resp = await client.get("/features/categories", cookies=auth_cookies(user_id))
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    items = resp.json()["data"]
    assert items[0]["code"] == "01070100"
    assert items[0]["label"] == "해수욕장"
    assert items[0]["maki_icon"] == "swimming"
    assert items[0]["path"] == ["자연", "해안", "해수욕장"]
    # 기본 `active_only=true`는 **Pinvi가** 적용한다 — upstream은 그 query를 더는 받지 않는다.
    assert [item["code"] for item in items] == ["01070100"]
    assert fake.calls["categories"] == {"include_counts": False}


async def test_categories_active_only_is_applied_locally_not_delegated_upstream(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    """`active_only`는 Pinvi가 `is_active`로 거른다 — 상류로 넘기면 조용히 버려진다.

    Map `/v1/categories`가 선언하는 query는 `include_counts` 하나뿐이고(T-VN-04 F-1에서
    `active_only` 삭제), FastAPI는 모르는 query를 422가 아니라 **조용히 버린다**. 그래서
    예전처럼 위임하면 `active_only=true`가 전량 응답을 돌려주면서 필터가 걸린 척했다.
    여기서는 (a) upstream 요청에 그 query가 없고, (b) `true/false`가 실제로 다른 목록을
    만든다는 것을 함께 고정한다.
    """
    user_id, _email = verified_user
    fake = _FakeKorTravelMapClient()
    _override(fake)
    try:
        active = await client.get(
            "/features/categories?active_only=true", cookies=auth_cookies(user_id)
        )
        every = await client.get(
            "/features/categories?active_only=false", cookies=auth_cookies(user_id)
        )
    finally:
        _clear()

    assert active.status_code == 200, active.text
    assert every.status_code == 200, every.text
    assert [item["code"] for item in active.json()["data"]] == ["01070100"]
    assert [item["code"] for item in every.json()["data"]] == ["01070100", "99990000"]
    # 어느 쪽이든 upstream에는 `active_only`가 나가지 않는다(fake 시그니처가 실제 client와
    # 같으므로 라우터가 다시 위임하면 TypeError로 즉시 red가 된다).
    assert fake.calls["categories"] == {"include_counts": False}


async def test_in_bounds_passes_geometry_and_truncation_without_a_point(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
) -> None:
    geometry = {
        "type": "Polygon",
        "coordinates": [
            [[127, 37.5], [127.02, 37.5], [127.02, 37.52], [127, 37.5]],
            [[127.005, 37.505], [127.01, 37.505], [127.01, 37.51], [127.005, 37.505]],
        ],
    }

    class GeometryClient(_FakeKorTravelMapClient):
        async def features_in_bounds(self, **kwargs: Any) -> dict[str, Any]:
            self.calls["in_bounds"] = kwargs
            return {
                "items": [
                    {
                        "feature_id": "area:635",
                        "kind": "area",
                        "name": "구멍 있는 공원",
                        "lon": None,
                        "lat": None,
                        "geometry": geometry,
                    }
                ],
                "clusters": [],
                "truncated": True,
            }

    fake = GeometryClient()
    _override(fake)
    try:
        response = await client.get(
            "/features/in-bounds?bbox=127,37.5,127.1,37.6&zoom=14"
            "&kinds=route&kinds=area&include_geometry=true",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert data["items"][0]["geometry"] == geometry
    assert data["items"][0]["coord"] is None
    assert data["truncated"] is True
    assert fake.calls["in_bounds"]["include_geometry"] is True
    assert fake.calls["in_bounds"]["match"] == ["route", "area"]
    assert fake.calls["in_bounds"]["exclude"] == ["route:06020000", "area:06020000"]
    assert fake.calls["in_bounds"]["cluster_unit"] is None


@pytest.mark.parametrize("zoom", ["13", "13.5"])
async def test_geometry_cannot_be_requested_below_detail_zoom(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    zoom: str,
) -> None:
    fake = _FakeKorTravelMapClient()
    _override(fake)
    try:
        response = await client.get(
            "/features/in-bounds?bbox=127,37.5,127.1,37.6"
            f"&zoom={zoom}&kinds=area&include_geometry=true",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()
    assert response.status_code == 422
    assert "in_bounds" not in fake.calls


@pytest.mark.parametrize(
    "query",
    [
        # 전국 bbox — zoom은 호출자가 고르는 값이라 14를 보내도 서버가 범위를 직접 막아야 한다.
        "bbox=124,33,132,39&zoom=14&kinds=route&include_geometry=true",
        "bbox=127,37.5,128.1,37.6&zoom=14&kinds=route&include_geometry=true",
        "bbox=127,37.5,127.1,38.6&zoom=14&kinds=area&include_geometry=true",
    ],
)
async def test_geometry_request_is_bounded_server_side(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    query: str,
) -> None:
    fake = _FakeKorTravelMapClient()
    _override(fake)
    try:
        response = await client.get(
            f"/features/in-bounds?{query}", cookies=auth_cookies(verified_user[0])
        )
    finally:
        _clear()
    assert response.status_code == 422, response.text
    assert "in_bounds" not in fake.calls


async def test_point_request_keeps_wide_bbox_and_large_limit(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
) -> None:
    fake = _FakeKorTravelMapClient()
    _override(fake)
    try:
        response = await client.get(
            "/features/in-bounds?bbox=124,33,132,39&zoom=7&limit=2000",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()
    assert response.status_code == 200, response.text
    # limit 상한(2000) = Map max_items 상한 — 그대로 보낸다.
    assert fake.calls["in_bounds"]["max_items"] == 2000


@pytest.mark.parametrize(
    ("limit", "expected"), [("", 200), ("&limit=2000", 200), ("&limit=100", 100)]
)
async def test_geometry_item_count_is_clamped(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    limit: str,
    expected: int,
) -> None:
    fake = _FakeKorTravelMapClient()
    _override(fake)
    try:
        response = await client.get(
            "/features/in-bounds?bbox=127,37.5,127.1,37.6&zoom=14&kinds=route"
            f"&include_geometry=true{limit}",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()
    assert response.status_code == 200, response.text
    assert fake.calls["in_bounds"]["max_items"] == expected


class _TransportOverlapClient(_FakeKorTravelMapClient):
    """Map PG에 남은 주유소 장소·교통 notice가 섞인 응답."""

    _ITEMS: ClassVar[list[dict[str, Any]]] = [
        {
            "feature_id": "f_beach",
            "kind": "place",
            "name": "광안리 해수욕장",
            "category": "01070100",
            "lon": 129.118,
            "lat": 35.155,
            "marker_color": "P-07",
            "marker_icon": "swimming",
        },
        {
            "feature_id": "f_fuel",
            "kind": "place",
            "name": "광안 셀프주유소",
            "category": "06020000",
            "lon": 129.119,
            "lat": 35.156,
            "marker_color": "P-08",
            "marker_icon": "fuel",
            "distance_m": 50.0,
        },
        {
            "feature_id": "f_restroom",
            "kind": "place",
            "name": "광안리 공중화장실",
            "category": "05060000",
            "lon": 129.117,
            "lat": 35.154,
            "marker_color": "P-09",
            "marker_icon": "toilet",
            "distance_m": 60.0,
        },
        {
            "feature_id": "f_incident",
            "kind": "notice",
            "name": "경부선 사고",
            "category": "99000000",
            "lon": 129.12,
            "lat": 35.157,
            "marker_color": "P-13",
            "marker_icon": "roadblock",
        },
    ]

    async def features_in_bounds(self, **kwargs: Any) -> dict[str, Any]:
        """Map 선택자 의미를 흉내 낸다 — match는 OR, exclude 우선, 코드는 하위 분류 전체(접두)."""
        self.calls["in_bounds"] = kwargs
        items = [
            item
            for item in self._ITEMS
            if _selected(item, kwargs.get("match") or [])
            and not _selected(item, kwargs.get("exclude") or [], empty_matches=False)
        ]
        return {"items": items, "clusters": [], "cluster_unit": "individual"}

    async def features_nearby(self, **kwargs: Any) -> dict[str, Any]:
        self.calls["nearby"] = kwargs
        return {"items": list(self._ITEMS), "next_cursor": None}


def _selected(item: dict[str, Any], selectors: list[str], *, empty_matches: bool = True) -> bool:
    if not selectors:
        return empty_matches
    for selector in selectors:
        kind, _, code = selector.partition(":")
        prefix = code.rstrip("0")
        prefix = prefix + "0" * (len(prefix) % 2)  # 끝의 `00` 쌍만 뗀다
        if item["kind"] == kind and str(item["category"]).startswith(prefix):
            return True
    return False


@pytest.mark.parametrize(
    "query",
    [
        "",
        "&kinds=place",
        "&kinds=price",
        "&category_groups=06020000",
        "&kinds=place&category_groups=06020000",
        "&kinds=place&kinds=event&kinds=notice&kinds=price",
    ],
)
async def test_in_bounds_never_returns_fuel_stations(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, query: str
) -> None:
    """주유소는 어떤 요청에도 in-bounds에 없다 — 실효 kind마다 Map `exclude=<kind>:06020000`을 보낸다."""
    fake = _TransportOverlapClient()
    _override(fake)
    try:
        resp = await client.get(
            f"/features/in-bounds?bbox=129.0,35.0,129.2,35.2&zoom=15{query}",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    ids = [i["feature_id"] for i in resp.json()["data"]["items"]]
    assert "f_fuel" not in ids
    call = fake.calls["in_bounds"]
    kinds = {selector.split(":", 1)[0] for selector in call["match"]}
    hidden = {"place:05060000"} if "place" in kinds else set()
    assert set(call["exclude"]) == {f"{kind}:06020000" for kind in kinds} | hidden


@pytest.mark.parametrize(
    ("query", "shown"),
    [
        ("", False),
        ("&kinds=place", False),
        ("&category_groups=05000000", False),
        ("&recommendations=heritage", False),
        ("&category_groups=05060000", True),
        ("&kinds=place&category_groups=05060000", True),
    ],
)
async def test_in_bounds_shows_restrooms_only_when_chosen(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, query: str, shown: bool
) -> None:
    _override(_TransportOverlapClient())
    try:
        resp = await client.get(
            f"/features/in-bounds?bbox=129.0,35.0,129.2,35.2&zoom=15{query}",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    ids = [i["feature_id"] for i in resp.json()["data"]["items"]]
    assert ("f_restroom" in ids) is shown


@pytest.mark.parametrize(("query", "shown"), [("", False), ("&category=05060000", True)])
async def test_nearby_shows_restrooms_only_when_chosen(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    grant_location_consent: Any,
    query: str,
    shown: bool,
) -> None:
    await grant_location_consent(verified_user[0])
    _override(_TransportOverlapClient())
    try:
        resp = await client.get(
            f"/features/nearby?lon=129.118&lat=35.155&radius_m=5000{query}",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    assert ("f_restroom" in [i["feature_id"] for i in resp.json()["data"]]) is shown


async def test_in_bounds_rejects_removed_category_parameter(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    fake = _TransportOverlapClient()
    _override(fake)
    try:
        resp = await client.get(
            "/features/in-bounds?bbox=129.0,35.0,129.2,35.2&zoom=15&category=06020000",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()
    assert resp.status_code == 422, resp.text
    assert resp.json()["error"] == {
        "code": "PARAMETER_REMOVED",
        "message": "category는 category_groups로 바뀌었습니다.",
    }
    assert "in_bounds" not in fake.calls


async def test_in_bounds_forwards_map_422_details(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    class RejectingClient(_FakeKorTravelMapClient):
        async def features_in_bounds(self, **kwargs: Any) -> dict[str, Any]:
            raise KorTravelMapBadRequest(
                "kor-travel-map 422",
                code="VALIDATION_ERROR",
                details={"unknown_categories": ["02019900"]},
            )

    _override(RejectingClient())
    try:
        resp = await client.get(
            "/features/in-bounds?bbox=129.0,35.0,129.2,35.2&zoom=15&category_groups=02019900",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()
    assert resp.status_code == 422, resp.text
    error = resp.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert error["details"] == {"unknown_categories": ["02019900"]}


async def test_in_bounds_echo_mismatch_is_503_filter_unverified(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    """실제 client 해석 경로 — 옛 Map처럼 선택자를 버리고 echo 없이 답하면 503으로 닫는다(500이 아니다)."""

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"data": {"items": [], "clusters": []}, "meta": {}})

    real = KorTravelMapClient(
        httpx.AsyncClient(base_url="http://map.test", transport=httpx.MockTransport(handler)),
        max_attempts=1,
        backoff_base_seconds=0.0,
    )
    _override(real)
    try:
        resp = await client.get(
            "/features/in-bounds?bbox=129.0,35.0,129.2,35.2&zoom=15&category_groups=02010000",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()
        await real.aclose()
    assert resp.status_code == 503, resp.text
    assert resp.json()["error"]["code"] == "FEATURE_FILTER_UNVERIFIED"


async def test_nearby_leaves_fuel_stations_to_transport_layer(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    grant_location_consent: Any,
) -> None:
    user_id, _email = verified_user
    await grant_location_consent(user_id)
    fake = _TransportOverlapClient()
    _override(fake)
    try:
        resp = await client.get(
            "/features/nearby?lon=129.118&lat=35.155&radius_m=5000",
            cookies=auth_cookies(user_id),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    assert [i["feature_id"] for i in resp.json()["data"]] == ["f_beach"]


async def test_in_bounds_sends_limit_as_max_items_and_keeps_maps_truncated(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    fake = _TransportOverlapClient()
    _override(fake)
    try:
        resp = await client.get(
            "/features/in-bounds?bbox=129.0,35.0,129.2,35.2&zoom=15&limit=5",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    # 응답을 거르지 않으므로 여유분 없이 `max_items == limit`이고, truncated는 Map 값 그대로다.
    assert fake.calls["in_bounds"]["max_items"] == 5
    assert data["truncated"] is False


async def test_singleton_and_recommendations(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    class Singleton(_FakeKorTravelMapClient):
        async def features_in_bounds(self, **kwargs: Any) -> dict[str, Any]:
            data = await super().features_in_bounds(**kwargs)
            data["clusters"].append(
                {
                    "cluster_key": "26",
                    "feature_count": 1,
                    "lon": 129.118,
                    "lat": 35.155,
                    "singleton": data["items"].pop(),
                }
            )
            return data

    fake = Singleton()
    _override(fake)
    try:
        response = await client.get(
            "/features/in-bounds?bbox=129,35,129.2,35.2&zoom=10"
            "&recommendations=concierge&recommendations=heritage",
            cookies=auth_cookies(verified_user[0]),
        )
        assert response.status_code == 200, response.text
        assert fake.calls["in_bounds"]["providers"] == [
            "kor-travel-concierge-youtube",
            "python-krheritage-api",
        ]
        data = response.json()["data"]
        assert data["items"][0]["name"] == "광안리 해수욕장"
        assert [c["feature_count"] for c in data["clusters"]] == [47]
    finally:
        _clear()
