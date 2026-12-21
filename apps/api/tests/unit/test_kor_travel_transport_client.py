"""kor-travel-transport service export client (ADR-086) — httpx.MockTransport."""

from __future__ import annotations

import asyncio
from collections.abc import Callable

import httpx
import pytest
from pydantic import SecretStr

from app.clients.kor_travel_transport import (
    CONNECT_TIMEOUT_SECONDS,
    DISTRIBUTION_READ_TIMEOUT_SECONDS,
    HISTORY_READ_TIMEOUT_SECONDS,
    SERVICE_TOKEN_HEADER,
    KorTravelTransportClient,
    KorTravelTransportNotFound,
    KorTravelTransportUnavailable,
    create_kor_travel_transport_client,
    transport_exports_configured,
    transport_exports_half_configured,
)
from app.core.config import Settings
from tests import transport_export_fixtures as fx

Handler = Callable[[httpx.Request], httpx.Response]
_DIST = f"/v1/service/exports/fuel-stations/{fx.STATION_KEY}/price-distribution"
_HIST = f"/v1/service/exports/fuel-stations/{fx.STATION_KEY}/price-history"


class _Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def _client(
    handler: Handler, *, clock: _Clock | None = None, **kwargs: object
) -> tuple[KorTravelTransportClient, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    http = httpx.AsyncClient(
        base_url="http://transport.test", transport=httpx.MockTransport(record)
    )
    client = KorTravelTransportClient(
        http,
        service_token="svc-transport-token",
        clock=clock or _Clock(),
        **kwargs,  # type: ignore[arg-type]
    )
    return client, seen


async def test_distribution_sends_token_header_product_and_long_read_timeout() -> None:
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.distribution_body()))
    body = await client.fuel_price_distribution(fx.STATION_KEY, product_code="D047")
    assert body["station"]["is_electronic"] is True
    request = seen[0]
    assert request.url.path == _DIST
    assert request.url.params["product_code"] == "D047"
    assert request.headers[SERVICE_TOKEN_HEADER] == "svc-transport-token"
    timeout = request.extensions["timeout"]
    assert timeout["read"] == DISTRIBUTION_READ_TIMEOUT_SECONDS
    assert timeout["connect"] == CONNECT_TIMEOUT_SECONDS
    await client.aclose()


async def test_distribution_without_product_omits_the_parameter() -> None:
    # transport는 빈 `product_code=`를 422로 거절한다 — 기본 유종은 매개변수를 빼야 한다.
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.distribution_body()))
    await client.fuel_price_distribution(fx.STATION_KEY)
    assert "product_code" not in seen[0].url.params
    await client.aclose()


async def test_unknown_product_is_rejected_before_calling() -> None:
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.distribution_body()))
    with pytest.raises(ValueError):
        await client.fuel_price_distribution(fx.STATION_KEY, product_code="b027")
    assert seen == []
    await client.aclose()


async def test_history_uses_short_read_timeout_and_page_limit() -> None:
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.history_body()))
    body = await client.fuel_price_history(fx.STATION_KEY)
    assert len(body["items"]) == 3
    request = seen[0]
    assert request.url.path == _HIST
    assert request.url.params["limit"] == "1000"
    assert "product" not in request.url.params  # 모든 유종
    assert request.extensions["timeout"]["read"] == HISTORY_READ_TIMEOUT_SECONDS
    await client.aclose()


async def test_success_is_cached_per_station_and_product_until_ttl() -> None:
    clock = _Clock()
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.distribution_body()), clock=clock)
    await client.fuel_price_distribution(fx.STATION_KEY)
    await client.fuel_price_distribution(fx.STATION_KEY)
    assert len(seen) == 1
    await client.fuel_price_distribution(fx.STATION_KEY, product_code="D047")
    assert len(seen) == 2  # 유종이 다르면 다른 키
    clock.now += 301
    await client.fuel_price_distribution(fx.STATION_KEY)
    assert len(seen) == 3
    await client.aclose()


async def test_errors_are_not_cached() -> None:
    responses = [
        httpx.Response(404, json=fx.problem_body(404, "STATION_NOT_PRICED")),
        httpx.Response(200, json=fx.distribution_body()),
    ]
    client, seen = _client(lambda _r: responses.pop(0))
    with pytest.raises(KorTravelTransportNotFound) as info:
        await client.fuel_price_distribution(fx.STATION_KEY)
    assert info.value.code == "STATION_NOT_PRICED"
    await client.fuel_price_distribution(fx.STATION_KEY)
    assert len(seen) == 2
    await client.aclose()


async def test_codeless_404_keeps_code_none() -> None:
    client, _ = _client(lambda _r: httpx.Response(404, json=fx.problem_body(404)))
    with pytest.raises(KorTravelTransportNotFound) as info:
        await client.fuel_price_history(fx.STATION_KEY)
    assert info.value.code is None
    await client.aclose()


@pytest.mark.parametrize(
    ("code", "retry_after", "expected_retry"),
    [
        ("EXPORT_NO_PUBLISHED_STATISTICS", "3600", 3600),
        ("EXPORT_QUERY_TIMEOUT", "5", 5),
        ("TRANSIENT_DB", None, None),
        ("EXPORT_NO_HISTORY", "99999", 3600),
    ],
)
async def test_coded_503_carries_code_and_retry_after(
    code: str, retry_after: str | None, expected_retry: int | None
) -> None:
    headers = {"Retry-After": retry_after} if retry_after else {}
    client, _ = _client(
        lambda _r: httpx.Response(503, json=fx.problem_body(503, code), headers=headers)
    )
    with pytest.raises(KorTravelTransportUnavailable) as info:
        await client.fuel_price_distribution(fx.STATION_KEY)
    assert info.value.code == code
    assert info.value.retry_after == expected_retry
    await client.aclose()


@pytest.mark.parametrize(("status", "code"), [(401, "UPSTREAM_AUTH"), (403, "UPSTREAM_AUTH")])
async def test_auth_failures_map_to_upstream_auth(status: int, code: str) -> None:
    client, _ = _client(lambda _r: httpx.Response(status, text="forbidden"))
    with pytest.raises(KorTravelTransportUnavailable) as info:
        await client.fuel_price_history(fx.STATION_KEY)
    assert info.value.code == code
    assert "svc-transport-token" not in str(info.value)
    await client.aclose()


async def test_unexpected_4xx_is_upstream_rejected() -> None:
    client, _ = _client(lambda _r: httpx.Response(422, json={"detail": []}))
    with pytest.raises(KorTravelTransportUnavailable) as info:
        await client.fuel_price_distribution(fx.STATION_KEY)
    assert info.value.code == "UPSTREAM_REJECTED"
    await client.aclose()


async def test_non_object_body_is_contract_error() -> None:
    client, _ = _client(lambda _r: httpx.Response(200, json=[1, 2]))
    with pytest.raises(KorTravelTransportUnavailable) as info:
        await client.fuel_price_history(fx.STATION_KEY)
    assert info.value.code == "UPSTREAM_CONTRACT"
    await client.aclose()


async def test_timeouts_open_the_circuit_after_three_failures() -> None:
    def boom(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    clock = _Clock()
    client, seen = _client(boom, clock=clock)
    for _ in range(3):
        with pytest.raises(KorTravelTransportUnavailable) as info:
            await client.fuel_price_history(fx.STATION_KEY)
        assert info.value.code == "UPSTREAM_TIMEOUT"
    with pytest.raises(KorTravelTransportUnavailable) as info:
        await client.fuel_price_history(fx.STATION_KEY)
    assert info.value.code == "CIRCUIT_OPEN"
    assert len(seen) == 3
    await client.aclose()


async def test_coded_503_does_not_open_the_circuit() -> None:
    client, seen = _client(
        lambda _r: httpx.Response(503, json=fx.problem_body(503, "EXPORT_QUERY_TIMEOUT"))
    )
    for _ in range(4):
        with pytest.raises(KorTravelTransportUnavailable) as info:
            await client.fuel_price_distribution(fx.STATION_KEY)
        assert info.value.code == "EXPORT_QUERY_TIMEOUT"
    assert len(seen) == 4
    await client.aclose()


async def test_bulkhead_rejects_after_a_short_wait() -> None:
    release = asyncio.Event()

    async def slow(request: httpx.Request) -> httpx.Response:
        await release.wait()
        return httpx.Response(200, json=fx.history_body())

    http = httpx.AsyncClient(base_url="http://transport.test", transport=httpx.MockTransport(slow))
    client = KorTravelTransportClient(
        http, service_token="t", max_concurrent_requests=1, slot_wait_seconds=0.05
    )
    first = asyncio.create_task(client.fuel_price_history(fx.STATION_KEY))
    await asyncio.sleep(0)
    with pytest.raises(KorTravelTransportUnavailable) as info:
        await client.fuel_price_history("A0000105")
    assert info.value.code == "BULKHEAD_FULL"
    release.set()
    await first
    await client.aclose()


def test_empty_token_is_rejected() -> None:
    with pytest.raises(ValueError):
        KorTravelTransportClient(httpx.AsyncClient(), service_token="  ")


def _settings(**overrides: object) -> Settings:
    values: dict[str, object] = {"pinvi_environment": "test"}
    values.update(overrides)
    return Settings(_env_file=None, **values)  # type: ignore[arg-type]


def test_feature_off_without_url_or_token() -> None:
    assert not transport_exports_configured(_settings())
    assert not transport_exports_configured(
        _settings(pinvi_kor_travel_transport_base_url="http://t.test")
    )
    assert not transport_exports_configured(
        _settings(
            pinvi_kor_travel_transport_base_url="http://t.test",
            pinvi_kor_travel_transport_service_token=SecretStr(""),
        )
    )
    assert create_kor_travel_transport_client(_settings()) is None
    assert transport_exports_configured(
        _settings(
            pinvi_kor_travel_transport_base_url="http://t.test",
            pinvi_kor_travel_transport_service_token=SecretStr("tok"),
        )
    )


def test_token_must_not_contain_whitespace_or_reuse_map_token() -> None:
    with pytest.raises(ValueError, match="whitespace"):
        _settings(pinvi_kor_travel_transport_service_token=SecretStr("a b"))
    with pytest.raises(ValueError, match="differ"):
        _settings(
            pinvi_kor_travel_map_service_token="shared-token",
            pinvi_kor_travel_transport_service_token=SecretStr("shared-token"),
        )


async def test_bulkhead_waits_for_a_free_slot() -> None:
    release = asyncio.Event()

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("price-distribution"):
            await release.wait()
            return httpx.Response(200, json=fx.distribution_body())
        return httpx.Response(200, json=fx.history_body())

    http = httpx.AsyncClient(
        base_url="http://transport.test", transport=httpx.MockTransport(handler)
    )
    client = KorTravelTransportClient(
        http, service_token="t", max_concurrent_requests=1, slot_wait_seconds=2.0
    )
    first = asyncio.create_task(client.fuel_price_distribution(fx.STATION_KEY))
    await asyncio.sleep(0)
    second = asyncio.create_task(client.fuel_price_history(fx.STATION_KEY))
    await asyncio.sleep(0.05)
    release.set()
    await first
    assert (await second)["station_key"] == fx.STATION_KEY
    await client.aclose()


async def test_cache_hands_out_copies() -> None:
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.distribution_body()))
    first = await client.fuel_price_distribution(fx.STATION_KEY)
    first["station"]["name"] = "오염"
    second = await client.fuel_price_distribution(fx.STATION_KEY)
    assert second["station"]["name"] == "주유소104"
    second["station"]["name"] = "또 오염"
    third = await client.fuel_price_distribution(fx.STATION_KEY)
    assert third["station"]["name"] == "주유소104"
    assert len(seen) == 1
    await client.aclose()


def test_base_url_requires_http_scheme_and_geo_key_must_differ() -> None:
    with pytest.raises(ValueError, match="http"):
        _settings(pinvi_kor_travel_transport_base_url="transport.lan:12301")
    assert _settings(pinvi_kor_travel_transport_base_url="http://transport.lan:12301")
    with pytest.raises(ValueError, match="differ"):
        _settings(
            pinvi_kor_travel_geo_api_key=SecretStr("g" * 32),
            pinvi_kor_travel_transport_service_token=SecretStr("g" * 32),
        )


def test_whitespace_only_token_is_off_and_half_config_is_detected() -> None:
    blank = _settings(
        pinvi_kor_travel_transport_base_url="http://t.test",
        pinvi_kor_travel_transport_service_token=SecretStr("   "),
    )
    assert not transport_exports_configured(blank)
    assert create_kor_travel_transport_client(blank) is None
    assert transport_exports_half_configured(blank)
    assert transport_exports_half_configured(
        _settings(pinvi_kor_travel_transport_service_token=SecretStr("tok"))
    )
    assert not transport_exports_half_configured(_settings())
