# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 Youn-sok Choi (digitie)
"""Map 동기화 공개 범위와 전용 인증·응답 계약."""

import asyncio
import json
from copy import deepcopy
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import FastAPI
from kortravelcommon.public_enrichment import PinviPublicData
from pydantic import SecretStr, ValidationError

from app.clients.kor_travel_map_enrichment import MapEnrichmentClient
from app.core.config import Settings, settings
from app.models.place_ai import PlaceAI
from app.services import place_ai_map_sync as sync
from app.services.poi_research import poi_research_lifespan

FID = "01912345-6789-7abc-8def-0123456789ab"
TOKEN = "enrichment-" + "x" * 32


def test_public_projection_is_closed_and_preserves_confidence():
    cited = {"source_ids": ["s"]}
    data = {
        "category": "cafe",
        "confidence": 1,
        "checked_at": "2026-12-29T12:00:00+09:00",
        "classification": {"code": "02000000", "reason": "비공개"},
        "user_note": "비공개",
        "photos": [{"id": "p", "source_id": "photo_source", "url": "비공개"}],
        "sources": [
            {"id": "s", "title": "공식 안내", "url": "https://example.org/", "memo": "비공개"},
            {"id": "photo_source", "title": "비공개", "url": "https://example.org/p"},
            {"id": "media_p", "title": "비공개", "url": "https://example.org/photo"},
        ],
        "visit": {
            **cited,
            "admission": "운영시간 06:00~21:00",
            "parking": "무료",
            "note": "비공개",
        },
        "menus": [
            {**cited, "id": "m", "name": "차", "featured": True, "photo_ids": ["p"]},
            {**cited, "id": "x", "name": "정보 없음", "featured": True},
        ],
        "reservations": [{**cited, "target": "단체", "status": "required", "notes": "비공개"}],
        "exhibitions": [
            {
                **cited,
                "id": "e",
                "title": "상설전",
                "description": "작품",
                "permanent": True,
                "photo_ids": ["p"],
            }
        ],
        "homepage": None,
        "tips": [{**cited, "text": "입구는 북문"}],
        "notices": [],
        "reviews": [],
        "family": [],
    }
    before = deepcopy(data)
    result = sync._public_data(data)
    assert data == before
    assert set(result) == {
        "visit",
        "homepage",
        "menus",
        "reservations",
        "notices",
        "tips",
        "exhibitions",
        "family",
        "reviews",
        "confidence",
        "checked_at",
        "sources",
    }
    assert result["confidence"] == 1
    assert result["visit"] == {**cited, "parking": "무료", "admission": None}
    assert [m["name"] for m in result["menus"]] == ["차"]
    assert [s["id"] for s in result["sources"]] == ["s"]
    assert "비공개" not in str(result) and "photo_ids" not in str(result)


@pytest.mark.parametrize(
    "action", ["published", "no_successor", "publish", "restore", "hide", "show"]
)
def test_only_public_canonical_editions_queued(action):
    for fid, private in [(FID, False), (FID, True), ("pin:" + FID, False), (FID.upper(), False)]:
        place = PlaceAI(
            feature_id=fid, policy={"private": private}, data={"confidence": 1}, revision=7
        )
        sync.enqueue(place, action)
        if fid == FID and not private:
            assert place.policy["map_sync"] == {"pending": 7, "completed": 0}
        else:
            assert "map_sync" not in place.policy


def test_token_is_explicit_and_separate(monkeypatch):
    monkeypatch.setenv("PINVI_KOR_TRAVEL_MAP_ENRICHMENT_TOKEN", "")
    assert (
        Settings(
            _env_file=None, pinvi_kor_travel_map_service_token=TOKEN
        ).pinvi_kor_travel_map_enrichment_token
        is None
    )
    monkeypatch.setenv("PINVI_KOR_TRAVEL_MAP_ENRICHMENT_TOKEN", TOKEN)
    assert Settings(_env_file=None).pinvi_kor_travel_map_enrichment_token == SecretStr(TOKEN)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, pinvi_kor_travel_map_ai_research_token=TOKEN)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, pinvi_kor_travel_map_service_token=TOKEN)


@pytest.mark.parametrize("enabled", [True, False])
async def test_lifespan_without_paid_search(monkeypatch, enabled):
    monkeypatch.setattr(settings, "place_ai_enabled", enabled)
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_ai_research_token", None)
    monkeypatch.setattr(settings, "place_ai_api_key", None)
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_enrichment_token", None)
    worker = AsyncMock()
    monkeypatch.setattr(sync, "worker", worker)
    async with poi_research_lifespan(FastAPI()):
        await asyncio.sleep(0)
        worker.assert_not_called()
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_enrichment_token", SecretStr(TOKEN))
    async with poi_research_lifespan(FastAPI()):
        await asyncio.sleep(0)
        worker.assert_awaited_once()


@pytest.mark.parametrize(
    "status,ref,revision,expected",
    [
        (200, FID, 3, True),
        (200, FID, 4, True),
        (200, FID, 2, False),
        (200, FID, True, False),
        (200, "other", 3, False),
        (307, FID, 3, False),
        (503, FID, 3, False),
    ],
)
async def test_receipt_and_isolated_headers(status, ref, revision, expected):
    def handle(request):
        assert request.method == "PUT"
        assert str(request.url) == f"https://map.test/v1/service/features/{FID}/pinvi-enrichment"
        assert request.headers["X-Kor-Travel-Map-Service-Token"] == TOKEN
        assert "authorization" not in request.headers and "cookie" not in request.headers
        assert json.loads(request.content) == {"revision": 3, "category_code": None, "data": None}
        return httpx.Response(
            status,
            json={"data": {"feature_id": ref, "revision": revision}},
            headers={"Location": "https://other.test/"},
        )

    async with httpx.AsyncClient(
        base_url="https://map.test",
        headers={"Authorization": "Bearer private"},
        cookies={"session": "private"},
        follow_redirects=True,
        transport=httpx.MockTransport(handle),
    ) as http:
        client = MapEnrichmentClient(http, token=TOKEN)
        assert await client.put(FID, 3, None, None) is expected
        with pytest.raises(ValueError):
            await client.put(FID + "/../", 3, None, None)


def test_metadata_only_replaces_previous_facts():
    stamp = "2026-12-29T12:00:00+09:00"
    result = sync._public_data(
        {
            "category": "general",
            "checked_at": stamp,
            "confidence": 1,
            "visit": {"source_ids": ["s"], "admission": "운영시간 06:00~21:00"},
            "sources": [{"id": "s", "title": "지점", "url": "https://example.org/"}],
        }
    )
    assert result == {"confidence": 1, "checked_at": stamp, "sources": []}


def test_media_removal_preserves_only_supported_facts():
    photo = {"source_ids": ["media_1"]}
    mixed = {"source_ids": ["media_1", "s"]}
    url = "https://example.org/photo"
    result = sync._public_data(
        {
            "category": "cafe",
            "checked_at": "2026-12-29T12:00:00+09:00",
            "sources": [
                {"id": "s", "title": "공식 안내", "url": "https://example.org/"},
                {"id": "media_1", "title": "사진", "url": url},
            ],
            "visit": {**photo, "parking": "무료"},
            "homepage": {
                **mixed,
                "scope": "branch",
                "title": "본점",
                "operator": "운영자",
                "url": url,
            },
            "menus": [{**photo, "id": "m", "name": "차", "featured": True}],
            "tips": [{**mixed, "text": "마시기 전", "menu_id": "m"}, {**photo, "text": "주문"}],
            "reservations": [{**mixed, "target": "단체", "status": "required", "url": url}],
        }
    )
    assert not result.get("visit") and not result.get("homepage")
    assert not result["menus"] and not result["tips"]
    assert result["reservations"][0]["source_ids"] == ["s"]
    assert result["reservations"][0].get("url") is None
    assert [s["id"] for s in result["sources"]] == ["s"]


def test_oversized_publication_keeps_whole_facts_with_sources():
    data = {
        "category": "general",
        "checked_at": "2026-12-29T12:00:00+09:00",
        "confidence": 1,
        "sources": [
            {"id": str(i), "title": "안내" * 500, "url": f"https://example.org/{i}"}
            for i in range(100)
        ],
        "visit": {"source_ids": ["0"], "parking": "주차 가능"},
        "reviews": [{"source_ids": [str(i)], "text": "후기" * 700} for i in range(100)],
    }
    result = sync._public_data(data)
    assert PinviPublicData.model_validate(result).model_dump(exclude_unset=True) == result
    body = {"revision": 2147483647, "category_code": "04010000", "data": result}
    assert len(httpx.Request("PUT", "https://map.test", json=body).content) <= 256 * 1024
    assert result["visit"] == data["visit"] and result["confidence"] == 1
    assert 0 < len(result["reviews"]) < len(data["reviews"])
    assert result["reviews"] == data["reviews"][: len(result["reviews"])]
    assert {s["id"] for s in result["sources"]} == {r["source_ids"][0] for r in result["reviews"]}


def test_public_enrichment_to_map():
    url = "https://example.org/store?q=1&q=&q=3"
    source = {"id": "s", "title": "본점", "url": url}
    hours = {
        "timezone": "Asia/Seoul",
        "partial": False,
        "periods": [{"open": {"day": 5, "time": "2000"}, "close": {"day": 6, "time": "0200"}}],
    }
    data = {
        "checked_at": "2026-12-29T12:00:00+09:00",
        "sources": [source],
        "visit": {"source_ids": ["s"], "opening_hours": hours},
        "reservations": [{"source_ids": ["s"], "status": "required", "target": "단체", "url": url}],
    }
    raw = "https://Example.ORG:443/store?q=1&utm_id=2&q=&q=3&gclid=x#here"
    internal = {
        **data,
        "category": "cafe",
        "sources": [{**source, "url": raw}],
        "reservations": [{**data["reservations"][0], "notes": "개인 메모"}],
    }
    assert sync._public_data(internal) == data
    with pytest.raises(ValueError):
        sync._public_data({**internal, "sources": [source, {**source, "url": url + "&b=4"}]})
