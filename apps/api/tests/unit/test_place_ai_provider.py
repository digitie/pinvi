import asyncio
import json
from functools import partial
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from pydantic import SecretStr

from app.services import place_ai_provider as provider

BASE = {"category": "cafe", "checked_at": "2026-12-27T12:00:00+09:00"}
SOURCE = {"id": "s1", "title": "본점", "url": "https://example.org/store"}
MENU = {"id": "m1", "name": "차", "featured": True, "source_ids": ["s1"]}


@pytest.mark.parametrize(
    "url",
    [
        "http://example.org",
        "https://127.0.0.1",
        "https://a.local",
        "https://foo@example.org",
        "https://example.org/?token=x",
        "javascript:alert(1)",
    ],
)
def test_bad_link(url):
    with pytest.raises(ValueError):
        provider.validate_result({**BASE, "sources": [{**SOURCE, "url": url}]})


@pytest.mark.parametrize(
    "changes",
    [
        {"menus": [MENU, MENU]},
        {"menus": [{**MENU, "price_krw": -1}]},
        {"menus": [{**MENU, "photo_ids": ["p1"]}]},
        {"visit": {"hours": "9-5"}},
        {"photos": [{"url": "https://example.org/p.jpg"}]},
        {"reviews": [{"text": "차", "source_ids": ["s2"]}]},
        {
            "notices": [
                {
                    "text": "공사",
                    "source_ids": ["s1"],
                    "start_date": "2026-03-01",
                    "end_date": "2026-02-28",
                }
            ]
        },
    ],
)
def test_invalid_facts(changes):
    with pytest.raises(ValueError):
        provider.validate_result({**BASE, "sources": [SOURCE], **changes})


def test_search(monkeypatch):
    monkeypatch.setattr(
        provider,
        "settings",
        SimpleNamespace(place_ai_model="gpt-6-luna", place_ai_api_key=SecretStr("dummy")),
    )
    result = SimpleNamespace(
        detailed_research_content=json.dumps(
            {"sources": [{**SOURCE, "url": "s1"}], "menus": [MENU]}
        ),
        source_notes=(SOURCE["url"] + "?utm_source=test",),
    )
    search = AsyncMock(return_value=result)
    monkeypatch.setattr(provider.ai_search, "search", search)

    def run():
        return asyncio.run(provider.research_place("본점", "서울", "cafe", ["menus"]))

    data = run()
    search.assert_awaited_once()
    assert len(search.await_args.kwargs["prompt"]) <= 16384
    assert data["sources"] == [SOURCE]
    assert data["menus"][0]["price_krw"] is None
    assert data["photos"] == []
    result.source_notes = ()
    with pytest.raises(ValueError):
        run()
    result.detailed_research_content = '{"sources":[]}'
    with pytest.raises(ValueError):
        run()
    assert search.await_count == 3


def test_managed_photo_reference():
    photo = dict(id="p1", url="/api/v1/places/photos/p1", alt="차", kind="dish", source_id="s1")
    data = {
        **BASE,
        "sources": [SOURCE],
        "menus": [{**MENU, "photo_ids": ["p1"]}],
        "photos": [photo],
    }
    assert provider.validate_result(data)["photos"] == [photo]
    photo["url"] = "https://example.org/p1.jpg"
    with pytest.raises(ValueError):
        provider.validate_result(data)


@pytest.mark.parametrize("model", ["gpt-6-luna", "claude-haiku-5-5"])
def test_installed_common_search(monkeypatch, model):
    monkeypatch.setattr(
        provider,
        "settings",
        SimpleNamespace(place_ai_model=model, place_ai_api_key=SecretStr("offline-placeholder")),
    )
    requests = []

    def respond(request):
        requests.append(json.loads(request.content))
        inner = {f: [] for f in provider._FIELDS}
        inner.update(
            homepage=None,
            visit={"hours": "10~18시", "source_ids": ["s1"]},
            sources=[{**SOURCE, "url": "s1"}],
        )
        body = json.dumps(
            dict(
                detailed_research_content=json.dumps(inner),
                gemini_enriched_description=None,
                source_notes=[],
            )
        )
        if model == "gpt-6-luna":
            block = dict(
                type="output_text",
                text=body,
                annotations=[dict(type="url_citation", url=SOURCE["url"])],
            )
            payload = dict(
                status="completed",
                output=[
                    dict(type="message", status="completed", role="assistant", content=[block])
                ],
            )
        else:
            block = dict(
                type="text",
                text=body,
                citations=[dict(type="web_search_result_location", url=SOURCE["url"])],
            )
            payload = dict(
                type="message", role="assistant", stop_reason="end_turn", content=[block]
            )
        return httpx.Response(200, json=payload)

    offline = partial(provider.ai_search.search, transport=httpx.MockTransport(respond))
    monkeypatch.setattr(provider.ai_search, "search", offline)
    result = asyncio.run(provider.research_place("본점", "서울", "cafe", sorted(provider._FIELDS)))
    assert len(requests) == 1
    req = requests[0]
    prompt = req["input"] if "input" in req else req["messages"][0]["content"]
    assert "source_notes" in prompt and "source_notes" in (req.get("instructions") or req["system"])
    assert result["sources"] == [SOURCE]
    assert result["visit"]["source_ids"] == ["s1"]
    assert result["photos"] == []


@pytest.mark.parametrize("scope", ["full", "partial", None, "unknown"])
def test_closure_scope(scope):
    data = {
        **BASE,
        "sources": [SOURCE],
        "notices": [dict(text="공사", closure_scope=scope, source_ids=["s1"])],
    }
    if scope == "unknown":
        with pytest.raises(ValueError):
            provider.validate_result(data)
    else:
        assert provider.validate_result(data)["notices"][0]["closure_scope"] == scope
