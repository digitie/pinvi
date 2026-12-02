"""`GET /features/{id}/detail-card` 통합 테스트 — kind별 투영 + 옵트인 enrichment(ADR-056)."""

from __future__ import annotations

import asyncio
from typing import Any

import httpx
import pytest

from app.clients.kakao_local import get_kakao_local_client
from app.clients.kor_travel_map import get_kor_travel_map_client
from app.clients.naver_local import get_naver_local_client
from app.main import app

pytestmark = pytest.mark.asyncio


class _FakeMapClient:
    """Map user 표면(`FeatureDetailResponse`)을 흉내내는 fake.

    기본 payload에는 `status`가 **없다** — Map 3축 feature state cutover(`1f2bdc3a feat(api):
    complete feature state cutover`)로 user 표면에서 삭제됐고 대체 필드가 없다. `extra`로
    구 스냅샷/오염된 upstream을 재현해 "새어 나오지 않음"을 검사한다.
    """

    def __init__(self, *, extra: dict[str, Any] | None = None) -> None:
        self._extra = extra or {}

    async def get_feature(self, feature_id: str) -> dict[str, Any] | None:
        if feature_id == "missing":
            return None
        return {
            "feature_id": feature_id,
            "kind": "place",
            "name": "스타벅스 광안리",
            "category": "카페",
            "lon": 129.12,
            "lat": 35.15,
            "address": {"road": "부산 광안로 1"},
            "marker_color": "P-07",
            "marker_icon": "cafe",
            "urls": {"homepage": "https://sb.example"},
            "detail": {"phone": "051-000-0000"},
            "updated_at": "2026-06-10T12:00:00+09:00",
            **self._extra,
        }


class _FakeKakao:
    async def search_keyword(self, **kwargs: Any) -> dict[str, Any]:
        return {
            "documents": [
                {
                    "id": "k1",
                    "place_name": "스타벅스 광안리점",
                    "address_name": "부산 수영구",
                    "x": "129.1201",
                    "y": "35.1501",
                    "phone": "051-111-2222",
                    "place_url": "http://place.map.kakao.com/k1",
                }
            ]
        }


def _override(*, kakao: Any = None, naver: Any = None, map_extra: Any = None) -> None:
    app.dependency_overrides[get_kor_travel_map_client] = lambda: _FakeMapClient(extra=map_extra)
    app.dependency_overrides[get_kakao_local_client] = lambda: kakao
    app.dependency_overrides[get_naver_local_client] = lambda: naver


def _clear() -> None:
    for dep in (get_kor_travel_map_client, get_kakao_local_client, get_naver_local_client):
        app.dependency_overrides.pop(dep, None)


async def test_detail_card_projects_place_without_providers(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _ = verified_user
    _override()
    try:
        resp = await client.get("/features/place:1/detail-card", cookies=auth_cookies(user_id))
        assert resp.status_code == 200, resp.text
        data = resp.json()["data"]
        assert data["kind"] == "place"
        assert data["address_line"] == "부산 광안로 1"
        assert data["phone"] == "051-000-0000"
        assert data["homepage_url"] == "https://sb.example"
        # 기본은 외부 호출 없음.
        assert data["enrichment"] == []
        assert data["degraded_providers"] == []
        # 원본 불투명 dict는 노출하지 않는다.
        assert "detail" not in data
        assert "urls" not in data
        # Map user 표면에 `status`가 없고(3축 cutover `1f2bdc3a`) 공개 응답 키에서도 제거했다(T-VN-42).
        assert "status" not in data
    finally:
        _clear()


async def test_detail_card_never_leaks_upstream_status(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    """upstream payload에 `status`가 섞여 있어도 공개 응답으로 새어 나가지 않는다.

    구 스냅샷처럼 upstream에 `status`를 일부러 섞어 두고, 그 값이 공개 응답 키로 나타나지
    않는지를 wire 레벨에서 고정한다(T-VN-42). 선언만 되돌리는 회귀는
    `tests/unit/test_feature_schemas.py`의 필드 집합 등호 게이트가 먼저 잡고, 투영만 되돌리는
    경우는 필드가 없어 pydantic이 값을 버리므로 새어 나갈 값 자체가 없다.
    """
    user_id, _ = verified_user
    _override(map_extra={"status": "active"})
    try:
        resp = await client.get("/features/place:1/detail-card", cookies=auth_cookies(user_id))
        assert resp.status_code == 200, resp.text
        data = resp.json()["data"]
        assert "status" not in data
    finally:
        _clear()


async def test_detail_card_opt_in_enrichment_matches(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _ = verified_user
    _override(kakao=_FakeKakao())
    try:
        resp = await client.get(
            "/features/place:1/detail-card?providers=kakao", cookies=auth_cookies(user_id)
        )
        assert resp.status_code == 200, resp.text
        data = resp.json()["data"]
        assert len(data["enrichment"]) == 1
        row = data["enrichment"][0]
        assert row["provider"] == "kakao"
        assert row["matched"] is True
        assert row["phone"] == "051-111-2222"
        assert row["provider_url"] == "http://place.map.kakao.com/k1"
    finally:
        _clear()


async def test_detail_card_degrades_when_provider_absent(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _ = verified_user
    # kakao/naver client 미주입(None) → degrade.
    _override()
    try:
        resp = await client.get(
            "/features/place:1/detail-card?providers=kakao,naver", cookies=auth_cookies(user_id)
        )
        assert resp.status_code == 200, resp.text
        data = resp.json()["data"]
        assert "kakao" in data["degraded_providers"]
        assert "naver" in data["degraded_providers"]
        assert data["enrichment"] == []
    finally:
        _clear()


async def test_detail_card_404_when_missing(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _ = verified_user
    _override()
    try:
        resp = await client.get("/features/missing/detail-card", cookies=auth_cookies(user_id))
        assert resp.status_code == 404, resp.text
    finally:
        _clear()


async def test_detail_card_projects_canonical_map_event_period_and_venue(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
) -> None:
    user_id, _ = verified_user
    _override(
        map_extra={
            "kind": "event",
            "name": "국가유산 행사",
            "category": "01090000",
            "detail": {
                "starts_on": "2026-11-01",
                "ends_on": "2026-11-03",
                "venue_name": "종묘",
                "start_date": "2025-11-01",
                "end_date": "2025-11-03",
                "venue": "구 장소",
            },
        }
    )
    try:
        response = await client.get("/features/event:1/detail-card", cookies=auth_cookies(user_id))
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert data["kind"] == "event"
        assert (data["start_date"], data["end_date"], data["venue"]) == (
            "2026-11-01",
            "2026-11-03",
            "종묘",
        )
        assert data["marker_color"] == "P-07"
        assert "detail" not in data
    finally:
        _clear()


async def test_detail_card_slow_map_is_bounded_503(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, monkeypatch: Any
) -> None:
    from app.api.v1 import features

    cancelled = asyncio.Event()

    class SlowMap(_FakeMapClient):
        async def get_feature(self, feature_id: str) -> dict[str, Any] | None:
            try:
                await asyncio.Event().wait()
            finally:
                cancelled.set()
            return None

    monkeypatch.setattr(features, "_DETAIL_CARD_BUDGET_SECONDS", 0.03, raising=False)
    _override()
    app.dependency_overrides[get_kor_travel_map_client] = lambda: SlowMap()
    try:
        response = await asyncio.wait_for(
            client.get("/features/place:1/detail-card", cookies=auth_cookies(verified_user[0])), 2
        )
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "FEATURE_SERVICE_UNAVAILABLE"
        assert cancelled.is_set()
    finally:
        _clear()


async def test_detail_card_category_timeout_preserves_base_card(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, monkeypatch: Any
) -> None:
    from app.api.v1 import features

    async def slow_labels(_: Any) -> Any:
        await asyncio.Event().wait()

    monkeypatch.setattr(features, "_DETAIL_CARD_BUDGET_SECONDS", 0.03, raising=False)
    monkeypatch.setattr(features, "get_category_labels", slow_labels)
    _override(map_extra={"category": "02020100"})
    try:
        response = await asyncio.wait_for(
            client.get("/features/place:1/detail-card", cookies=auth_cookies(verified_user[0])), 2
        )
        assert response.status_code == 200
        card = response.json()["data"]
        assert card["name"] == "스타벅스 광안리"
        assert card["phone"] == "051-000-0000"
        assert card["category_label"] is None
        assert card["degraded_providers"] == ["category_labels"]
    finally:
        _clear()


async def test_detail_card_provider_timeout_keeps_completed_enrichment(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, monkeypatch: Any
) -> None:
    from app.api.v1 import features

    class SlowNaver:
        async def search_local(self, **kwargs: Any) -> dict[str, Any]:
            await asyncio.Event().wait()
            return {}

    monkeypatch.setattr(features, "_DETAIL_CARD_BUDGET_SECONDS", 0.03, raising=False)
    _override(kakao=_FakeKakao(), naver=SlowNaver())
    try:
        response = await asyncio.wait_for(
            client.get(
                "/features/place:1/detail-card?providers=kakao,naver",
                cookies=auth_cookies(verified_user[0]),
            ),
            2,
        )
        assert response.status_code == 200
        card = response.json()["data"]
        assert [row["provider"] for row in card["enrichment"]] == ["kakao"]
        assert card["degraded_providers"] == ["naver"]
    finally:
        _clear()


@pytest.mark.parametrize("catalog_present", [True, False])
async def test_detail_card_unknown_code_is_not_catalog_failure(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    monkeypatch: Any,
    catalog_present: bool,
) -> None:
    from app.api.v1 import features
    from app.services.category_labels import CategoryLabels

    async def labels(_: Any) -> CategoryLabels:
        return CategoryLabels({"02020100": "카페"} if catalog_present else {})

    monkeypatch.setattr(features, "get_category_labels", labels)
    _override(map_extra={"category": "99999999"})
    try:
        response = await client.get(
            "/features/place:1/detail-card", cookies=auth_cookies(verified_user[0])
        )
        assert response.status_code == 200
        card = response.json()["data"]
        assert card["category_label"] is None
        assert card["degraded_providers"] == ([] if catalog_present else ["category_labels"])
    finally:
        _clear()


async def test_detail_card_request_cancellation_is_not_partial_success(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    entered = asyncio.Event()

    class SlowMap(_FakeMapClient):
        async def get_feature(self, feature_id: str) -> dict[str, Any] | None:
            entered.set()
            await asyncio.Event().wait()
            return None

    _override()
    app.dependency_overrides[get_kor_travel_map_client] = lambda: SlowMap()
    task = asyncio.create_task(
        client.get("/features/place:1/detail-card", cookies=auth_cookies(verified_user[0]))
    )
    try:
        await asyncio.wait_for(entered.wait(), 2)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    finally:
        if not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        _clear()


async def test_parallel_enrichment_keeps_fast_second_provider_and_cancels_first(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, monkeypatch: Any
) -> None:
    from app.api.v1 import features as module

    monkeypatch.setattr(module, "_DETAIL_CARD_BUDGET_SECONDS", 0.12)
    started: set[str] = set()
    cancelled: set[str] = set()

    class SlowKakao:
        async def search_keyword(self, **kwargs: Any) -> dict[str, Any]:
            started.add("kakao")
            try:
                await asyncio.sleep(10)
                return {"documents": []}
            finally:
                cancelled.add("kakao")

    class FastNaver:
        async def search_local(self, **kwargs: Any) -> dict[str, Any]:
            started.add("naver")
            return {"items": []}

    _override(kakao=SlowKakao(), naver=FastNaver())
    try:
        resp = await client.get(
            "/features/place:1/detail-card?providers=kakao,naver",
            cookies=auth_cookies(verified_user[0]),
        )
        assert resp.status_code == 200
        card = resp.json()["data"]
        assert started == {"kakao", "naver"}
        assert [row["provider"] for row in card["enrichment"]] == ["naver"]
        assert card["degraded_providers"] == ["kakao"]
        assert cancelled == {"kakao"}
    finally:
        _clear()


async def test_parallel_enrichment_starts_both_and_retains_request_order(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, monkeypatch: Any
) -> None:
    from app.api.v1 import features as module

    monkeypatch.setattr(module, "_DETAIL_CARD_BUDGET_SECONDS", 0.25)
    kakao_started, naver_started = asyncio.Event(), asyncio.Event()

    class BarrierKakao:
        async def search_keyword(self, **kwargs: Any) -> dict[str, Any]:
            kakao_started.set()
            await naver_started.wait()
            return {"documents": []}

    class BarrierNaver:
        async def search_local(self, **kwargs: Any) -> dict[str, Any]:
            naver_started.set()
            await kakao_started.wait()
            return {"items": []}

    _override(kakao=BarrierKakao(), naver=BarrierNaver())
    try:
        resp = await client.get(
            "/features/place:1/detail-card?providers=naver,kakao",
            cookies=auth_cookies(verified_user[0]),
        )
        assert resp.status_code == 200
        card = resp.json()["data"]
        assert [row["provider"] for row in card["enrichment"]] == ["naver", "kakao"]
        assert card["degraded_providers"] == []
    finally:
        _clear()


async def test_parallel_enrichment_orders_absent_and_timed_out_providers(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, monkeypatch: Any
) -> None:
    from app.api.v1 import features as module

    monkeypatch.setattr(module, "_DETAIL_CARD_BUDGET_SECONDS", 0.08)

    class SlowKakao:
        async def search_keyword(self, **kwargs: Any) -> dict[str, Any]:
            await asyncio.sleep(10)
            return {"documents": []}

    _override(kakao=SlowKakao(), naver=None)
    try:
        resp = await client.get(
            "/features/place:1/detail-card?providers=kakao,naver",
            cookies=auth_cookies(verified_user[0]),
        )
        assert resp.status_code == 200
        assert resp.json()["data"]["degraded_providers"] == ["kakao", "naver"]
    finally:
        _clear()


async def test_parallel_enrichment_caller_cancellation_cleans_both_tasks(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    ready = {"kakao": asyncio.Event(), "naver": asyncio.Event()}
    cancelled: set[str] = set()

    async def block(provider: str) -> dict[str, Any]:
        ready[provider].set()
        try:
            await asyncio.sleep(10)
            return {}
        finally:
            await asyncio.sleep(0.01)
            cancelled.add(provider)

    class BlockingKakao:
        async def search_keyword(self, **kwargs: Any) -> dict[str, Any]:
            return await block("kakao")

    class BlockingNaver:
        async def search_local(self, **kwargs: Any) -> dict[str, Any]:
            return await block("naver")

    _override(kakao=BlockingKakao(), naver=BlockingNaver())
    task = asyncio.create_task(
        client.get(
            "/features/place:1/detail-card?providers=kakao,naver",
            cookies=auth_cookies(verified_user[0]),
        )
    )
    try:
        async with asyncio.timeout(0.5):
            await ready["kakao"].wait()
            await ready["naver"].wait()
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert cancelled == {"kakao", "naver"}
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
        _clear()


@pytest.mark.parametrize("failure", ["invalid_json", "invalid_collection", "projection"])
async def test_parallel_enrichment_isolates_malformed_optional_provider(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, monkeypatch: Any, failure: str
) -> None:
    from app.api.v1 import features as module

    original = module.best_match_enrichment

    def project(provider: str, **kwargs: Any) -> Any:
        if failure == "projection" and provider == "kakao":
            raise ValueError("fixture projection failure")
        return original(provider, **kwargs)

    class MalformedKakao:
        async def search_keyword(self, **kwargs: Any) -> dict[str, Any]:
            if failure == "invalid_json":
                raise ValueError("fixture invalid JSON")
            return {"documents": 42} if failure == "invalid_collection" else {"documents": []}

    class FastNaver:
        async def search_local(self, **kwargs: Any) -> dict[str, Any]:
            return {"items": []}

    monkeypatch.setattr(module, "best_match_enrichment", project)
    _override(kakao=MalformedKakao(), naver=FastNaver())
    try:
        resp = await client.get(
            "/features/place:1/detail-card?providers=kakao,naver",
            cookies=auth_cookies(verified_user[0]),
        )
        assert resp.status_code == 200
        card = resp.json()["data"]
        assert card["name"] == "스타벅스 광안리"
        assert [row["provider"] for row in card["enrichment"]] == ["naver"]
        assert card["degraded_providers"] == ["kakao"]
    finally:
        _clear()


async def test_parallel_enrichment_uses_remaining_whole_card_budget(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, monkeypatch: Any
) -> None:
    from app.api.v1 import features as module

    monkeypatch.setattr(module, "_DETAIL_CARD_BUDGET_SECONDS", 0.16)
    cancelled = asyncio.Event()

    class SlowMap(_FakeMapClient):
        async def get_feature(self, feature_id: str) -> dict[str, Any] | None:
            await asyncio.sleep(0.10)
            return await super().get_feature(feature_id)

    class SlowKakao:
        async def search_keyword(self, **kwargs: Any) -> dict[str, Any]:
            try:
                await asyncio.sleep(0.10)
                return {"documents": []}
            finally:
                cancelled.set()

    class FastNaver:
        async def search_local(self, **kwargs: Any) -> dict[str, Any]:
            return {"items": []}

    _override(kakao=SlowKakao(), naver=FastNaver())
    app.dependency_overrides[get_kor_travel_map_client] = lambda: SlowMap()
    try:
        resp = await client.get(
            "/features/place:1/detail-card?providers=kakao,naver",
            cookies=auth_cookies(verified_user[0]),
        )
        assert resp.status_code == 200
        card = resp.json()["data"]
        assert [row["provider"] for row in card["enrichment"]] == ["naver"]
        assert card["degraded_providers"] == ["kakao"]
        assert cancelled.is_set()
    finally:
        _clear()


_WIKI_REVISION = "https://ko.wikipedia.org/w/index.php?oldid=38000000"
_WIKI_SUPPLEMENTS = [
    # Map ADR-133 판별 union — provider 항목은 아직 건너뛴다.
    {"source": "provider", "visitor_info": {"source": "tourapi", "description": "보조 원천"}},
    {
        "source": "wikipedia",
        "language": "ko",
        "title": "광안리해수욕장",
        "source_url": "https://ko.wikipedia.org/wiki/%EA%B4%91%EC%95%88%EB%A6%AC",
        "revision_id": 38000000,
        "revision_url": _WIKI_REVISION,
        "revision_timestamp": "2026-10-02T11:20:00+00:00",
        "wikidata_id": "Q12345",
        "attribution": "위키백과 '광안리해수욕장' 문서 도입부 발췌(평문) · CC BY-SA 4.0",
        "license": {
            "kind": "cc_by_sa_4_0",
            "name": "CC BY-SA 4.0",
            "url": "https://creativecommons.org/licenses/by-sa/4.0/deed.ko",
            "attribution_required": True,
            "share_alike": True,
            "derivatives_allowed": True,
            "commercial_allowed": True,
        },
        "description": "광안리해수욕장은 부산광역시 수영구에 있는 해수욕장이다.",
        "truncated_fields": [],
        "retrieved_at": "2026-11-29T03:10:00+09:00",
    },
]


async def test_detail_card_wikipedia_follows_env_kill_switch(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """`PINVI_WIKIPEDIA_ENABLED`(env) 그대로 — 켜면 공개 응답에 위키백과 1건(출처 = 보여 준 판), 끄면 빈 목록."""
    from app.core.config import Settings
    from app.services import source_introduction

    user_id, _ = verified_user
    _override(map_extra={"visitor_info_supplements": _WIKI_SUPPLEMENTS})
    try:
        for raw, expected in (("true", 1), ("false", 0)):
            monkeypatch.setenv("PINVI_WIKIPEDIA_ENABLED", raw)
            enabled = Settings(_env_file=None).pinvi_wikipedia_enabled
            monkeypatch.setattr(source_introduction.settings, "pinvi_wikipedia_enabled", enabled)
            resp = await client.get("/features/place:1/detail-card", cookies=auth_cookies(user_id))
            assert resp.status_code == 200, resp.text
            supplements = resp.json()["data"]["introduction_supplements"]
            assert len(supplements) == expected
            if expected:
                assert supplements[0]["revision_url"] == _WIKI_REVISION
                assert supplements[0]["attribution"].endswith(
                    "문서 도입부 발췌(평문) · CC BY-SA 4.0"
                )
    finally:
        _clear()


class _FakeMapClientWithAreas(_FakeMapClient):
    def __init__(self) -> None:
        super().__init__()
        self.area_calls: list[str] = []

    async def get_feature_containing_areas(
        self, feature_id: str, *, area_kinds: Any = (), page_size: int = 10
    ) -> list[dict[str, Any]]:
        self.area_calls.append(feature_id)
        return [
            {"feature_id": "a1", "name": "북한산 국립공원", "area_kind": "national_park"},
            {"feature_id": "h1", "name": "낙석", "area_kind": "hazard_zone"},
        ]


async def test_detail_card_containing_areas_follow_the_flag(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """플래그가 꺼져 있으면 Map을 부르지 않고, 켜면 카드에 구역이 실린다(Map 재적재 뒤에만 켠다)."""
    from app.api.v1 import features as features_api

    user_id, _ = verified_user
    fake = _FakeMapClientWithAreas()
    app.dependency_overrides[get_kor_travel_map_client] = lambda: fake
    app.dependency_overrides[get_kakao_local_client] = lambda: None
    app.dependency_overrides[get_naver_local_client] = lambda: None
    try:
        monkeypatch.setattr(features_api.settings, "pinvi_map_containing_areas_enabled", False)
        off = await client.get("/features/place:1/detail-card", cookies=auth_cookies(user_id))
        assert off.status_code == 200, off.text
        assert off.json()["data"]["containing_areas"] == []
        assert fake.area_calls == []

        monkeypatch.setattr(features_api.settings, "pinvi_map_containing_areas_enabled", True)
        on = await client.get("/features/place:1/detail-card", cookies=auth_cookies(user_id))
        assert on.status_code == 200, on.text
        data = on.json()["data"]
        assert [
            (row["feature_id"], row["name"], row["area_kind"]) for row in data["containing_areas"]
        ] == [("a1", "북한산 국립공원", "national_park"), ("h1", "낙석", "hazard_zone")]
        assert data["degraded_providers"] == []
        assert fake.area_calls == ["place:1"]
    finally:
        _clear()


_AIRPORT_REF = {"kind": "airport", "iata_code": "GMP", "icao_code": "RKSS"}
_STATION_REF = {
    "kind": "rail_station",
    "anchor_identity_key": "서울교통공사|1호선|133|서울역",
    "lines": [
        {"identity_key": "kric_general_portal:NAT010000", "source": "kric_general_portal"},
        {
            "identity_key": "서울교통공사|1호선|133|서울역",
            "source": "kric_public_file",
            "operator_name": "서울교통공사",
            "line_name": "1호선",
            "station_number": "133",
        },
    ],
}


def _transport_exports(enabled: bool) -> list[httpx.Request]:
    from app.clients.kor_travel_transport import (
        KorTravelTransportClient,
        get_optional_kor_travel_transport_client,
    )

    calls: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(500)

    exports = KorTravelTransportClient(
        httpx.AsyncClient(base_url="http://transport.test", transport=httpx.MockTransport(record)),
        service_token="svc",
    )
    app.dependency_overrides[get_optional_kor_travel_transport_client] = lambda: (
        exports if enabled else None
    )
    return calls


def _clear_transport() -> None:
    from app.clients.kor_travel_transport import get_optional_kor_travel_transport_client

    app.dependency_overrides.pop(get_optional_kor_travel_transport_client, None)


@pytest.mark.parametrize("enabled", [True, False])
async def test_detail_card_airport_ref_and_availability(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, enabled: bool
) -> None:
    """공항 카드는 `transport_ref`를 싣고, transport 설정이 있을 때만 원천 직결 상세를 켠다(ADR-086).

    카드 경로는 transport를 부르지 않는다 — 웹이 그 칸을 열 때 부른다.
    """
    user_id, _ = verified_user
    _override(map_extra={"name": "김포국제공항", "transport_ref": _AIRPORT_REF})
    calls = _transport_exports(enabled)
    try:
        resp = await client.get("/features/place:1/detail-card", cookies=auth_cookies(user_id))
        assert resp.status_code == 200, resp.text
        data = resp.json()["data"]
        assert data["transport_ref"] == _AIRPORT_REF
        assert data["airport_insights_available"] is enabled
        assert data["station_timetable_available"] is False
        assert calls == []
    finally:
        _clear()
        _clear_transport()


async def test_detail_card_station_marks_general_rail_lines_unsupported(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _ = verified_user
    _override(map_extra={"name": "서울역", "transport_ref": _STATION_REF})
    _transport_exports(True)
    try:
        resp = await client.get("/features/place:1/detail-card", cookies=auth_cookies(user_id))
        data = resp.json()["data"]
        lines = data["transport_ref"]["lines"]
        assert [(line["identity_key"], line["timetable_supported"]) for line in lines] == [
            ("kric_general_portal:NAT010000", False),
            ("서울교통공사|1호선|133|서울역", True),
        ]
        assert data["station_timetable_available"] is True
        assert data["airport_insights_available"] is False
    finally:
        _clear()
        _clear_transport()


async def test_detail_card_general_rail_only_station_has_no_timetable(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _ = verified_user
    ref = {**_STATION_REF, "lines": _STATION_REF["lines"][:1]}
    ref["anchor_identity_key"] = "kric_general_portal:NAT010000"
    _override(map_extra={"name": "익산역", "transport_ref": ref})
    _transport_exports(True)
    try:
        resp = await client.get("/features/place:1/detail-card", cookies=auth_cookies(user_id))
        data = resp.json()["data"]
        assert data["transport_ref"]["kind"] == "rail_station"
        assert data["station_timetable_available"] is False
    finally:
        _clear()
        _clear_transport()


@pytest.mark.parametrize(
    "raw",
    [
        None,
        {"kind": "bus_terminal", "terminal_id": "x"},
        {"kind": "airport", "iata_code": "gm"},
        "GMP",
    ],
)
async def test_detail_card_ignores_missing_or_unknown_transport_ref(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, raw: Any
) -> None:
    user_id, _ = verified_user
    _override(map_extra={"transport_ref": raw})
    _transport_exports(True)
    try:
        resp = await client.get("/features/place:1/detail-card", cookies=auth_cookies(user_id))
        assert resp.status_code == 200, resp.text
        data = resp.json()["data"]
        assert data["transport_ref"] is None
        assert data["airport_insights_available"] is False
        assert data["station_timetable_available"] is False
    finally:
        _clear()
        _clear_transport()
