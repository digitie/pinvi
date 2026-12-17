"""Map 장소 접수 요청 경계와 명시적 여행 등록 명령."""

import sys
from typing import Any

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from app.clients.kor_travel_map_research import MapResearchClient
from app.commands.poi_research_catchup import main
from app.core.config import Settings

_TOKEN = "research-" + "r" * 32
_FID = "01912345-6789-7abc-8def-0123456789ab"
_ALIAS = "f_1168010100_p_3c0c2820e96d28d3"


def _ticket(**overrides: object) -> dict[str, Any]:
    return {
        "data": {"feature_id": _FID, "revision": 1, "status": "queued", **overrides},
        "meta": {"duration_ms": 2, "request_id": "generated-by-map"},
    }


@pytest.mark.parametrize("ref", [_FID, _ALIAS])
@pytest.mark.parametrize("status", ["queued", "running", "completed", "failed"])
async def test_submit_only_feature_and_dedicated_token(ref: str, status: str) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "POST"
        assert str(request.url) == f"https://map.test/v1/service/features/{ref}/ai-research"
        assert request.content == b""
        assert dict(request.headers) == {
            "host": "map.test",
            "content-length": "0",
            "x-kor-travel-map-service-token": _TOKEN,
        }
        return httpx.Response(202, json=_ticket(status=status))

    async with httpx.AsyncClient(
        base_url="https://map.test",
        headers={"X-Request-ID": "private", "Authorization": "Bearer private"},
        cookies={"pinvi_access": "private"},
        transport=httpx.MockTransport(handler),
    ) as http:
        assert await MapResearchClient(http, token=_TOKEN).submit(ref) == "accepted"


@pytest.mark.parametrize(
    ("status", "expected"),
    [
        (200, "retry"),
        (302, "failed"),
        (401, "failed"),
        (403, "failed"),
        (404, "failed"),
        (408, "retry"),
        (422, "failed"),
        (429, "retry"),
        (503, "retry"),
        (0, "retry"),
    ],
)
async def test_response_policy(status: int, expected: str) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "map.test"
        if not status:
            raise httpx.ReadTimeout("응답 유실")
        return httpx.Response(status, headers={"Location": "https://other.test"}, json=_ticket())

    async with httpx.AsyncClient(
        base_url="https://map.test", transport=httpx.MockTransport(handler), follow_redirects=True
    ) as http:
        assert await MapResearchClient(http, token=_TOKEN).submit(_FID) == expected


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(202, json=_ticket(feature_id="01912345-6789-7abc-8def-0123456789aa")),
        httpx.Response(202, json=_ticket(feature_id="unknown")),
        httpx.Response(202, json=_ticket(revision=True)),
        httpx.Response(202, json=_ticket(status="unknown")),
        httpx.Response(202, json=_ticket(padding="x" * 8192)),
        httpx.Response(202, json={"data": None}),
        httpx.Response(202, headers={"content-type": "application/json"}, content=b"{"),
        httpx.Response(202, text="accepted"),
    ],
)
async def test_invalid_receipts_are_not_accepted(response: httpx.Response) -> None:
    async with httpx.AsyncClient(
        base_url="https://map.test", transport=httpx.MockTransport(lambda _: response)
    ) as http:
        assert await MapResearchClient(http, token=_TOKEN).submit(_FID) == "retry"


async def test_untrusted_paths_and_credentials_are_blocked() -> None:
    def no_call(_: httpx.Request) -> httpx.Response:
        raise AssertionError("외부 호출 금지")

    async with httpx.AsyncClient(
        base_url="https://map.test", transport=httpx.MockTransport(no_call)
    ) as http:
        client = MapResearchClient(http, token=_TOKEN)
        for ref in ("", "f_private_note", "../", _FID + "?trip=1", _FID + "#user", _ALIAS + "/%2f"):
            assert await client.submit(ref) == "failed"
        with pytest.raises(ValueError):
            MapResearchClient(http, token="")


def test_no_fallback_or_credential_reuse() -> None:
    config = Settings(
        _env_file=None,
        pinvi_kor_travel_map_service_token=_TOKEN,
        pinvi_kor_travel_map_ai_research_token="",
    )
    assert config.pinvi_kor_travel_map_ai_research_token is None
    for bad in ("short", _TOKEN, " " + _TOKEN, "한" * 40):
        with pytest.raises(ValidationError):
            Settings(
                _env_file=None,
                pinvi_kor_travel_map_service_token=_TOKEN,
                pinvi_kor_travel_map_ai_research_token=SecretStr(bad),
            )


@pytest.mark.parametrize(
    "args",
    [
        [],
        ["--enqueue"],
        ["--max-places", "14"],
        ["--trip-id", _FID, "--enqueue"],
        ["--trip-id", _FID, "--max-places", "14"],
        ["--trip-id", _FID, "--enqueue", "--max-places", "14", "--all"],
        ["--requeue-accepted", _FID],
        ["--trip-id", _FID, "--requeue-accepted"],
        ["--trip-id", _FID, "--requeue-accepted", "wrong"],
        ["--trip-id", _FID, "--requeue-accepted", _FID, "--enqueue"],
        ["--trip-id", _FID, "--requeue-accepted", _FID, "--enqueue", "--max-places", "2"],
    ],
)
def test_catchup_requires_explicit_scope(monkeypatch: pytest.MonkeyPatch, args: list[str]) -> None:
    monkeypatch.setattr(sys, "argv", ["catchup", *args])
    with pytest.raises(SystemExit) as exc:
        main()
    assert exc.value.code == 2
