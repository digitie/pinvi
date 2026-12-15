"""`/transport/fuel-stations/opinet/{station_id}/…` — transport service export 직접 (ADR-086).

핵심 단언: 설정이 없으면 404 `TRANSPORT_EXPORT_DISABLED`(웹은 예전 시트로 남는다), transport 404 code는 안정된
`details.reason`으로, 503은 재시도 가능 503 + `Retry-After` 전달로 바뀐다. transport 원문 메시지·토큰은 싣지 않는다.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest

from app.clients.kor_travel_map import KorTravelMapClient, get_optional_kor_travel_map_client
from app.clients.kor_travel_transport import (
    SERVICE_TOKEN_HEADER,
    KorTravelTransportClient,
    get_optional_kor_travel_transport_client,
)
from app.core.config import settings
from app.main import app
from tests import transport_export_fixtures as fx
from tests import transport_map_fixtures as map_fx

pytestmark = pytest.mark.asyncio

Handler = Callable[[httpx.Request], httpx.Response]
_BASE = f"/transport/fuel-stations/opinet/{fx.STATION_KEY}"


class _Transport:
    def __init__(self, handler: Handler) -> None:
        self.requests: list[httpx.Request] = []

        def record(request: httpx.Request) -> httpx.Response:
            self.requests.append(request)
            return handler(request)

        self.client = KorTravelTransportClient(
            httpx.AsyncClient(
                base_url="http://transport.test", transport=httpx.MockTransport(record)
            ),
            service_token="svc-transport",
        )


def _install(handler: Handler | None) -> _Transport | None:
    if handler is None:
        app.dependency_overrides[get_optional_kor_travel_transport_client] = lambda: None
        return None
    fake = _Transport(handler)
    app.dependency_overrides[get_optional_kor_travel_transport_client] = lambda: fake.client
    return fake


@pytest.fixture(autouse=True)
def _restore() -> Iterator[None]:
    original = settings.pinvi_kor_travel_map_transport_enabled
    yield
    settings.pinvi_kor_travel_map_transport_enabled = original
    app.dependency_overrides.pop(get_optional_kor_travel_transport_client, None)
    app.dependency_overrides.pop(get_optional_kor_travel_map_client, None)


def _install_map(natural_key: str | None) -> None:
    body = map_fx.detail_body("fuel-stations")
    if natural_key is None:
        body["data"]["item"].pop("natural_key", None)
    else:
        body["data"]["item"]["natural_key"] = natural_key
    client = KorTravelMapClient(
        httpx.AsyncClient(
            base_url="http://map.test",
            transport=httpx.MockTransport(lambda _r: httpx.Response(200, json=body)),
        ),
        service_token="svc",
        max_attempts=1,
        backoff_base_seconds=0.0,
    )
    app.dependency_overrides[get_optional_kor_travel_map_client] = lambda: client


@pytest.mark.parametrize(
    ("configured", "natural_key", "expected"),
    [(True, "A0001234", True), (False, "A0001234", False), (True, None, False)],
)
async def test_fuel_detail_says_whether_insights_are_available(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    configured: bool,
    natural_key: str | None,
    expected: bool,
) -> None:
    # 웹은 이 값으로 첫 화면부터 새/예전 시트를 고른다 — 꺼진 배포에서 탐색 요청을 보내지 않는다.
    settings.pinvi_kor_travel_map_transport_enabled = True
    _install_map(natural_key)
    fake = _install(
        (lambda _r: httpx.Response(200, json=fx.distribution_body())) if configured else None
    )
    resp = await _get(
        client, auth_cookies, verified_user, f"/transport/fuel-stations/{map_fx.FUEL_STATION_ID}"
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["fuel_insights_available"] is expected
    assert data["item"]["natural_key"] == natural_key
    assert fake is None or fake.requests == []


async def _get(client: Any, auth_cookies: Any, user: tuple[str, str], url: str) -> httpx.Response:
    resp: httpx.Response = await client.get(url, cookies=auth_cookies(user[0]))
    return resp


async def test_requires_login(client: Any) -> None:
    _install(lambda _r: httpx.Response(200, json=fx.distribution_body()))
    resp = await client.get(f"{_BASE}/price-distribution")
    assert resp.status_code == 401


async def test_feature_off_is_404_disabled(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    _install(None)
    for path in ("price-distribution", "price-history"):
        resp = await _get(client, auth_cookies, verified_user, f"{_BASE}/{path}")
        assert resp.status_code == 404
        assert resp.json()["error"]["code"] == "TRANSPORT_EXPORT_DISABLED"


async def test_distribution_projects_station_grades_and_comparisons(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    fake = _install(lambda _r: httpx.Response(200, json=fx.distribution_body()))
    assert fake is not None
    resp = await _get(
        client, auth_cookies, verified_user, f"{_BASE}/price-distribution?product_code=B027"
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["station_id"] == fx.STATION_KEY
    assert data["stale"] is False
    assert data["station"] == {
        "name": "주유소104",
        "brand_code": "SKE",
        "brand_name": "SK에너지",
        "is_electronic": True,
        "is_kpetro": False,
    }
    dist = data["distribution"]
    assert dist["product_code"] == "B027"
    assert dist["sigungu_name"] == "종로구"
    assert [c["scope"] for c in dist["station"]["comparisons"]] == ["sigungu", "sido", "nationwide"]
    assert [g["product_code"] for g in dist["station"]["product_grades"]] == ["B027", "D047"]
    assert dist["sigungu"]["histogram"][0] == {"start": 1600.0, "end": 1620.0, "count": 1}
    # transport 내부 정수 id는 싣지 않는다.
    assert "station_id" not in dist["station"]
    assert data["public_station_key"] == "104"
    request = fake.requests[0]
    assert request.url.path.endswith(f"/{fx.STATION_KEY}/price-distribution")
    assert request.url.params["product_code"] == "B027"
    assert request.headers[SERVICE_TOKEN_HEADER] == "svc-transport"


async def test_invalid_product_and_station_are_rejected_before_transport(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    fake = _install(lambda _r: httpx.Response(200, json=fx.distribution_body()))
    assert fake is not None
    bad_product = await _get(
        client, auth_cookies, verified_user, f"{_BASE}/price-distribution?product_code=b027"
    )
    bad_station = await _get(
        client,
        auth_cookies,
        verified_user,
        "/transport/fuel-stations/opinet/A00..01/price-distribution",
    )
    assert bad_product.status_code == 422
    assert bad_station.status_code in (404, 422)
    assert fake.requests == []


@pytest.mark.parametrize(
    ("code", "reason"),
    [
        ("STATION_NOT_FOUND", "station_not_found"),
        ("STATION_REGION_UNKNOWN", "station_region_unknown"),
        ("STATION_NOT_PRICED", "station_not_priced"),
    ],
)
async def test_distribution_404_codes_become_stable_reasons(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, code: str, reason: str
) -> None:
    _install(lambda _r: httpx.Response(404, json=fx.problem_body(404, code, "원문 메시지")))
    resp = await _get(client, auth_cookies, verified_user, f"{_BASE}/price-distribution")
    assert resp.status_code == 404
    error = resp.json()["error"]
    assert error["code"] == "FUEL_STATION_COMPARISON_UNAVAILABLE"
    assert error["details"] == {"reason": reason}
    assert "원문 메시지" not in resp.text


async def test_distribution_codeless_404_is_auth_not_missing_station(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    _install(lambda _r: httpx.Response(404, json=fx.problem_body(404)))
    resp = await _get(client, auth_cookies, verified_user, f"{_BASE}/price-distribution")
    assert resp.status_code == 503
    assert resp.json()["error"]["details"] == {"reason": "upstream_auth"}


@pytest.mark.parametrize(
    ("code", "retry_after", "reason"),
    [
        ("EXPORT_NO_PUBLISHED_STATISTICS", "3600", "no_published_statistics"),
        ("EXPORT_QUERY_TIMEOUT", "5", "query_timeout"),
        ("TRANSIENT_DB", None, "transient_db"),
        ("SOMETHING_NEW", None, "upstream_unavailable"),
    ],
)
async def test_distribution_503_passes_retry_after(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    code: str,
    retry_after: str | None,
    reason: str,
) -> None:
    headers = {"Retry-After": retry_after} if retry_after else {}
    _install(lambda _r: httpx.Response(503, json=fx.problem_body(503, code), headers=headers))
    resp = await _get(client, auth_cookies, verified_user, f"{_BASE}/price-distribution")
    assert resp.status_code == 503
    error = resp.json()["error"]
    assert error["code"] == "TRANSPORT_EXPORT_UNAVAILABLE"
    assert error["details"] == {"reason": reason}
    assert resp.headers.get("Retry-After") == retry_after


async def test_distribution_contract_drift_is_503(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    body = fx.distribution_body()
    del body["distribution"]["minimum_sample"]
    _install(lambda _r: httpx.Response(200, json=body))
    resp = await _get(client, auth_cookies, verified_user, f"{_BASE}/price-distribution")
    assert resp.status_code == 503
    assert resp.json()["error"]["details"] == {"reason": "upstream_contract"}


async def test_stale_meta_is_exposed(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    body = fx.distribution_body()
    body["meta"]["source_status"] = "stale"
    _install(lambda _r: httpx.Response(200, json=body))
    resp = await _get(client, auth_cookies, verified_user, f"{_BASE}/price-distribution")
    assert resp.json()["data"]["stale"] is True


async def test_history_projects_items_newest_first_with_null_prices(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    fake = _install(lambda _r: httpx.Response(200, json=fx.history_body(has_more=True)))
    assert fake is not None
    resp = await _get(client, auth_cookies, verified_user, f"{_BASE}/price-history")
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["station_id"] == fx.STATION_KEY
    assert data["truncated"] is True
    assert [item["price"] for item in data["items"]] == [1700.0, None, 1690.0]
    assert fake.requests[0].url.path.endswith(f"/{fx.STATION_KEY}/price-history")


async def test_history_404_and_503(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    _install(lambda _r: httpx.Response(404, json=fx.problem_body(404)))
    missing = await _get(client, auth_cookies, verified_user, f"{_BASE}/price-history")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "FUEL_STATION_HISTORY_NOT_FOUND"

    _install(
        lambda _r: httpx.Response(
            503, json=fx.problem_body(503, "EXPORT_NO_HISTORY"), headers={"Retry-After": "3600"}
        )
    )
    down = await _get(client, auth_cookies, verified_user, f"{_BASE}/price-history")
    assert down.status_code == 503
    assert down.json()["error"]["details"] == {"reason": "no_history"}
    assert down.headers["Retry-After"] == "3600"
