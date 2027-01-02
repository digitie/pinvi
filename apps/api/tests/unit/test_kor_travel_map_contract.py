"""kor_travel_map `openapi.user.json` 계약 드리프트 게이트 (T-210e).

kor_travel_map `95d2c128`(2026-08-17 재vendor — 3축 feature state cutover `1f2bdc3a`로 user 표면 `status` 삭제,
bitemporal weather `6650aa71`로 `WeatherCardData.asof` → `selected_at` + snapshot 경로 신설)의 전체 스냅샷을 byte-for-byte
vendor하고 pinned SHA-256으로 수기 graft를 차단한다. 스냅샷(`tests/contract/kor-travel-map-openapi-user.json`)에 Pinvi user client
(`clients/kor_travel_map.py`) + 그 소비자(`api/v1/features.py`·`public.py`·`search.py`·
`admin/category_mappings.py`, `services/place_search.py`·`feature_detail.py`)가 의존하는
**경로·응답 필드**가 존재하는지, 그리고 그 필드의 **타입 계약**
(type/format/enum/array item/map value/required/nullable)이 유지되는지 검증한다(T-VN-H07B).

**profile 분리(Map `96814b2a` "split service openapi profile")**: ServiceToken 전용
batch 경로(`/v1/features/batch`)는 user profile에서 분리돼 `openapi.service.json`
소속이 됐다. user client는 여전히 그 경로를 호출하므로 본 게이트는 해당 경로·batch
schema 계약을 vendored **service** 스냅샷(`tests/contract/kor-travel-map-openapi-service.json`
— byte-핀은 `test_kor_travel_map_cache_target_contract.py` 소유)에서 검증하고, 나머지는
user 스냅샷에서 검증한다. 두 스냅샷에 모두 있는 schema는 양쪽 모두에서 계약을 고정한다
(profile 간 silent 분화 차단). 날씨 batch 경로(`/v1/features/weather/batch`)는
`kor-travel-weather` 이관(T-365, ADR-068)으로 client에서 삭제돼 더는 이 게이트가
보지 않는다. Map도 ADR-105로 weather 경로 전부와 `BeachPublicView.latest_weather`·
`FeatureSummary.weather_summary`를 OpenAPI에서 삭제했다(2026-10 재vendor).

운영: kor_travel_map 스펙이 갱신되면 스냅샷을 교체(`docs/integrations/kor-travel-map-rest-api.md`
"드리프트 게이트" 절)하고 본 테스트를 돌린다. 우리 가정이 깨졌으면 여기서 실패 → client/매핑을
맞춘다. 수기 httpx client는 kor_travel_map 권고대로 유지하되, 본 게이트로 silent drift를 막는다.
"""

from __future__ import annotations

import hashlib
import inspect
import json
import os
import re
from collections.abc import Awaitable, Callable
from contextlib import suppress
from pathlib import Path
from typing import Any

import httpx
import pytest
from pydantic import BaseModel

from app.clients.kor_travel_map import KorTravelMapClient
from app.schemas.public import (
    PublicBeachView,
    PublicFestivalMonth,
    PublicFestivalView,
    PublicMapMarker,
    PublicMapMarkerLayer,
)

_SNAPSHOT = Path(__file__).resolve().parent.parent / "contract" / "kor-travel-map-openapi-user.json"
_UPSTREAM_COMMIT = "5b7fff5dbdb3f2fc7da5e843fc6e099d8515472c"
_SNAPSHOT_SHA256 = "bf4da2ad5dbf0d0df3f88ac70336fba579319316d03149ec23dcb166001e80ed"

# service profile 스냅샷 — byte-핀·재추출 절차는 cache-target 계약 테스트
# (`test_kor_travel_map_cache_target_contract.py`)가 소유하고 본 파일은 읽기만 한다.
_SERVICE_SNAPSHOT = (
    Path(__file__).resolve().parent.parent / "contract" / "kor-travel-map-openapi-service.json"
)

# Map `96814b2a`가 user profile에서 분리한 ServiceToken 전용 경로 — user client가
# 여전히 호출하므로 계약은 service 스냅샷 기준으로 검증한다.
_SERVICE_PROFILE_PATHS: frozenset[str] = frozenset({"/v1/features/batch"})

# Pinvi user client(`clients/kor_travel_map.py`)가 호출하는 kor_travel_map 경로.
# 날씨 경로(`/v1/features/{feature_id}/weather`·`/weather/snapshot`·`/weather/batch`)는
# `kor-travel-weather`로 이관되며 T-365에서 client에서 삭제됐다(ADR-068).
_CLIENT_PATHS = [
    "/v1/features/in-bounds",
    "/v1/features/nearby",
    "/v1/features/search",
    "/v1/features/{feature_id}",
    # 상세 카드의 "○○국립공원 안"(`api/v1/features.py::_attach_containing_areas`).
    "/v1/features/{feature_id}/containing-areas",
    # 국가유산 지정·보호구역의 선(`api/v1/features.py::get_feature_heritage_zones`).
    "/v1/features/{feature_id}/boundaries",
    # 역 상세의 앞뒤 역을 장소로 잇는다(`api/v1/transport.py::_attach_station_places`).
    "/v1/features/rail-stations",
    "/v1/features/batch",  # service profile (_SERVICE_PROFILE_PATHS)
    "/v1/categories",
    "/v1/public/beaches",
    "/v1/public/beaches/map-markers",
    "/v1/public/beaches/{feature_id}",
    "/v1/public/festivals/monthly",
    "/v1/public/festivals/map-markers",
    "/v1/public/festivals/{feature_id}",
    # 추천 여행 주변 큐레이션(`services/notice_plan_highlights.py`). 큐레이션 import는 canonical
    # service snapshot을 쓰며 user-contract gate 범위 밖이다.
    "/v1/curations",
]

# 각 client 경로가 스냅샷에서 선언하는 query의 **exact** 집합. `_CONSUMED_FIELD_CONTRACTS`
# (응답 필드)와 달리 여기는 additive 변경까지 실패시키는 **엄격한 exact 핀**이며, 그게 의도다:
# FastAPI는 선언하지 않은 query를 422가 아니라 **조용히 버린다**. 그래서 producer가 query를
# 추가/삭제해도 consumer는 200을 계속 받고, 우리가 보낸 필터·시점이 먹은 척한다(응답 필드
# 드리프트와 달리 런타임 신호가 0이다). 실제 사례가 둘이다: `asof`가 사라진 뒤에도 client는
# 한동안 `?asof=`를 보내며 늘 최신 카드를 받았고, `/v1/categories`의 `active_only`가 사라진
# 뒤에도 client는 계속 그 필터를 보내며 전량 응답을 "활성만"으로 오해했다. 이 표는 그 무증상
# 클래스를 CI로 옮기는 유일한 장치라 false-red를 감수하고 exact로 둔다.
#
# **표는 `_CLIENT_PATHS` 전체를 덮어야 한다**(`test_client_query_parameter_table_is_closed`).
# 두 번째 사례가 CI를 통과한 이유가 바로 구멍이었다 — `/v1/categories`가 표에 없어서 이 게이트가
# 그 경로를 아예 보지 않았다. 면제는 두지 않는다: query가 없는 경로는 빈 집합으로 적는다(빈
# 집합은 "핀할 게 없다"가 아니라 **가장 강한 핀**이다 — query가 하나라도 생기면 red가 된다).
#
# 값은 **스냅샷이 선언한 집합**이고, client가 실제로 보내는 건 그 부분집합이다(주석으로 차이를
# 남긴다). 우리가 선언되지 않은 query를 보내지 않는지는
# `test_client_never_sends_a_query_the_snapshot_does_not_declare`가 따로 본다.
_CLIENT_QUERY_PARAMETERS: dict[str, set[str]] = {
    # 추천여행지는 provider를 반복해 보낸다. attribute는 아직 보내지 않는다.
    "/v1/features/in-bounds": {
        "min_lon",
        "min_lat",
        "max_lon",
        "max_lat",
        "kind",
        "category",
        # Map #1593(ADR-134) 포함·제외 선택자 반복 필터. client는 아직 보내지 않는다(PR-2b 소비 예정).
        "match",
        "exclude",
        "provider",
        "attribute",
        "zoom",
        "cluster_unit",
        "max_items",
        "include_geometry",
    },
    # client는 `provider`·`attribute`를 보내지 않는다.
    "/v1/features/nearby": {
        "lon",
        "lat",
        "radius_m",
        "kind",
        "category",
        "provider",
        "attribute",
        "page_size",
        "cursor",
        "sort",
    },
    # client는 `attribute`(Map ADR-121)를 보내지 않는다.
    "/v1/features/search": {
        "q",
        "min_lon",
        "min_lat",
        "max_lon",
        "max_lat",
        "kind",
        "category",
        "attribute",
        "page_size",
        "cursor",
        "include_total",
    },
    "/v1/features/{feature_id}": set(),
    "/v1/features/{feature_id}/containing-areas": {"area_kind", "page_size"},
    "/v1/features/{feature_id}/boundaries": set(),
    "/v1/features/rail-stations": {"identity_key"},
    # service profile POST 1경로 — 입력은 전부 body이고 query는 없다. 빈 집합이 "query로
    # 새는 필터가 없다"를 고정한다.
    "/v1/features/batch": set(),
    # `include_counts` 단 하나. 옛 `active_only`는 Map T-VN-04 F-1에서 제거됐고(비공개 분포
    # 노출), 애초에 item 목록이 아니라 counts 집계 기준만 바꾸던 스위치였다. Pinvi의
    # `active_only`는 이제 소비 계층이 `is_active`로 직접 거른다(`api/v1/features.py`).
    "/v1/categories": {"include_counts"},
    "/v1/public/beaches": {
        "sido_code",
        "sigungu_code",
        "q",
        "page_size",
        "cursor",
    },
    "/v1/public/beaches/map-markers": {
        "min_lon",
        "min_lat",
        "max_lon",
        "max_lat",
        "sido_code",
        "sigungu_code",
        "max_items",
    },
    "/v1/public/beaches/{feature_id}": set(),
    # bbox 4값은 Map 2026-11-17 추가(추천 여행 주변 축제).
    "/v1/public/festivals/monthly": {
        "year",
        "month",
        "sido_code",
        "sigungu_code",
        "min_lon",
        "min_lat",
        "max_lon",
        "max_lat",
        "page_size",
        "cursor",
        "include_months",
    },
    "/v1/public/festivals/map-markers": {
        "year",
        "month",
        "min_lon",
        "min_lat",
        "max_lon",
        "max_lat",
        "max_items",
    },
    "/v1/public/festivals/{feature_id}": set(),
    # client는 bbox 4값·`theme_slug`·`page_size`만 보낸다(`edition_key`/`provider_dataset_id`/
    # `q`/`cursor`는 보내지 않는다).
    "/v1/curations": {
        "theme_slug",
        "edition_key",
        "provider_dataset_id",
        "q",
        "min_lon",
        "min_lat",
        "max_lon",
        "max_lat",
        "page_size",
        "cursor",
    },
}

# Map은 브라우저용 URL 키도 명세하지만 PinVi는 서버 간 헤더만 사용한다.
_PUBLIC_SECURITY_SCHEMES = {
    "PublicApiKey": ("header", "X-KTM-API-Key"),
    "LegacyPublicApiKey": ("header", "X-Kor-Travel-Map-Api-Key"),
    "PublicBrowserKey": ("query", "key"),
    "ServiceToken": ("header", "X-Kor-Travel-Map-Service-Token"),
}
_PUBLIC_API_KEY_SECURITY = [{name: []} for name in _PUBLIC_SECURITY_SCHEMES]

# --- kor_travel_map user 표면에서 Pinvi가 실제로 소비하는 필드의 typed contract (T-VN-H07B) ---
#
# 소스(전수 감사): user client `clients/kor_travel_map.py`와 그 소비자 —
# `api/v1/features.py`(`_*_from_kor_travel_map`), `api/v1/public.py`, `api/v1/search.py`,
# `api/v1/admin/category_mappings.py`(같은 user client의 categories 소비),
# `services/place_search.py`, `services/feature_detail.py`.
# 응답 **컨테이너**(`PublicFeatureListData`/`FeaturesNearbyData`/`FeatureSearchData`/
# `CategoriesData`/`FeatureBatchData`)의 item·map value `$ref`도 함께 고정한다 — 이게 없으면
# item 계약이 컨테이너와 결합되지 않아 producer가 `items.$ref`를 갈아끼워도 통과한다.
# endpoint→컨테이너 link는 `_ENDPOINT_DATA_SCHEMAS`가 따로 고정한다(둘을 합쳐야 경로부터
# 필드까지 하나의 사슬이 된다).
# envelope `meta`도 대상이다 — client가 `meta.cluster.cluster_unit`와
# `meta.page.next_cursor`/`total`을 `data`로 re-projection해서 소비한다
# (`clients/kor_travel_map.py` `features_in_bounds`/`_thread_page`).
# 각 필드의 JSON type·format·enum·array item(type/`$ref`)·map value(`$ref`)·required·nullable을
# 스냅샷 기준으로 고정한다. 존재 검사용 `_SCHEMA_FIELDS`는 이 표에서 파생되므로 두 표가 서로
# 어긋날 수 없다(과거처럼 손으로 두 벌을 유지하지 않는다).
#
# `/v1/public/*`는 `PublicBeachView`/`PublicFestivalView`/`PublicMapMarkerLayer`.model_validate로
# **객체 전체**를 검증하므로(`api/v1/public.py`) 해당 Pydantic 모델이 선언한 모든 필드가 소비
# 대상이다 — `test_public_view_contracts_cover_every_validated_model_field`가 이를 강제한다.
#
# **exact property 집합은 의도적으로 고정하지 않는다.** producer(Map) 쪽 exact 집합·
# `additionalProperties` 고정은 T-VN-H07A(Map PR #814)가 소유한다. consumer가 이를 중복 고정하면
# Map의 무해한 additive 변경마다 Pinvi가 false-red가 된다(Map migration 0066의
# `external_component_id` 추가가 실제 사례). consumer는 "우리가 읽는 필드의 shape"만 본다.
#
# 공개 curated 표면 중 `GET /v1/curations`(추천 여행 주변 큐레이션)가 읽는 필드만 대상이다
# (`FeatureCurationGroup*`/`CurationFeatureView`/`PublicCurationItemView`). 큐레이션 import 런타임은
# 별도 canonical service snapshot 계약이 소유한다.
#
# 참고(항상 None인 방어적 read — 대응 property가 user 표면에 없어 고정할 계약이 없다):
#   * `dto.get("title")` — `_summary_from_kor_travel_map`/`_detail_from_kor_travel_map`/
#     `feature_detail.build_detail_card`/`place_search.feature_item_to_result` 네 곳 모두.
#     `FeatureSummary`/`NearbyFeatureSummary`/`FeatureDetailResponse`에 `title`이 없다.
#   * `item.get("address")` — `place_search.feature_item_to_result`. `FeatureSummary`에 없다.
#
# 소비를 끊은 필드(계약 표에 두지 않는다):
#   * `status` — Map 3축 feature state cutover(`1f2bdc3a feat(api): complete feature state
#     cutover`)로 `FeatureSummary`/`NearbyFeatureSummary`/`FeatureDetailResponse` 세 곳
#     모두에서 사라졌고 **대체 필드가 없다**(state 축은 user profile에 노출되지 않는다).
#     `features.py _summary_/_detail_from_kor_travel_map`와 `feature_detail.build_detail_card`는
#     더 이상 dto에서 읽지 않고, 한동안 남겨 뒀던 Pinvi 공개 스키마의 `status` 필드도
#     T-VN-42에서 제거했다(재도입 방지는 `tests/unit/test_feature_schemas.py`).
#
# 날씨 스키마(`WeatherCardData`/`WeatherBatchData` 등)는 T-365에서 client·계약 모두
# 삭제됐다 — 날씨는 이제 `kor-travel-weather`가 소유한다(ADR-068).
#
# 반대로 `features.py`의 `data.get("cluster_unit")`은 방어 코드가 아니다 — client가
# `meta.cluster.cluster_unit`를 `data`로 re-projection하므로 실제 값이 온다(위 `ClusterMeta` 핀).
# `data.get("next_cursor")`/`get("total")`(`public.py _page_meta`)도 같은 방식이다(`PageMeta` 핀).
_CONSUMED_FIELD_CONTRACTS: dict[str, dict[str, dict[str, Any]]] = {
    "RouteSummaryOut": {
        "route_type": {"type": "string", "required": True, "nullable": False},
        "route_idx": {"type": "string", "required": False, "nullable": True},
        "route_name": {"type": "string", "required": False, "nullable": True},
        "mountain_name": {"type": "string", "required": False, "nullable": True},
        "dataset_id": {"type": "string", "required": False, "nullable": True},
        "geometry_source": {"type": "string", "required": False, "nullable": True},
    },
    # `clients/kor_travel_map.py::get_feature_containing_areas` → `schemas/feature.ContainingArea`.
    "ContainingAreasData": {
        "items": {
            "type": "array",
            "items_ref": "ContainingAreaSummary",
            "required": True,
            "nullable": False,
        },
    },
    "ContainingAreaSummary": {
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "name": {"type": "string", "required": True, "nullable": False},
        "area_kind": {"type": "string", "required": True, "nullable": False},
        # 표시 이름(`category_label`)으로 바꿔 싣는다 — 코드 자체는 PinVi 응답에 내보내지 않는다.
        "category": {"type": "string", "required": True, "nullable": False},
    },
    # `services/place_info.py::heritage_zones`. `details`의 `is_buffer`는 자료마다 모양이 다른 칸이라 계약에 없다.
    "PlaceBoundariesData": {
        "items": {
            "type": "array",
            "items_ref": "PlaceBoundaryItem",
            "required": True,
            "nullable": False,
        },
    },
    "PlaceBoundaryItem": {
        "title": {"type": "string", "required": True, "nullable": False},
        "details": {"type": "object", "required": True, "nullable": False},
        "geometry": {"type": "object", "required": True, "nullable": False},
    },
    # `services/place_info.py::map_items` — 상세에 붙는 다른 기관의 자료.
    "PlaceSupplementGroup": {
        "dataset_key": {"type": "string", "required": True, "nullable": False},
        "source_name": {"type": "string", "required": True, "nullable": False},
        "items": {
            "type": "array",
            "items_ref": "PlaceSupplementItem",
            "required": True,
            "nullable": False,
        },
    },
    "PlaceSupplementItem": {
        "title": {"type": "string", "required": True, "nullable": False},
        "details": {"type": "object", "required": True, "nullable": False},
    },
    # `clients/kor_travel_map.py::rail_station_places` → `schemas/transport.RailStationPlace`.
    "RailStationPlacesData": {
        "items": {
            "type": "array",
            "items_ref": "RailStationPlace",
            "required": True,
            "nullable": False,
        },
    },
    "RailStationPlace": {
        "identity_key": {"type": "string", "required": True, "nullable": False},
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "lon": {"type": "number", "required": True, "nullable": True},
        "lat": {"type": "number", "required": True, "nullable": True},
    },
    # `services/notice_plan_highlights.py` `_CurationGroup`/`_CurationFeature`/`_CurationMembership`.
    "FeatureCurationGroupsData": {
        "items": {
            "type": "array",
            "items_ref": "FeatureCurationGroupView",
            "required": True,
            "nullable": False,
        },
    },
    "FeatureCurationGroupView": {
        "feature": {
            "type": "object",
            "ref": "CurationFeatureView",
            "required": True,
            "nullable": False,
        },
        "curations": {
            "type": "array",
            "items_ref": "PublicCurationItemView",
            "required": True,
            "nullable": False,
        },
    },
    "CurationFeatureView": {
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "name": {"type": "string", "required": True, "nullable": False},
        "kind": {"type": "string", "required": True, "nullable": False},
        "category": {"type": "string", "required": True, "nullable": False},
        "lon": {"type": "number", "required": True, "nullable": True},
        "lat": {"type": "number", "required": True, "nullable": True},
        "address": {"type": "object", "required": True, "nullable": False},
    },
    "PublicCurationItemView": {
        "theme_name": {"type": "string", "required": True, "nullable": False},
        "title": {"type": "string", "required": True, "nullable": False},
        "edition_key": {"type": "string", "required": True, "nullable": False},
        "item_summary": {"type": "string", "required": True, "nullable": True},
        "source_url": {"type": "string", "required": True, "nullable": True},
        "status": {
            "type": "string",
            "enum": {"candidate", "included", "rejected", "archived"},
            "required": True,
            "nullable": False,
        },
    },
    "FeatureSummary": {
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "kind": {"type": "string", "required": True, "nullable": False},
        "name": {"type": "string", "required": True, "nullable": False},
        "lon": {"type": "number", "required": True, "nullable": True},
        "lat": {"type": "number", "required": True, "nullable": True},
        "category": {"type": "string", "required": True, "nullable": False},
        "marker_color": {"type": "string", "required": False, "nullable": True},
        "marker_icon": {"type": "string", "required": False, "nullable": True},
    },
    "NearbyFeatureSummary": {
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "kind": {"type": "string", "required": True, "nullable": False},
        "name": {"type": "string", "required": True, "nullable": False},
        "lon": {"type": "number", "required": True, "nullable": False},
        "lat": {"type": "number", "required": True, "nullable": False},
        "category": {"type": "string", "required": True, "nullable": False},
        "distance_m": {"type": "number", "required": True, "nullable": False},
    },
    "ClusterSummary": {
        "cluster_key": {"type": "string", "required": True, "nullable": False},
        "lon": {"type": "number", "required": True, "nullable": False},
        "lat": {"type": "number", "required": True, "nullable": False},
        "feature_count": {"type": "integer", "required": True, "nullable": False},
    },
    "FeatureDetailResponse": {
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "kind": {"type": "string", "required": True, "nullable": False},
        "name": {"type": "string", "required": True, "nullable": False},
        "lon": {"type": "number", "required": False, "nullable": True},
        "lat": {"type": "number", "required": False, "nullable": True},
        "category": {"type": "string", "required": True, "nullable": False},
        "address": {"type": "object", "required": True, "nullable": False},
        "legal_dong_code": {"type": "string", "required": False, "nullable": True},
        "sido_code": {"type": "string", "required": False, "nullable": True},
        "sigungu_code": {"type": "string", "required": False, "nullable": True},
        "marker_color": {"type": "string", "required": False, "nullable": True},
        "marker_icon": {"type": "string", "required": False, "nullable": True},
        "urls": {"type": "object", "required": True, "nullable": False},
        "detail": {"type": "object", "required": True, "nullable": False},
        "updated_at": {
            "type": "string",
            "format": "date-time",
            "required": True,
            "nullable": False,
        },
        # Map ADR-126 방문 안내 — `services/source_introduction.py`가 출처 소개·이용 안내로,
        # `services/poi_place_details.py`가 이용시간·휴무 원문으로 읽는다.
        "visitor_info": {
            "type": "object",
            "ref": "PlaceVisitorInfo",
            "required": False,
            "nullable": True,
        },
        # Map ADR-131·133 보조 안내 — `services/source_introduction.introduction_supplements`가
        # `source`로 갈라 위키백과만 읽는다(`provider`는 알아보고 건너뛴다, PinVi ADR-082).
        "visitor_info_supplements": {
            "type": "array",
            "items_one_of_refs": {"WikipediaVisitorSupplement", "ProviderVisitorSupplement"},
            "items_discriminator_property": "source",
            "items_discriminator": {
                "wikipedia": "WikipediaVisitorSupplement",
                "provider": "ProviderVisitorSupplement",
            },
            "max_items": 10,
            "required": False,
            "nullable": False,
        },
    },
    # `services/source_introduction.wikipedia_supplement` — 하나라도 어긋나면 그 항목을 버린다(fail-closed).
    "WikipediaVisitorSupplement": {
        "source": {"type": "string", "const": "wikipedia", "required": True, "nullable": False},
        "language": {"type": "string", "const": "ko", "required": False, "nullable": False},
        "title": {"type": "string", "required": True, "nullable": False},
        "description": {"type": "string", "required": True, "nullable": False},
        "attribution": {"type": "string", "required": True, "nullable": False},
        "source_url": {"type": "string", "required": True, "nullable": False},
        "revision_id": {"type": "integer", "required": True, "nullable": False},
        "revision_url": {"type": "string", "required": True, "nullable": False},
        "license": {
            "type": "object",
            "ref": "TextContentLicense",
            "required": True,
            "nullable": False,
        },
        "truncated_fields": {
            "type": "array",
            "max_items": 1,
            "required": False,
            "nullable": False,
        },
    },
    # `_cc_by_sa_license` — 이 종류와 네 조건 값이 모두 true일 때만 보인다.
    "TextContentLicense": {
        "kind": {"type": "string", "const": "cc_by_sa_4_0", "required": True, "nullable": False},
        "attribution_required": {"type": "boolean", "required": True, "nullable": False},
        "share_alike": {"type": "boolean", "required": True, "nullable": False},
        "derivatives_allowed": {"type": "boolean", "required": True, "nullable": False},
        "commercial_allowed": {"type": "boolean", "required": True, "nullable": False},
    },
    # `introduction_supplements`가 `source`만 보고 건너뛴다 — 판별 값이 바뀌면 모르는 원천으로 샌다.
    "ProviderVisitorSupplement": {
        "source": {"type": "string", "const": "provider", "required": True, "nullable": False},
    },
    # `services/source_introduction.py`가 읽는 방문 안내 필드(Map ADR-126). 모르는 enum 값은
    # 소비 쪽에서 버리지만, 지금 아는 값이 줄거나 이름이 바뀌면 화면에서 조용히 사라지므로 고정한다.
    "PlaceVisitorInfo": {
        "source": {
            "type": "string",
            # Map 2차 원천(ADR-085 ↔ Map ADR-129·130): 관광사진 갤러리·고캠핑·해양수산부 해수욕장.
            "enum": {
                "tourapi",
                "krheritage",
                "datagokr_museum",
                "krforest_recreation_forest",
                "tourapi_photo_gallery",
                "gocamping",
                "mof_beach",
            },
            "required": True,
            "nullable": False,
        },
        "reference_date": {
            "type": "string",
            "format": "date",
            "required": False,
            "nullable": True,
        },
        "description": {"type": "string", "required": False, "nullable": True},
        "usage_hours": {"type": "string", "required": False, "nullable": True},
        "rest_days": {"type": "string", "required": False, "nullable": True},
        "parking": {"type": "string", "required": False, "nullable": True},
        "parking_fee": {"type": "string", "required": False, "nullable": True},
        "fee_text": {"type": "string", "required": False, "nullable": True},
        "discount": {"type": "string", "required": False, "nullable": True},
        "reservation": {"type": "string", "required": False, "nullable": True},
        "inquiry": {"type": "string", "required": False, "nullable": True},
        "transport": {"type": "string", "required": False, "nullable": True},
        "facilities": {"type": "string", "required": False, "nullable": True},
        "capacity": {"type": "string", "required": False, "nullable": True},
        "pet_note": {"type": "string", "required": False, "nullable": True},
        "accommodation_available": {"type": "boolean", "required": False, "nullable": True},
        "fees": {
            "type": "array",
            "items_ref": "PlaceFee",
            "max_items": 3,
            "required": False,
            "nullable": False,
        },
        "images": {
            "type": "array",
            "items_ref": "PlaceImage",
            "required": False,
            "nullable": False,
        },
        "accessibility": {
            "type": "array",
            "items_ref": "AccessibilityNote",
            "required": False,
            "nullable": False,
        },
        # 공공누리 유형 미확인 국가유산 사진(ADR-081, Map ADR-126 개정) — `_unverified_images`.
        "unverified_images": {
            "type": "array",
            "items_ref": "UnverifiedPlaceImage",
            "max_items": 30,
            "required": False,
            "nullable": False,
        },
        # 해수욕장 안내(ADR-085 ↔ Map ADR-129) — `beach_guide`가 `source == "mof_beach"`일 때만 읽는다.
        "beach": {
            "type": "object",
            "ref": "BeachProfile",
            "required": False,
            "nullable": True,
        },
    },
    "UnverifiedPlaceImage": {
        "url": {"type": "string", "required": True, "nullable": False},
        "caption": {"type": "string", "required": False, "nullable": True},
        "source_license_code": {"type": "string", "required": False, "nullable": True},
        # 유형을 모른다면서 허용을 주장하면 PinVi가 그 이미지를 뺀다 — Map은 늘 false다.
        "derivatives_allowed": {
            "type": "boolean",
            "const": False,
            "required": False,
            "nullable": False,
        },
        "commercial_allowed": {
            "type": "boolean",
            "const": False,
            "required": False,
            "nullable": False,
        },
    },
    "BeachProfile": {
        "characteristics": {"type": "string", "required": False, "nullable": True},
        "width_m": {"type": "number", "required": False, "nullable": True},
        "length_m": {"type": "number", "required": False, "nullable": True},
        "related_site_name": {"type": "string", "required": False, "nullable": True},
        "related_site_url": {"type": "string", "required": False, "nullable": True},
        "emergency_contact": {"type": "string", "required": False, "nullable": True},
    },
    "PlaceImage": {
        "url": {"type": "string", "required": True, "nullable": False},
        "caption": {"type": "string", "required": False, "nullable": True},
        "license": {
            "type": "object",
            "ref": "ContentLicense",
            "required": True,
            "nullable": False,
        },
    },
    "ContentLicense": {
        # 이미지마다의 출처 — 한국관광공사 꼴(관광사진은 "한국관광공사 (촬영자)")만 받는다(ADR-085).
        "attribution": {"type": "string", "required": True, "nullable": False},
        "kogl_type": {
            "type": "integer",
            "minimum": 0,
            "maximum": 4,
            "required": True,
            "nullable": False,
        },
        "derivatives_allowed": {"type": "boolean", "required": True, "nullable": False},
        "commercial_allowed": {"type": "boolean", "required": True, "nullable": False},
    },
    "PlaceFee": {
        "audience": {
            "type": "string",
            "enum": {"adult", "youth", "child"},
            "required": True,
            "nullable": False,
        },
        "amount_krw": {"type": "integer", "required": True, "nullable": False},
    },
    "AccessibilityNote": {
        "group": {
            "type": "string",
            "enum": {"physical", "visual", "hearing", "infant_family"},
            "required": True,
            "nullable": False,
        },
        "facility": {"type": "string", "required": True, "nullable": False},
        "label": {"type": "string", "required": True, "nullable": False},
        "text": {"type": "string", "required": True, "nullable": False},
    },
    "CategorySummary": {
        "code": {"type": "string", "required": True, "nullable": False},
        "label": {"type": "string", "required": True, "nullable": False},
        "parent_code": {"type": "string", "required": True, "nullable": True},
        "maki_icon": {"type": "string", "required": True, "nullable": False},
        "path": {"type": "array", "items_type": "string", "required": True, "nullable": False},
        "depth": {"type": "integer", "required": True, "nullable": False},
        "is_active": {"type": "boolean", "required": True, "nullable": False},
        "sort_order": {"type": "integer", "required": True, "nullable": False},
        "tier1_code": {"type": "string", "required": True, "nullable": False},
        "tier1_name": {"type": "string", "required": True, "nullable": False},
        "tier2_code": {"type": "string", "required": True, "nullable": False},
        "tier2_name": {"type": "string", "required": True, "nullable": True},
        "tier3_code": {"type": "string", "required": True, "nullable": False},
        "tier3_name": {"type": "string", "required": True, "nullable": True},
        "tier4_code": {"type": "string", "required": True, "nullable": False},
        "tier4_name": {"type": "string", "required": True, "nullable": True},
        "db_active": {"type": "boolean", "required": False, "nullable": True},
        "db_feature_count": {"type": "integer", "required": False, "nullable": True},
    },
    "FeatureBatchRequest": {
        "items": {
            "type": "array",
            "items_ref": "FeatureBatchRequestItem",
            "min_items": 1,
            "max_items": 200,
            "required": True,
            "nullable": False,
        },
        "projection": {
            "type": "string",
            "const": "trip_card",
            "required": False,
            "nullable": False,
        },
    },
    "FeatureBatchRequestItem": {
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "known_row_revision": {
            "type": "integer",
            "format": "int64",
            "minimum": 1,
            "required": False,
            "nullable": True,
        },
    },
    "FeatureBatchData": {
        "items": {
            "type": "array",
            "items_one_of_refs": {
                "FeatureBatchFoundItem",
                "FeatureBatchRetiredItem",
                "FeatureBatchSuppressedItem",
                "FeatureBatchMissingItem",
                "FeatureBatchUnchangedItem",
            },
            "items_discriminator": {
                "found": "FeatureBatchFoundItem",
                "retired": "FeatureBatchRetiredItem",
                "suppressed": "FeatureBatchSuppressedItem",
                "missing": "FeatureBatchMissingItem",
                "unchanged": "FeatureBatchUnchangedItem",
            },
            "required": True,
            "nullable": False,
        },
    },
    "FeatureBatchFoundItem": {
        "state": {
            "type": "string",
            "const": "found",
            "required": True,
            "nullable": False,
        },
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "row_revision": {
            "type": "integer",
            "minimum": 1,
            "required": True,
            "nullable": False,
        },
        "trip_card": {
            "type": "object",
            "ref": "FeatureTripCard",
            "required": True,
            "nullable": False,
        },
    },
    "FeatureBatchRetiredItem": {
        "state": {
            "type": "string",
            "const": "retired",
            "required": True,
            "nullable": False,
        },
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "row_revision": {
            "type": "integer",
            "minimum": 1,
            "required": True,
            "nullable": False,
        },
    },
    "FeatureBatchSuppressedItem": {
        "state": {
            "type": "string",
            "const": "suppressed",
            "required": True,
            "nullable": False,
        },
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "row_revision": {
            "type": "integer",
            "minimum": 1,
            "required": True,
            "nullable": False,
        },
    },
    "FeatureBatchMissingItem": {
        "state": {
            "type": "string",
            "const": "missing",
            "required": True,
            "nullable": False,
        },
        "feature_id": {"type": "string", "required": True, "nullable": False},
    },
    "FeatureBatchUnchangedItem": {
        "state": {
            "type": "string",
            "const": "unchanged",
            "required": True,
            "nullable": False,
        },
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "row_revision": {
            "type": "integer",
            "minimum": 1,
            "required": True,
            "nullable": False,
        },
    },
    "FeatureTripCard": {
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "kind": {"type": "string", "required": True, "nullable": False},
        "name": {"type": "string", "required": True, "nullable": False},
        "category": {"type": "string", "required": True, "nullable": False},
        "lon": {"type": "number", "required": True, "nullable": True},
        "lat": {"type": "number", "required": True, "nullable": True},
        "address": {"type": "object", "required": True, "nullable": False},
        "marker_icon": {"type": "string", "required": True, "nullable": True},
        "marker_color": {"type": "string", "required": True, "nullable": True},
    },
    "PublicFeatureListData": {
        "items": {
            "type": "array",
            "items_ref": "FeatureSummary",
            "required": False,
            "nullable": False,
        },
        "clusters": {
            "type": "array",
            "items_ref": "ClusterSummary",
            "required": False,
            "nullable": False,
        },
    },
    "FeaturesNearbyData": {
        "items": {
            "type": "array",
            "items_ref": "NearbyFeatureSummary",
            "required": True,
            "nullable": False,
        },
    },
    "FeatureSearchData": {
        "items": {
            "type": "array",
            "items_ref": "FeatureSummary",
            "required": True,
            "nullable": False,
        },
    },
    "CategoriesData": {
        "items": {
            "type": "array",
            "items_ref": "CategorySummary",
            "required": True,
            "nullable": False,
        },
        "include_counts": {"type": "boolean", "required": True, "nullable": False},
    },
    "ClusterMeta": {
        "cluster_unit": {
            "type": "string",
            "enum": {"eupmyeondong", "sido", "sigungu"},
            "required": True,
            "nullable": False,
        },
    },
    "PageMeta": {
        "next_cursor": {"type": "string", "required": False, "nullable": True},
        "total": {"type": "integer", "required": False, "nullable": True},
    },
    # `clients/kor_travel_map.py` `_verify_feature_match_echo` — in-bounds 선택자 echo(Map ADR-134). 보낸
    # `match`/`exclude`와 집합으로 대조해 다르면 503 FEATURE_FILTER_UNVERIFIED(fail closed). 두 키는 echo가
    # 있으면 늘 있다(없으면 빈 배열).
    "FeatureMatchMeta": {
        "match": {"type": "array", "items_type": "string", "required": True, "nullable": False},
        "exclude": {"type": "array", "items_type": "string", "required": True, "nullable": False},
    },
    # `services/feature_detail.transport_ref_of` — 상세 최상위 `transport_ref`(Map ADR-135 §3)의 `kind` 판별 union.
    # PinVi는 이 키로 kor-travel-transport service export(공항 출도착·주차, 역 시간표)를 직접 부른다(ADR-086).
    # union 자체(oneOf·discriminator·nullable)는 `test_feature_detail_transport_ref_is_a_kind_union`이 고정한다.
    "AirportTransportRef": {
        "kind": {"type": "string", "const": "airport", "required": False, "nullable": False},
        "iata_code": {"type": "string", "required": True, "nullable": False},
        "icao_code": {"type": "string", "required": False, "nullable": True},
    },
    "RailStationTransportRef": {
        "kind": {"type": "string", "const": "rail_station", "required": False, "nullable": False},
        "anchor_identity_key": {"type": "string", "required": True, "nullable": False},
        "lines": {
            "type": "array",
            "items_ref": "RailStationLineRef",
            "min_items": 1,
            "max_items": 256,
            "required": True,
            "nullable": False,
        },
    },
    "RailStationLineRef": {
        "identity_key": {"type": "string", "required": True, "nullable": False},
        # `kric_general_portal`(일반철도·KTX)이면 시간표를 부르지 않는다.
        "source": {"type": "string", "required": True, "nullable": False},
        "operator_name": {"type": "string", "required": False, "nullable": True},
        "line_name": {"type": "string", "required": False, "nullable": True},
        "station_number": {"type": "string", "required": False, "nullable": True},
        "operator_code": {"type": "string", "required": False, "nullable": True},
        "line_code": {"type": "string", "required": False, "nullable": True},
        "station_code": {"type": "string", "required": False, "nullable": True},
    },
    "FerryPortTransportRef": {
        "kind": {"type": "string", "const": "ferry_port", "required": False, "nullable": False},
        "port_key": {"type": "string", "required": True, "nullable": False},
        "source": {"type": "string", "required": True, "nullable": False},
        "port_id": {"type": "string", "required": True, "nullable": False},
    },
    # Map #1604(ADR-136) 고속도로 휴게소 — `state_feature_id`로 `/transport/rest-areas/{id}`를 바로 부른다(#849, T-REST-AREA-REF).
    # PinVi 모델은 `state_feature_id`를 경로 패턴(`^[A-Za-z0-9_-]+$`, 128자)으로 더 좁게 받는다 — 어긋나면 키째 버리고 폴백.
    "RestAreaTransportRef": {
        "kind": {"type": "string", "const": "rest_area", "required": False, "nullable": False},
        "natural_key": {"type": "string", "required": True, "nullable": False},
        "state_feature_id": {"type": "string", "required": True, "nullable": False},
        "std_rest_code": {"type": "string", "required": False, "nullable": True},
    },
    # Map #1639 주유소 — `state_feature_id`로 `/transport/fuel-stations/{id}`를 바로 부른다(#863, T-FUEL-STATION-REF).
    # 휴게소와 같이 PinVi 모델이 `state_feature_id`를 경로 패턴으로 더 좁게 받는다 — 어긋나면 키째 버리고 폴백.
    "FuelStationTransportRef": {
        "kind": {"type": "string", "const": "fuel_station", "required": False, "nullable": False},
        "natural_key": {"type": "string", "required": True, "nullable": False},
        "state_feature_id": {"type": "string", "required": True, "nullable": False},
    },
    "BeachPublicView": {
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "display_name": {"type": "string", "required": True, "nullable": False},
        "address": {"type": "object", "required": True, "nullable": False},
        "source_providers": {
            "type": "array",
            "items_type": "string",
            "required": True,
            "nullable": False,
        },
        "updated_at": {
            "type": "string",
            "format": "date-time",
            "required": True,
            "nullable": False,
        },
        "beach_kind": {"type": "string", "required": False, "nullable": True},
        "beach_width_m": {"type": "number", "required": False, "nullable": True},
        "beach_length_m": {"type": "number", "required": False, "nullable": True},
        "beach_material": {"type": "string", "required": False, "nullable": True},
        "emergency_contact": {"type": "string", "required": False, "nullable": True},
        "homepage_url": {"type": "string", "required": False, "nullable": True},
        "image_url": {"type": "string", "required": False, "nullable": True},
        "road_address": {"type": "string", "required": False, "nullable": True},
        "jibun_address": {"type": "string", "required": False, "nullable": True},
        "legal_dong_code": {"type": "string", "required": False, "nullable": True},
        "sido_code": {"type": "string", "required": False, "nullable": True},
        "sigungu_code": {"type": "string", "required": False, "nullable": True},
        "lon": {"type": "number", "required": False, "nullable": True},
        "lat": {"type": "number", "required": False, "nullable": True},
        "marker_color": {"type": "string", "required": False, "nullable": True},
        "marker_icon": {"type": "string", "required": False, "nullable": True},
        "latest_water_quality": {"type": "object", "required": False, "nullable": True},
        "upcoming_index_forecasts": {
            "type": "array",
            "items_type": "object",
            "required": False,
            "nullable": False,
        },
    },
    "PublicBeachListData": {
        "items": {
            "type": "array",
            "items_ref": "BeachPublicView",
            "required": True,
            "nullable": False,
        },
    },
    "FestivalPublicView": {
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "festival_name": {"type": "string", "required": True, "nullable": False},
        "event_status": {
            "type": "string",
            "enum": {"ended", "ongoing", "scheduled", "unknown"},
            "required": True,
            "nullable": False,
        },
        "address": {"type": "object", "required": True, "nullable": False},
        "source_providers": {
            "type": "array",
            "items_type": "string",
            "required": True,
            "nullable": False,
        },
        "updated_at": {
            "type": "string",
            "format": "date-time",
            "required": True,
            "nullable": False,
        },
        "event_start_date": {
            "type": "string",
            "format": "date",
            "required": False,
            "nullable": True,
        },
        "event_end_date": {"type": "string", "format": "date", "required": False, "nullable": True},
        "venue_name": {"type": "string", "required": False, "nullable": True},
        "road_address": {"type": "string", "required": False, "nullable": True},
        "jibun_address": {"type": "string", "required": False, "nullable": True},
        "sido_code": {"type": "string", "required": False, "nullable": True},
        "sigungu_code": {"type": "string", "required": False, "nullable": True},
        "lon": {"type": "number", "required": False, "nullable": True},
        "lat": {"type": "number", "required": False, "nullable": True},
        "homepage_url": {"type": "string", "required": False, "nullable": True},
        "festival_content": {"type": "string", "required": False, "nullable": True},
        "organizer_name": {"type": "string", "required": False, "nullable": True},
        "auspc_instt_name": {"type": "string", "required": False, "nullable": True},
        "suprt_instt_name": {"type": "string", "required": False, "nullable": True},
        "phone_number": {"type": "string", "required": False, "nullable": True},
        "provider_org_name": {"type": "string", "required": False, "nullable": True},
        "reference_date": {"type": "string", "format": "date", "required": False, "nullable": True},
        "marker_color": {"type": "string", "required": False, "nullable": True},
        "marker_icon": {"type": "string", "required": False, "nullable": True},
    },
    "PublicFestivalMonth": {
        "year": {"type": "integer", "required": True, "nullable": False},
        "month": {"type": "integer", "required": True, "nullable": False},
        "count": {"type": "integer", "required": True, "nullable": False},
    },
    "PublicFestivalMonthlyData": {
        "months": {
            "type": "array",
            "items_ref": "PublicFestivalMonth",
            "required": True,
            "nullable": False,
        },
        "items": {
            "type": "array",
            "items_ref": "FestivalPublicView",
            "required": True,
            "nullable": False,
        },
    },
    "PublicMapMarker": {
        "feature_id": {"type": "string", "required": True, "nullable": False},
        "name": {"type": "string", "required": True, "nullable": False},
        "lon": {"type": "number", "required": True, "nullable": False},
        "lat": {"type": "number", "required": True, "nullable": False},
        "sigungu_code": {"type": "string", "required": False, "nullable": True},
    },
    "PublicMapMarkerLayerData": {
        "layer_key": {
            "type": "string",
            "enum": {"beach", "festival"},
            "required": True,
            "nullable": False,
        },
        "display_name": {"type": "string", "required": True, "nullable": False},
        "marker_icon": {"type": "string", "required": True, "nullable": False},
        "marker_color": {"type": "string", "required": True, "nullable": False},
        "items": {
            "type": "array",
            "items_ref": "PublicMapMarker",
            "required": True,
            "nullable": False,
        },
    },
}

# 존재 검사(`test_mapped_response_fields_exist_in_snapshot`)용 파생 집합 — 위 계약 표가 정본.
_SCHEMA_FIELDS: dict[str, set[str]] = {
    name: set(fields) for name, fields in _CONSUMED_FIELD_CONTRACTS.items()
}

# endpoint → 응답 envelope의 `data` 컨테이너 schema. 경로가 다른 컨테이너를 가리키게 바뀌면
# 위 필드 계약이 전부 green이어도 소비가 깨지므로 이 link를 따로 고정한다.
_ENDPOINT_DATA_SCHEMAS: dict[tuple[str, str], str] = {
    ("get", "/v1/features/in-bounds"): "PublicFeatureListData",
    ("get", "/v1/features/nearby"): "FeaturesNearbyData",
    ("get", "/v1/features/search"): "FeatureSearchData",
    ("get", "/v1/features/{feature_id}"): "FeatureDetailResponse",
    ("get", "/v1/features/{feature_id}/containing-areas"): "ContainingAreasData",
    ("get", "/v1/features/{feature_id}/boundaries"): "PlaceBoundariesData",
    ("get", "/v1/features/rail-stations"): "RailStationPlacesData",
    ("post", "/v1/features/batch"): "FeatureBatchData",
    ("get", "/v1/categories"): "CategoriesData",
    ("get", "/v1/public/beaches"): "PublicBeachListData",
    ("get", "/v1/public/beaches/map-markers"): "PublicMapMarkerLayerData",
    ("get", "/v1/public/beaches/{feature_id}"): "BeachPublicView",
    ("get", "/v1/public/festivals/monthly"): "PublicFestivalMonthlyData",
    ("get", "/v1/public/festivals/map-markers"): "PublicMapMarkerLayerData",
    ("get", "/v1/public/festivals/{feature_id}"): "FestivalPublicView",
    ("get", "/v1/curations"): "FeatureCurationGroupsData",
}

# `model_validate`로 upstream 객체 전체를 검증하는 표면 → (스냅샷 schema, Pinvi 소비 모델).
_VALIDATED_PUBLIC_MODELS: dict[str, type[BaseModel]] = {
    "BeachPublicView": PublicBeachView,
    "FestivalPublicView": PublicFestivalView,
    "PublicFestivalMonth": PublicFestivalMonth,
    "PublicMapMarker": PublicMapMarker,
    "PublicMapMarkerLayerData": PublicMapMarkerLayer,
}


def _spec() -> dict[str, Any]:
    return json.loads(_SNAPSHOT.read_text(encoding="utf-8"))


def _service_spec() -> dict[str, Any]:
    return json.loads(_SERVICE_SNAPSHOT.read_text(encoding="utf-8"))


def _spec_for_path(
    path: str, user_spec: dict[str, Any], service_spec: dict[str, Any]
) -> dict[str, Any]:
    """경로가 속한 profile의 스냅샷 — batch 2경로만 service, 나머지는 user."""
    return service_spec if path in _SERVICE_PROFILE_PATHS else user_spec


def _specs_containing_schema(
    schema_name: str, user_spec: dict[str, Any], service_spec: dict[str, Any]
) -> list[dict[str, Any]]:
    """schema를 선언한 모든 profile 스냅샷 — 겹치는 schema는 양쪽 다 고정한다."""
    return [
        spec for spec in (user_spec, service_spec) if schema_name in spec["components"]["schemas"]
    ]


def test_snapshot_is_kor_travel_map_user_surface() -> None:
    assert hashlib.sha256(_SNAPSHOT.read_bytes()).hexdigest() == _SNAPSHOT_SHA256, (
        f"vendored openapi.user.json이 kor_travel_map {_UPSTREAM_COMMIT} 원본과 다름"
    )
    assert _spec()["info"]["title"] == "kor-travel-map-user"
    # service profile 스냅샷의 정체 확인 — byte-핀은 cache-target 계약 테스트 소유.
    assert _service_spec()["info"]["title"] == "kor-travel-map-service"


def test_client_paths_exist_in_snapshot() -> None:
    user_spec, service_spec = _spec(), _service_spec()
    missing = [
        p for p in _CLIENT_PATHS if p not in _spec_for_path(p, user_spec, service_spec)["paths"]
    ]
    assert not missing, (
        f"client가 의존하는 kor_travel_map 경로가 스냅샷에 없음(드리프트): {missing}"
    )
    # profile 분리 유지 확인 — batch가 user profile로 되돌아오면 이 분기 로직이 죽은
    # 코드가 되므로 명시적으로 고정한다.
    assert not _SERVICE_PROFILE_PATHS & set(user_spec["paths"]), (
        "service profile 경로가 user 스냅샷에 다시 나타남 — profile 분기 재검토 필요"
    )


def test_client_path_table_covers_every_path_the_client_module_requests() -> None:
    """`_CLIENT_PATHS`가 client 모듈이 **실제로 요청하는** 경로 전체와 정확히 같은지.

    query 표의 폐쇄 단언(`test_client_query_parameter_table_is_closed`)은 표가
    `_CLIENT_PATHS`를 덮는 것까지만 보장한다. `_CLIENT_PATHS` 자체가 수기 목록이라, 새 client
    메서드가 새 경로를 부르기 시작해도 목록에 안 적으면 게이트 전체가 그 경로를 **아예 보지
    않는다** — `/v1/categories`가 표에서 빠져 `active_only` silent drift가 CI를 통과한 것과
    같은 침묵이다. 그래서 목록을 client 소스와 양방향으로 묶는다(빠진 경로 = 검사 구멍,
    남은 경로 = 죽은 핀).

    스캔은 모듈의 double-quote 경로 리터럴을 읽는다(`ruff format`이 quote 스타일을 강제하고,
    f-string의 `{feature_id}`는 OpenAPI 템플릿 이름과 같은 표기다). 따라서 **경로를 런타임에
    조립하면 안 된다** — 조립하는 순간 이 게이트가 그 경로를 보지 못한다.
    """
    source_file = inspect.getsourcefile(KorTravelMapClient)
    assert source_file is not None
    requested = set(re.findall(r'f?"(/v1/[^"]*)"', Path(source_file).read_text(encoding="utf-8")))
    assert requested == set(_CLIENT_PATHS), {
        "목록에 없는 client 경로": sorted(requested - set(_CLIENT_PATHS)),
        "client가 더는 부르지 않는 목록 항목": sorted(set(_CLIENT_PATHS) - requested),
    }


def _query_parameter_names(spec: dict[str, Any], path: str) -> set[str]:
    """path item의 **모든** operation이 선언한 query 이름 합집합.

    `get`만 보면 POST-only 경로(service profile batch 2건)에서 KeyError가 나고, 그 경로를
    표에서 빼면 폐쇄 단언이 무너진다. 합집합이라 method가 늘어도 게이트가 계속 본다.
    """
    return {
        parameter["name"]
        for method, operation in spec["paths"][path].items()
        if method in {"get", "post", "put", "patch", "delete"} and isinstance(operation, dict)
        for parameter in operation.get("parameters", [])
        if parameter.get("in") == "query"
    }


def test_client_query_parameter_table_is_closed() -> None:
    """query 표가 `_CLIENT_PATHS` **전체**를 덮는지 — 게이트의 구멍을 막는 폐쇄 단언.

    이게 없으면 표에 없는 경로는 검사 자체가 일어나지 않는다(면제가 아니라 **침묵**이다).
    실제로 `/v1/categories`가 표에 빠져 있는 동안, client가 Map이 더는 선언하지 않는
    `active_only`를 계속 보내도 CI는 green이었다 — FastAPI가 모르는 query를 조용히 버려
    런타임 신호도 0이었다. 면제 allowlist를 두지 않는 이유: query가 없는 경로는 빈 집합으로
    적으면 되고(그게 더 강한 핀), "검사 안 함"과 "query 없음"을 구분할 수 없게 만드는 게
    애초에 이 사고의 원인이었다.
    """
    assert set(_CLIENT_QUERY_PARAMETERS) == set(_CLIENT_PATHS), {
        "표에 없는 client 경로": sorted(set(_CLIENT_PATHS) - set(_CLIENT_QUERY_PARAMETERS)),
        "client가 부르지 않는 표 항목": sorted(set(_CLIENT_QUERY_PARAMETERS) - set(_CLIENT_PATHS)),
    }


def test_client_query_parameters_match_snapshot() -> None:
    user_spec, service_spec = _spec(), _service_spec()
    problems = {
        path: {
            "expected": sorted(expected),
            "actual": sorted(
                _query_parameter_names(_spec_for_path(path, user_spec, service_spec), path)
            ),
        }
        for path, expected in _CLIENT_QUERY_PARAMETERS.items()
        if _query_parameter_names(_spec_for_path(path, user_spec, service_spec), path) != expected
    }
    assert not problems, f"client query 계약이 스냅샷과 다름(드리프트): {problems}"


async def test_client_never_sends_a_query_the_snapshot_does_not_declare() -> None:
    """실제 client 호출이 만든 query가 위 표(=스냅샷 선언)의 부분집합인지 **전송 레벨**에서 본다.

    표만으로는 절반이다. 표는 producer가 query를 바꾼 것은 잡지만 "우리가 선언되지 않은
    query를 계속 보내고 있다"는 반대 방향은 잡지 못한다 — `/v1/categories?active_only=`가
    정확히 그 구멍으로 살아남았다. 여기서는 각 client 메서드를 **optional kwarg를 모두 채워**
    호출하고, MockTransport가 받은 URL의 query 이름을 표와 대조한다. 응답은 계약을 만족하지
    않아 대부분 예외가 나지만 우리가 보는 건 "무엇을 보냈나"이므로 상관없다.

    probe 목록이 `_CLIENT_PATHS` 전체를 덮는지도 함께 단언한다(구멍이 다시 생기지 않게).
    """
    sent: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return httpx.Response(200, json={"data": {}, "meta": {}})

    probes: list[tuple[str, Callable[[KorTravelMapClient], Awaitable[object]]]] = [
        (
            "/v1/features/in-bounds",
            lambda c: c.features_in_bounds(
                min_lon=129.0,
                min_lat=35.0,
                max_lon=129.2,
                max_lat=35.2,
                match=["place", "place:01070100"],
                exclude=["place:06020000"],
                providers=["python-krheritage-api", "kor-travel-concierge-youtube"],
                zoom=12,
                cluster_unit="sigungu",
                max_items=1000,
            ),
        ),
        (
            "/v1/features/nearby",
            lambda c: c.features_nearby(
                lon=129.0,
                lat=35.0,
                radius_m=500.0,
                kinds=["place"],
                category="01070100",
                page_size=20,
                cursor="c1",
                sort="distance",
            ),
        ),
        (
            "/v1/features/search",
            lambda c: c.search_features(
                q="해운대",
                min_lon=129.0,
                min_lat=35.0,
                max_lon=129.2,
                max_lat=35.2,
                kinds=["place"],
                category="01070100",
                page_size=20,
                cursor="c1",
                include_total=True,
            ),
        ),
        ("/v1/features/{feature_id}", lambda c: c.get_feature("f1")),
        (
            "/v1/features/{feature_id}/containing-areas",
            lambda c: c.get_feature_containing_areas(
                "f1", area_kinds=["national_park"], page_size=10
            ),
        ),
        ("/v1/features/{feature_id}/boundaries", lambda c: c.get_feature_boundaries("f1")),
        ("/v1/features/rail-stations", lambda c: c.rail_station_places(["k"])),
        (
            "/v1/features/batch",
            lambda c: c.get_features(["f1"], known_row_revisions={"f1": 3}),
        ),
        ("/v1/categories", lambda c: c.categories(include_counts=True)),
        (
            "/v1/public/beaches",
            lambda c: c.public_beaches(
                sido_code="26",
                sigungu_code="26350",
                q="해운대",
                page_size=20,
                cursor="c1",
            ),
        ),
        (
            "/v1/public/beaches/map-markers",
            lambda c: c.public_beach_markers(
                min_lon=129.0,
                min_lat=35.0,
                max_lon=129.2,
                max_lat=35.2,
                sido_code="26",
                sigungu_code="26350",
                max_items=500,
            ),
        ),
        ("/v1/public/beaches/{feature_id}", lambda c: c.get_public_beach("f1")),
        (
            "/v1/public/festivals/monthly",
            lambda c: c.public_festivals_monthly(
                year=2026,
                month=7,
                sido_code="26",
                sigungu_code="26350",
                min_lon=129.0,
                min_lat=35.0,
                max_lon=129.2,
                max_lat=35.2,
                page_size=20,
                cursor="c1",
                include_months=True,
            ),
        ),
        (
            "/v1/public/festivals/map-markers",
            lambda c: c.public_festival_markers(
                year=2026,
                month=7,
                min_lon=129.0,
                min_lat=35.0,
                max_lon=129.2,
                max_lat=35.2,
                max_items=500,
            ),
        ),
        ("/v1/public/festivals/{feature_id}", lambda c: c.get_public_festival("f1")),
        (
            "/v1/curations",
            lambda c: c.public_curation_groups(
                min_lon=129.0,
                min_lat=35.0,
                max_lon=129.2,
                max_lat=35.2,
                theme_slug="korea-100",
                page_size=60,
            ),
        ),
    ]
    assert [path for path, _call in probes] == _CLIENT_PATHS, (
        "probe 목록이 client 경로 전체를 덮지 않는다(순서 포함)"
    )

    for path, call in probes:
        sent.clear()
        http = httpx.AsyncClient(
            base_url="http://kor-travel-map.test",
            transport=httpx.MockTransport(handler),
        )
        client = KorTravelMapClient(http, service_token="t")
        with suppress(Exception):
            await call(client)
        await client.aclose()

        assert sent, f"{path}: probe가 요청을 만들지 않았다"
        undeclared = {
            name
            for request in sent
            for name in request.url.params
            if name not in _CLIENT_QUERY_PARAMETERS[path]
        }
        assert not undeclared, (
            f"{path}: 스냅샷이 선언하지 않은 query를 보낸다(서버가 조용히 버린다): "
            f"{sorted(undeclared)}"
        )


def test_public_auth_schemes_and_service_only_batch() -> None:
    user_spec, service_spec = _spec(), _service_spec()
    schemes = user_spec["components"]["securitySchemes"]
    for name, (location, field) in _PUBLIC_SECURITY_SCHEMES.items():
        scheme = schemes[name]
        assert (scheme["type"], scheme["in"], scheme["name"]) == ("apiKey", location, field)

    query_leaks = {
        path: sorted(
            {
                parameter["name"]
                for operation in _spec_for_path(path, user_spec, service_spec)["paths"][
                    path
                ].values()
                if isinstance(operation, dict)
                for parameter in operation.get("parameters", [])
                if parameter.get("in") == "query" and parameter.get("name") == "key"
            }
        )
        for path in _CLIENT_PATHS
    }
    assert not {path: names for path, names in query_leaks.items() if names}, (
        f"public API key가 client 경로의 URL query에 남아 있음: {query_leaks}"
    )

    security_problems = {
        path: operation.get("security")
        for path in _CLIENT_PATHS
        if path not in _SERVICE_PROFILE_PATHS
        for method, operation in user_spec["paths"][path].items()
        if method in {"get", "post"}
        if operation.get("security") != _PUBLIC_API_KEY_SECURITY
    }
    assert not security_problems, f"공개 경로의 인증 방식이 명세와 다름: {security_problems}"

    # 일괄 조회는 서비스 토큰만 허용한다. 공개 키 세 방식은 서비스 명세에 없어야 한다.
    for path in sorted(_SERVICE_PROFILE_PATHS):
        assert service_spec["paths"][path]["post"].get("security") == [{"ServiceToken": []}]
    public_keys = _PUBLIC_SECURITY_SCHEMES.keys() - {"ServiceToken"}
    assert public_keys.isdisjoint(service_spec["components"]["securitySchemes"])


def test_mapped_response_fields_exist_in_snapshot() -> None:
    user_spec, service_spec = _spec(), _service_spec()
    problems: list[str] = []
    for schema_name, fields in _SCHEMA_FIELDS.items():
        specs = _specs_containing_schema(schema_name, user_spec, service_spec)
        if not specs:
            problems.append(f"{schema_name}: schema가 어느 profile 스냅샷에도 없음")
            continue
        for spec in specs:
            props = set(spec["components"]["schemas"][schema_name].get("properties", {}))
            gone = fields - props
            if gone:
                problems.append(f"{schema_name}: {sorted(gone)}")
    assert not problems, (
        f"매핑이 의존하는 kor_travel_map 응답 필드가 스냅샷에 없음(드리프트): {problems}"
    )


def _project_root() -> Path:
    return Path(__file__).resolve().parents[4]


def _find_live_spec_path(project_root: Path, override: str | None) -> Path | None:
    """표준 workspace sibling 또는 명시 override에서 Map user spec을 찾는다."""
    if override:
        return Path(override)
    for repo_name in (
        "kor-travel-map-codex",
        "kor-travel-map-claude",
        "kor-travel-map-antigravity",
        "kor-travel-map",
    ):
        repo = project_root.parent / repo_name
        for relative in (
            Path("packages/kor-travel-map-api/openapi.user.json"),
            Path("packages/kor-travel-map-admin/openapi.user.json"),
        ):
            candidate = repo / relative
            if candidate.exists():
                return candidate
    return None


def _live_spec_path() -> Path | None:
    """sibling `kor-travel-map` repo의 live 스펙 경로(있으면). env override 가능."""
    return _find_live_spec_path(
        _project_root(), os.environ.get("PINVI_KOR_TRAVEL_MAP_OPENAPI_USER_PATH")
    )


def test_live_spec_search_starts_at_repository_root() -> None:
    project_root = _project_root()
    assert (project_root / "AGENTS.md").is_file()
    assert (project_root / "apps/api/tests/unit").is_dir()


def test_live_spec_search_finds_standard_workspace_sibling(tmp_path: Path) -> None:
    project_root = tmp_path / "pinvi-codex"
    candidate = tmp_path / "kor-travel-map-codex" / "packages/kor-travel-map-api/openapi.user.json"
    candidate.parent.mkdir(parents=True)
    candidate.write_text("{}\n", encoding="utf-8")

    assert _find_live_spec_path(project_root, None) == candidate


@pytest.mark.skipif(
    _live_spec_path() is None, reason="kor_travel_map repo 미존재(CI/타 환경) — 핀 신선도 검사 생략"
)
def test_vendored_snapshot_matches_live_kor_travel_map() -> None:
    """로컬 전용: vendored 문서 전체가 kor_travel_map live와 byte 단위로 같은지 확인."""
    live_path = _live_spec_path()
    assert live_path is not None
    assert _SNAPSHOT.read_bytes() == live_path.read_bytes(), (
        "vendored openapi.user.json 전체가 kor_travel_map live 원본과 다름"
    )


def _resolve_property(prop: dict[str, Any], where: str) -> tuple[dict[str, Any], bool]:
    """nullable wrapper를 벗겨 ``(실제 schema, nullable)``을 돌려준다.

    ``X | None``이 만드는 ``anyOf`` 형태와 OpenAPI 3.1 list-form(``"type": ["string","null"]``)을
    같은 의미로 정규화한다. 두 경우 모두 non-null 분기가 2개 이상이면 producer가 필드를
    union으로 넓힌 것이고, 이는 consumer breaking change이므로 그렇게 보고한다.
    """
    branches = prop.get("anyOf")
    if isinstance(branches, list):
        non_null = [b for b in branches if isinstance(b, dict) and b.get("type") != "null"]
        nullable = any(isinstance(b, dict) and b.get("type") == "null" for b in branches)
        assert len(non_null) == 1, (
            f"{where}: 스냅샷 필드가 union으로 넓어졌다(consumer breaking) — {prop!r}"
        )
        return non_null[0], nullable
    declared = prop.get("type")
    if isinstance(declared, list):
        non_null_types = [t for t in declared if t != "null"]
        assert len(non_null_types) == 1, (
            f"{where}: 스냅샷 type이 union으로 넓어졌다(consumer breaking) — {declared!r}"
        )
        return {**prop, "type": non_null_types[0]}, "null" in declared
    return prop, False


def _deref(spec: dict[str, Any], schema: dict[str, Any]) -> dict[str, Any]:
    """단일 ``$ref``면 component schema로 한 단계 따라간다(inline enum → named enum 대응)."""
    ref = schema.get("$ref")
    if not isinstance(ref, str):
        return schema
    resolved = spec["components"]["schemas"].get(ref.rsplit("/", 1)[-1])
    return resolved if isinstance(resolved, dict) else schema


def _assert_consumed_field(
    spec: dict[str, Any], schema_name: str, field: str, expected: dict[str, Any]
) -> None:
    """Pinvi가 읽는 필드 하나의 shape를 스냅샷 기준으로 고정한다."""
    schema = spec["components"]["schemas"][schema_name]
    properties = schema["properties"]
    where = f"{schema_name}.{field}"
    assert field in properties, f"{where}: 스냅샷에 없음(consumer breaking)"
    resolved, nullable = _resolve_property(properties[field], where)
    unresolved = resolved
    resolved = _deref(spec, resolved)

    assert resolved.get("type") == expected["type"], (where, "type", resolved.get("type"))
    assert nullable is expected["nullable"], (where, "nullable", nullable)
    is_required = field in set(schema.get("required", []))
    assert is_required is expected["required"], (where, "required", is_required)

    if "format" in expected:
        assert resolved.get("format") == expected["format"], (
            where,
            "format",
            resolved.get("format"),
        )
    if "enum" in expected:
        enum = resolved.get("enum")
        assert isinstance(enum, list), (where, "enum 아님", enum)
        assert set(enum) == expected["enum"], (where, "enum", enum)
    if "const" in expected:
        assert resolved.get("const") == expected["const"], (
            where,
            "const",
            resolved.get("const"),
        )
    if "minimum" in expected:
        assert resolved.get("minimum") == expected["minimum"], (
            where,
            "minimum",
            resolved.get("minimum"),
        )
    if "maximum" in expected:
        assert resolved.get("maximum") == expected["maximum"], (
            where,
            "maximum",
            resolved.get("maximum"),
        )
    if "ref" in expected:
        ref = str(unresolved.get("$ref", ""))
        assert ref.rsplit("/", 1)[-1] == expected["ref"], (where, "$ref", ref)
    if "items_type" in expected or "items_ref" in expected or "items_one_of_refs" in expected:
        items = resolved.get("items")
        assert isinstance(items, dict), (where, "array items 아님", resolved.get("type"))
        if "items_type" in expected:
            assert items.get("type") == expected["items_type"], (where, "items.type", items)
        if "items_ref" in expected:
            ref = str(items.get("$ref", ""))
            assert ref.rsplit("/", 1)[-1] == expected["items_ref"], (where, "items.$ref", ref)
        if "items_one_of_refs" in expected:
            one_of = items.get("oneOf")
            assert isinstance(one_of, list), (where, "items.oneOf 아님", items)
            actual_refs = {
                str(item.get("$ref", "")).rsplit("/", 1)[-1]
                for item in one_of
                if isinstance(item, dict)
            }
            assert actual_refs == expected["items_one_of_refs"], (
                where,
                "items.oneOf.$ref",
                actual_refs,
            )
            discriminator = items.get("discriminator")
            assert isinstance(discriminator, dict), (where, "items.discriminator 아님")
            assert discriminator.get("propertyName") == expected.get(
                "items_discriminator_property", "state"
            ), (
                where,
                "items.discriminator.propertyName",
            )
            mapping = discriminator.get("mapping")
            assert isinstance(mapping, dict), (where, "items.discriminator.mapping 아님")
            actual_mapping = {state: str(ref).rsplit("/", 1)[-1] for state, ref in mapping.items()}
            assert actual_mapping == expected["items_discriminator"], (
                where,
                "items.discriminator.mapping",
                actual_mapping,
            )
    if "min_items" in expected:
        assert resolved.get("minItems") == expected["min_items"], (
            where,
            "minItems",
            resolved.get("minItems"),
        )
    if "max_items" in expected:
        assert resolved.get("maxItems") == expected["max_items"], (
            where,
            "maxItems",
            resolved.get("maxItems"),
        )
    if "values_ref" in expected:
        values = resolved.get("additionalProperties")
        assert isinstance(values, dict), (where, "map value schema 아님", values)
        ref = str(values.get("$ref", ""))
        assert ref.rsplit("/", 1)[-1] == expected["values_ref"], (
            where,
            "additionalProperties.$ref",
            ref,
        )
    if "items_max_length" in expected:
        items = resolved.get("items")
        assert isinstance(items, dict), (where, "array items 아님", resolved.get("type"))
        assert items.get("maxLength") == expected["items_max_length"], (
            where,
            "items.maxLength",
            items.get("maxLength"),
        )
    if "unique_items" in expected:
        assert resolved.get("uniqueItems") is expected["unique_items"], (
            where,
            "uniqueItems",
            resolved.get("uniqueItems"),
        )


def test_consumed_response_fields_pin_types_formats_and_enums() -> None:
    """Pinvi가 읽는 모든 필드의 type/format/enum/item/map value/required/nullable을 고정한다.

    schema를 선언한 **모든** profile 스냅샷(user·service)에서 검사한다 — 겹치는
    schema(`Meta`/`WeatherMetricOut` 등)가 profile 간에 조용히 분화하면 여기서 드러난다.
    """
    user_spec, service_spec = _spec(), _service_spec()
    for schema_name, fields in _CONSUMED_FIELD_CONTRACTS.items():
        specs = _specs_containing_schema(schema_name, user_spec, service_spec)
        assert specs, f"{schema_name}: schema가 어느 profile 스냅샷에도 없음(consumer breaking)"
        for spec in specs:
            for field, expected in fields.items():
                _assert_consumed_field(spec, schema_name, field, expected)


def test_endpoint_data_schemas_bind_paths_to_pinned_containers() -> None:
    """각 경로의 200 응답 `data`가 계약이 걸린 컨테이너를 그대로 가리키는지 고정한다.

    필드 계약은 schema 이름 기준이라, 경로가 다른 컨테이너를 가리키도록 바뀌면 모든 필드
    assertion이 green인 채로 소비만 깨진다. 이 테스트가 경로→컨테이너 link를 닫는다.
    """
    user_spec, service_spec = _spec(), _service_spec()
    assert {path for _method, path in _ENDPOINT_DATA_SCHEMAS} == set(_CLIENT_PATHS), (
        "client 경로와 컨테이너 link 표가 어긋남"
    )
    for (method, path), expected_container in _ENDPOINT_DATA_SCHEMAS.items():
        spec = _spec_for_path(path, user_spec, service_spec)
        schemas = spec["components"]["schemas"]
        operation = spec["paths"][path][method]
        response_schema = operation["responses"]["200"]["content"]["application/json"]["schema"]
        response_name = str(response_schema.get("$ref", "")).rsplit("/", 1)[-1]
        assert response_name in schemas, (method, path, "200 응답이 component ref가 아님")
        data_property = schemas[response_name]["properties"]["data"]
        resolved, _nullable = _resolve_property(data_property, f"{response_name}.data")
        actual = str(resolved.get("$ref", "")).rsplit("/", 1)[-1]
        assert actual == expected_container, (method, path, "data 컨테이너", actual)
        assert expected_container in _CONSUMED_FIELD_CONTRACTS, (
            method,
            path,
            f"{expected_container}에 필드 계약이 없음",
        )


def test_feature_batch_request_binds_to_pinned_container() -> None:
    """batch 요청 body도 5-state validator 계약의 request component에 결합한다."""
    spec = _service_spec()
    request_schema = spec["paths"]["/v1/features/batch"]["post"]["requestBody"]["content"][
        "application/json"
    ]["schema"]
    actual = str(request_schema.get("$ref", "")).rsplit("/", 1)[-1]
    assert actual == "FeatureBatchRequest"
    assert "FeatureBatchRequest" in _CONSUMED_FIELD_CONTRACTS
    assert "FeatureBatchRequestItem" in _CONSUMED_FIELD_CONTRACTS


def test_feature_batch_declares_service_unavailable_problem() -> None:
    """batch DB/transport 장애는 원천 상태가 아니라 명시적 RFC7807 503이다."""
    spec = _service_spec()
    for path in sorted(_SERVICE_PROFILE_PATHS):
        response = spec["paths"][path]["post"]["responses"]["503"]
        schema = response["content"]["application/problem+json"]["schema"]
        assert schema["$ref"].rsplit("/", 1)[-1] == "ProblemDetail"


def test_response_meta_binds_to_pinned_meta_schemas() -> None:
    """envelope `meta` 사슬도 고정한다 — client가 여기서 값을 꺼내 `data`로 re-projection한다.

    `data` 쪽과 대칭으로, 응답→`Meta`와 `Meta.cluster`/`Meta.page`→`ClusterMeta`/`PageMeta`
    link이 없으면 `ClusterMeta`/`PageMeta` 필드 계약이 응답과 결합되지 않는다.
    """
    user_spec, service_spec = _spec(), _service_spec()
    for method, path in _ENDPOINT_DATA_SCHEMAS:
        spec = _spec_for_path(path, user_spec, service_spec)
        schemas = spec["components"]["schemas"]
        operation = spec["paths"][path][method]
        response_schema = operation["responses"]["200"]["content"]["application/json"]["schema"]
        response_name = str(response_schema.get("$ref", "")).rsplit("/", 1)[-1]
        meta_property = schemas[response_name]["properties"]["meta"]
        resolved, _nullable = _resolve_property(meta_property, f"{response_name}.meta")
        assert str(resolved.get("$ref", "")).rsplit("/", 1)[-1] == "Meta", (method, path, "meta")

    # `Meta` 자체는 두 profile에 모두 있으므로 cluster/page link도 양쪽에서 고정한다.
    for spec in (user_spec, service_spec):
        schemas = spec["components"]["schemas"]
        for field, expected in (
            ("cluster", "ClusterMeta"),
            ("page", "PageMeta"),
            ("feature_match", "FeatureMatchMeta"),
        ):
            resolved, nullable = _resolve_property(
                schemas["Meta"]["properties"][field], f"Meta.{field}"
            )
            assert str(resolved.get("$ref", "")).rsplit("/", 1)[-1] == expected, (field, expected)
            assert nullable is True, (field, "nullable")
            assert expected in _CONSUMED_FIELD_CONTRACTS, (field, f"{expected} 필드 계약 없음")


def test_public_view_contracts_cover_every_validated_model_field() -> None:
    """`model_validate`로 전체 객체를 검증하는 표면은 모델 선언 필드가 모두 계약에 있어야 한다.

    `api/v1/public.py`는 upstream 객체를 통째로 Pinvi 모델에 검증시키므로, 모델이 선언한
    필드 중 하나라도 producer가 타입을 바꾸면 ValidationError(500)가 난다. 이 테스트는 계약
    표를 **실제 소비 모델**(`app/schemas/public.py`)에 결합해, 모델에 필드를 추가하면 타입
    계약도 함께 적어야 통과하게 만든다(표끼리만 비교하는 자기참조 검사가 아니다).
    """
    for snapshot_schema, model in _VALIDATED_PUBLIC_MODELS.items():
        declared = set(model.model_fields)
        pinned = set(_CONSUMED_FIELD_CONTRACTS[snapshot_schema])
        assert declared <= pinned, (
            f"{snapshot_schema}: {model.__name__}가 검증하는 필드가 계약에 없음 — "
            f"{sorted(declared - pinned)}"
        )


def test_feature_detail_transport_ref_is_a_kind_union() -> None:
    """`FeatureDetailResponse.transport_ref` — 선택·nullable, `kind` 판별 oneOf 다섯 갈래(Map ADR-135 §3 + #1604 휴게소 + #1639 주유소).

    PinVi 모델(`schemas/feature.TransportRef`)은 같은 세 kind를 같은 필드로 읽는다. 판별 값이나 갈래가 바뀌면 모르는
    kind는 null로 버려지고 공항·역 상세 칸이 조용히 사라지므로 여기서 고정한다. IATA 패턴은 PinVi 경로(`^[A-Za-z]{3}$`)와
    대조할 수 있게 둘 다 대문자 3자 안이어야 한다.
    """
    from app.schemas.feature import (
        AirportTransportRef,
        FerryPortTransportRef,
        FuelStationTransportRef,
        RailStationLineRef,
        RailStationTransportRef,
        RestAreaTransportRef,
    )

    schemas = _spec()["components"]["schemas"]
    detail = schemas["FeatureDetailResponse"]
    assert "transport_ref" not in set(detail.get("required", []))
    branches = detail["properties"]["transport_ref"]["anyOf"]
    assert {"type": "null"} in branches
    union = next(branch for branch in branches if "oneOf" in branch)
    refs = {str(item["$ref"]).rsplit("/", 1)[-1] for item in union["oneOf"]}
    assert refs == {
        "AirportTransportRef",
        "RailStationTransportRef",
        "FerryPortTransportRef",
        "RestAreaTransportRef",
        "FuelStationTransportRef",
    }
    assert union["discriminator"]["propertyName"] == "kind"
    mapping = {k: str(v).rsplit("/", 1)[-1] for k, v in union["discriminator"]["mapping"].items()}
    assert mapping == {
        "airport": "AirportTransportRef",
        "rail_station": "RailStationTransportRef",
        "ferry_port": "FerryPortTransportRef",
        "rest_area": "RestAreaTransportRef",
        "fuel_station": "FuelStationTransportRef",
    }
    assert schemas["AirportTransportRef"]["properties"]["iata_code"]["pattern"] == "^[A-Z0-9]{3}$"
    # PinVi 모델이 읽는 필드 = 계약 표(PinVi가 더한 `timetable_supported`만 예외).
    for schema_name, model in (
        ("AirportTransportRef", AirportTransportRef),
        ("RailStationTransportRef", RailStationTransportRef),
        ("RailStationLineRef", RailStationLineRef),
        ("FerryPortTransportRef", FerryPortTransportRef),
        ("RestAreaTransportRef", RestAreaTransportRef),
        ("FuelStationTransportRef", FuelStationTransportRef),
    ):
        declared = set(model.model_fields) - {"timetable_supported"}
        assert declared == set(_CONSUMED_FIELD_CONTRACTS[schema_name]), schema_name
        assert declared == set(schemas[schema_name]["properties"]), schema_name
    # Map #1604 `RestAreaTransportRef`(Map acf20df8 재vendor로 고정, T-REST-AREA-REF ①). PinVi 경로에 넣는 상태 id라 PinVi
    # 패턴은 Map 계약(1..400자 문자열)보다 좁다 — 계약 쪽에 패턴이 생기면 PinVi 패턴이 그 안인지 여기서 다시 본다.
    rest_area_id = schemas["RestAreaTransportRef"]["properties"]["state_feature_id"]
    assert rest_area_id.get("type") == "string" and "pattern" not in rest_area_id
    # Map #1639 `FuelStationTransportRef`(Map 3799e0d2 재vendor로 고정, T-FUEL-STATION-REF ②). 휴게소와 같이 상태 id에
    # Map 패턴이 없다 — PinVi 경로 패턴이 더 좁다. 계약 쪽에 패턴이 생기면 PinVi 패턴이 그 안인지 여기서 다시 본다.
    fuel_station_id = schemas["FuelStationTransportRef"]["properties"]["state_feature_id"]
    assert fuel_station_id.get("type") == "string" and "pattern" not in fuel_station_id
