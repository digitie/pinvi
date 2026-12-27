import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from pydantic import SecretStr

from app.services import place_ai_provider as provider

BASE = {"category": "cafe", "checked_at": "2026-12-27T12:00:00+09:00"}
SOURCE = {"id": "s1", "title": "본점", "url": "https://example.org/store"}
HOURS = {
    "timezone": "Asia/Seoul",
    "periods": [{"open": {"day": 6, "time": "2000"}, "close": {"day": 0, "time": "0100"}}],
    "special_days": [{"date": "2027-01-02", "is_closed": True}],
    "partial": True,
}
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
        SimpleNamespace(place_ai_model="claude-haiku-5-5", place_ai_api_key=SecretStr("dummy")),
    )
    result = SimpleNamespace(
        detailed_research_content=json.dumps(
            {"sources": [{**SOURCE, "url": "example.org/store"}], "menus": [MENU]}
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


@pytest.mark.parametrize(
    "model,case",
    [
        ("claude-haiku-5-5", "ok"),
        *[
            ("gpt-6-luna", case)
            for case in ("ok", "mixed", "searching", "annotation", "large", "secret")
        ],
    ],
)
def test_installed_common_search(monkeypatch, model, case):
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
            visit={"source_ids": ["s1"]},
            sources=[{**SOURCE, "url": "example.org/store"}],
        )
        body = json.dumps(
            dict(
                detailed_research_content=json.dumps(inner),
                opening_hours=HOURS,
                gemini_enriched_description=None,
                source_notes=[],
            )
        )
        if model == "gpt-6-luna":
            assert requests[-1]["include"] == ["web_search_call.action.sources"]
            assert requests[-1]["reasoning"] == {"effort": "low"}
            if case == "secret":
                body = body.replace("example.org/store", r"example.org/offline-\u0070laceholder")

            def search_call(status, url):
                return dict(
                    type="web_search_call",
                    status=status,
                    action={"type": "search", "sources": [{"type": "url", "url": url}]},
                )

            other = "https://example.org/other"
            completed = other if case in ("searching", "annotation") else SOURCE["url"]
            calls = [search_call("completed", completed)]
            if case in ("mixed", "searching"):
                calls.append(
                    search_call("searching", SOURCE["url"] if case == "searching" else other)
                )
            block = dict(
                type="output_text",
                text=body,
                annotations=[dict(type="url_citation", url=SOURCE["url"])]
                if case == "annotation"
                else [],
            )
            payload = dict(
                status="completed",
                output=[
                    *calls,
                    dict(type="message", status="completed", role="assistant", content=[block]),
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
        if case == "large":
            return httpx.Response(200, content=json.dumps(payload).encode().ljust(1024 * 1024 + 1))
        return httpx.Response(200, json=payload)

    common_search = provider.ai_search.search

    async def offline(**kwargs):
        mock = httpx.MockTransport(respond)
        if model == "gpt-6-luna":
            assert isinstance(kwargs["transport"], provider.EvidenceTransport)
            kwargs["transport"].inner = mock
        else:
            assert "transport" not in kwargs
            kwargs["transport"] = mock
        return await common_search(**kwargs)

    monkeypatch.setattr(provider.ai_search, "search", offline)

    def run():
        return asyncio.run(
            provider.research_place("본점", "서울", "cafe", sorted(provider._FIELDS))
        )

    if case in ("annotation", "searching"):
        with pytest.raises(ValueError, match="Unknown citation"):
            run()
        return
    if case in ("large", "secret"):
        with pytest.raises(provider.ai_search.SearchError) as exc:
            run()
        assert "offline-placeholder" not in str(exc.value)
        return
    result = run()
    assert len(requests) == 1
    req = requests[0]
    prompt = req["input"] if "input" in req else req["messages"][0]["content"]
    assert "source_notes" in prompt and "source_notes" in (req.get("instructions") or req["system"])
    assert result["sources"] == [SOURCE]
    assert json.loads(prompt.splitlines()[-1])["name"] == "본점"
    assert "최상위 opening_hours" in prompt and "special_days" in prompt
    assert '"hours":' not in prompt and len(prompt) <= 16384
    assert result["visit"]["source_ids"] == ["s1"]
    assert result["visit"]["opening_hours"] == HOURS
    assert result["visit"]["hours"] is None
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


@pytest.mark.parametrize(
    "patch",
    [
        {"periods": [], "special_days": []},
        {"open_now": True},
        {"timezone": "bad/zone"},
        {"periods": [{"open": {"day": 1, "time": "2460"}}]},
        {"periods": HOURS["periods"] * 2},
        {"special_days": [{"date": "2027-01-03", "periods": HOURS["periods"]}]},
    ],
)
def test_invalid_common_schedule(patch):
    with pytest.raises(ValueError):
        provider.validate_result(
            {
                **BASE,
                "sources": [SOURCE],
                "visit": {"source_ids": ["s1"], "opening_hours": {**HOURS, **patch}},
            }
        )


def test_common_hours_from_model_only(monkeypatch):
    monkeypatch.setattr(
        provider,
        "settings",
        SimpleNamespace(place_ai_model="claude-haiku-5-5", place_ai_api_key=SecretStr("dummy")),
    )
    response = SimpleNamespace(source_notes=(SOURCE["url"],), opening_hours=HOURS)
    search = AsyncMock(return_value=response)
    monkeypatch.setattr(provider.ai_search, "search", search)
    exhibition = dict(
        id="one",
        title="전시",
        description="작품",
        permanent=True,
        source_ids=["s1"],
        opening_hours={**HOURS, "periods": []},
    )

    def run(visit, show=exhibition):
        response.detailed_research_content = json.dumps(
            dict(visit=visit, exhibitions=[show], sources=[SOURCE])
        )
        return asyncio.run(
            provider.research_place("전시장", "서울", "museum", ["visit", "exhibitions"])
        )

    cited = {"source_ids": ["s1"]}
    data = run({**cited, "parking": "북문 주차장 2시간 무료", "last_entry": "17:00"})
    assert data["visit"]["parking"] == "북문 주차장 2시간 무료"
    assert data["visit"]["last_entry"] == "17:00"
    prompt = search.await_args.kwargs["prompt"]
    assert "visit.parking" in prompt and "visit.last_entry" in prompt
    assert '"required":["parking","last_entry"]' in prompt
    assert '"confidence":{"type":"integer","minimum":1,"maximum":5}' in prompt
    data = run(cited)
    assert data["visit"]["parking"] is None and data["visit"]["last_entry"] is None
    assert data["visit"]["opening_hours"] == HOURS
    assert data["exhibitions"][0]["opening_hours"] == exhibition["opening_hours"]
    for visit in ({}, {**cited, "hours": "10-18"}, {**cited, "opening_hours": HOURS}):
        assert run(visit)["exhibitions"][0]["title"] == "전시"
    assert run(cited, {**exhibition, "hours": "10-18"})["exhibitions"][0]["hours"] is None
    response.opening_hours = None
    data = run({})
    assert data["visit"]["opening_hours"] is None
    assert data["exhibitions"][0]["opening_hours"] == exhibition["opening_hours"]


def test_missing_partial_does_not_imply_closed():
    hours = {k: v for k, v in HOURS.items() if k != "partial"}
    with pytest.raises(ValueError):
        provider.validate_result(
            {**BASE, "sources": [SOURCE], "visit": {"source_ids": ["s1"], "opening_hours": hours}}
        )


def test_infer_and_search_share_one_request(monkeypatch):
    monkeypatch.setattr(
        provider,
        "settings",
        SimpleNamespace(place_ai_model="claude-haiku-5-5", place_ai_api_key=SecretStr("dummy")),
    )
    result = SimpleNamespace(
        detailed_research_content=json.dumps(
            {
                "category": "cafe",
                "sources": [SOURCE],
                "menus": [MENU],
                "exhibitions": [],
                "homepage": dict(
                    title="wrong", url="https://example.org/unrelated", source_ids=["s1"]
                ),
            }
        ),
        source_notes=(SOURCE["url"],),
    )
    search = AsyncMock(return_value=result)
    monkeypatch.setattr(provider.ai_search, "search", search)
    data = asyncio.run(
        provider.research_place("본점", "서울", "infer", ["menus", "exhibitions", "homepage"])
    )
    search.assert_awaited_once()
    assert data["category"] == "cafe"
    assert data["homepage"] is None
    assert data["menus"][0]["name"] == "차"


def test_low_confidence_is_not_a_publication_gate():
    result = provider._supported_facts(
        {"confidence": 1, "sources": [SOURCE], "menus": [MENU]},
        ["menus"],
        "cafe",
        {SOURCE["url"]},
        None,
    )
    assert result["confidence"] == 1 and result["menus"][0]["name"] == "차"
    low = provider._supported_facts(
        {"confidence": 1, "sources": []}, ["visit"], "museum", set(), None
    )
    assert low["confidence"] == 1


@pytest.mark.parametrize("score", [0, 6, True, "3"])
def test_invalid_score_rejected(score):
    with pytest.raises(ValueError):
        provider.validate_result({**BASE, "confidence": score})
