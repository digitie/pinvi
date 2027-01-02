# Transport API — 지도 교통 정보 레이어 (ADR-076)

주유소·휴게소(유가)·고속도로 돌발·공항을 PinVi 서버가 kor-travel-transport `/v1/service/transport/*`로 직접 조회해 제공한다. 모두 **로그인 필요**다.
지도·여행·저장 장소 화면은 PinVi API만 부른다. 서버의 [Transport 연결 설정](../integrations/kor-travel-transport.md)이 필요하다.
기존 Map 장소에서 받은 `transport_ref`는 연결 키로만 쓰며, 교통 응답을 Map에서 다시 찾지 않는다.

`layer` 값: `fuel_station` · `rest_area` · `highway_incident` · `airport`. 상세 path는 Transport와 같은 복수 kebab
(`fuel-stations` · `rest-areas` · `highway-incidents` · `airports`).

## 플래그

`PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED`(기본 `false`). 꺼져 있으면 Transport를 부르지 않는다 — `status`는 `enabled=false`, markers는
레이어마다 `disabled`, 상세·추이는 503 `TRANSPORT_DISABLED`.

## `GET /transport/status`

```jsonc
{ "data": { "enabled": true, "layers": [
  { "layer": "fuel_station", "available": false, "reason": "NOT_LOADED", "freshness": null },
  { "layer": "airport", "available": true, "reason": null, "freshness": { /* 아래 */ } }
] } }
```

5xx를 내지 않는다. Transport 장애(Valkey 다운 등)는 레이어 전부 `available=false`.

## `GET /transport/markers-in-bounds`

| query    | 필수 | 설명                                                        |
| -------- | ---- | ----------------------------------------------------------- |
| 지도 범위 | ✓   | `min_lon`, `min_lat`, `max_lon`, `max_lat` 또는 옛 `bbox` (`/features/in-bounds`와 같음) |
| `zoom`   | ✓    | 5~19                                                        |
| `layers` |      | 쉼표 구분 또는 반복. 생략하면 전부. 모르는 값은 400          |
| `limit`  |      | 레이어당 1~500, 기본 200                                    |

```jsonc
{ "data": { "bbox": { ... }, "zoom": 12, "layers": [ {
  "layer": "rest_area", "status": "ok", "reason": null,
  "freshness": { "source_collected_at": "...", "loaded_at": "...", "age_seconds": 600, "max_age_seconds": 691200, "stale": false },
  "fuel_price_freshness": { ... },   // 휴게소만
  "truncated": false,                // true면 일부만 — 확대 안내
  "items": [ { "layer": "rest_area", "feature_id": "...", "name": "...", "coord": { "lon": 127.2, "lat": 36.9 },
               "marker_icon": "fast-food", "marker_color": "P-06", "fuel_prices": [ { "gasoline_price": 1650, "service_area_name": "옥천(부산)주유소", ... } ], ... } ]
} ] } }
```

- **5xx를 내지 않는다.** 레이어별 `status`: `ok` / `unavailable`(+`reason`) / `disabled`.
- 90일 넘게 유가 자료에 나오지 않은 주유소는 싣지 않는다(아래 "오래 관측되지 않은 주유소").
- 휴게소 `fuel_prices`는 **목록**이다(주유소 한 곳 = 한 행, 양방향 휴게소는 방향마다 한 행 — Map ADR-136). 없으면 빈 목록.
  Map 전환기(Map #1604 전)의 단일 객체·null도 서버가 목록으로 편다(웹 zod도 같은 관용). 서버는 정규화만 하고, 방향 이름은
  `packages/domain` `restAreaFuelStationLabel`이 만든다 — 이름의 마지막 괄호("서울만남(부산)주유소" → "부산 방향", "마장복합(상)주유소"
  → "상행")가 원천 `direction`보다 먼저다(`direction`은 괄호와 어긋나는 행이 있다: "매송(서울)주유소"의 direction은 "시흥").
- (모든 레이어) 계약을 어긴 항목은 그 항목만 빼고 `ok`다. 다만 **전부** 어기거나, **3개 이상이면서 절반을 넘게** 어기면 레이어를
  `unavailable`·`UPSTREAM_CONTRACT`로 강등한다 — 필드 모양이 바뀌었는데 남은 몇 개로 `ok`를 답하면 "근처에 없음"처럼 보인다.
  반경 조회는 여러 조회의 항목 수를 합쳐 한 번 판단한다. 강등은 `transport.layer_unavailable`(ERROR, `reason=UPSTREAM_CONTRACT`)로
  남는다 — 경보 훅이다.
- `reason`: `NOT_LOADED`(Transport 적재 전) · `STORE_UNAVAILABLE`(Transport Valkey) · `UPSTREAM_UNAVAILABLE`(timeout·연결·3초 기한) ·
  `UPSTREAM_AUTH`(service token) · `UPSTREAM_REJECTED`(Transport 4xx) · `UPSTREAM_CONTRACT`(응답 셰입).
- bbox는 국내 범위(경도 124~132, 위도 33~39)와 교차해 보낸다. 교차가 없으면 Transport를 부르지 않고 빈 `ok`.
- Transport 영역 검색은 상자 중심에서 가까운 순으로 자른 뒤 사각형 밖을 거른다 — `items` 개수로 완전성을 추론하지 않는다.

## `GET /transport/markers-near` — 여행 장소 반경

여행 지도가 쓴다(2026-11-16 소유자 결정). 기준 장소(여행 장소)들에서 **레이어별 고정 반경** 안의 항목만 준다 —
주유소 `fuel_station` 10 km, 교통 돌발 `highway_incident` 20 km. 반경은 서버 정책이라 query로 바꿀 수 없다.

| query    | 필수 | 설명                                                                 |
| -------- | ---- | -------------------------------------------------------------------- |
| `points` |      | `lon,lat;lon,lat` 국내 좌표(경도 124~132, 위도 33~43), 최대 60곳. 비우면 Transport를 부르지 않고 빈 `ok` |
| `layers` |      | `fuel_station`·`highway_incident` 중 쉼표 구분. 생략하면 둘 다. 그 밖(휴게소·공항 포함)은 400 |
| `limit`  |      | 레이어당 1~500, 기본 200                                             |

```jsonc
{ "data": { "radius_m": { "fuel_station": 10000, "highway_incident": 20000 }, "layers": [ {
  "layer": "fuel_station", "status": "ok", "truncated": false, "freshness": { ... },
  "items": [ { "layer": "fuel_station", "feature_id": "...", "distance_m": 812.4, ... } ]   // 가까운 순
} ] } }
```

- 반경 거르기는 Transport 묶음 근처 검색(`POST /v1/service/transport/{fuel-stations|highway-incidents}/near-batch`, Valkey
  GEOSEARCH 한 세대 — Map T-READ-04)이 한다. 레이어마다 Transport를 **한 번** 부르고 기준 장소 전부(최대 60)를 보낸다(반경 +50 m
  여유). PinVi는 모든 기준 장소까지의 대원 거리로 다시 걸러 레이어 반경 밖을 버린다. `distance_m`은 가장 가까운 기준 장소까지의
  거리다.
- 묶음 조회가 405이면 같은 Transport의 단일 중심 조회를 쓴다 — 2 km 안의 기준 장소를 한 조회로 묶어(반경 +2 km) 중심마다
  근처 검색(`lon`·`lat`·`radius_m`)을 동시 6개로 보내고 같은 방식으로 합친다. 결과 집합은 같다.
- 90일 넘게 유가 자료에 나오지 않은 주유소는 싣지 않는다.
- 5xx를 내지 않는다(`markers-in-bounds`와 같은 레이어별 강등, 레이어 기한 5초). Transport 조회가 실패하면(405 제외) 그 레이어는 `unavailable`.
- `truncated`: Transport 조회가 상한에 닿았거나 합친 결과가 `limit`을 넘었다.

## 상세 — `GET /transport/{fuel-stations|rest-areas|highway-incidents|airports}/{feature_id}`

`feature_id`는 `^[A-Za-z0-9_-]{1,128}$`(아니면 422). 응답 `{item, freshness, fuel_price_freshness?, food?, operation_unconfirmed}`.
`operation_unconfirmed`는 주유소가 90일 넘게 유가 자료에 나오지 않았을 때만 `true`다. 상세는 막지 않는다.

`food`(휴게소·고속도로 주유소, Map ADR-127): 한국도로공사 0502 휴게소 메뉴 요약 — `rest_area_name`·`std_rest_code`·
`menu_count`·`price_min`/`price_median`/`price_max`·`featured[]`(대표 → 프리미엄 → 추천, `{name, price, tags[], season}`)·
`seasonal[]`(여름·겨울)·`menu_updated_on`·`source_collected_at`(화면의 기준일)·`attribution`("한국도로공사"). 주유소는 Transport가
400 m 안 같은 방향 휴게소와 짝지은 경우(신뢰도 0.8 이상)에만 있고 `paired_distance_m`이 채워진다. 없거나 Transport 블록이 계약과
다르면 `null`이고 상세의 나머지는 그대로다(주유소에서 거리 `distance_m`이 없거나 이상해도 `null`). 도로공사 메뉴 태그는 그대로 전달한다.
Transport의 `food_freshness`(데이터셋 신선도)는 싣지 않는다 — 화면은 수집일(`source_collected_at`)과 메뉴
갱신일(`menu_updated_on`)을 직접 보인다(Transport 적재가 8일 넘게 멈추면 `stale`이지만 메뉴는 천천히 바뀌어 같은 값을 보인다).
404 `TRANSPORT_FEATURE_NOT_FOUND`, 503 `TRANSPORT_UNAVAILABLE`.

휴게소는 Transport의 `data.food`, 자동 연결 주유소는 `data.rest_area_food.rest_area`에서 읽는다.
Pinvi는 두 경로 모두 `data.food.menu_recommendations`에 추천 순서대로 최대 세 건을 담는다.
각 항목은 음식명 `name`과 공식 판매 목록 일치 여부 `matched`로 구성된다.

- `matched=true`이면 같은 방향의 현재 판매 메뉴명과 일치한다. 가격이 0원인 매장 안내는 제외한다.
- `matched=false`이면 판매 여부를 확인할 수 없다. 웹과 모바일에서 가격 없는 별도 목록에 표시하며
  판매 목록과 기존 `recommended_menus`에 넣지 않는다.
- `recommended_menus`에는 일치한 이름만 순서대로 담는다. Transport 응답에 새 키가 없을 때만
  기존 추천명을 일치 후보로 읽는다. 공식 목록에서 사라진 이름은 미확인으로 바꾸지 않는다.
  새 배열이 비어 있으면 예전 추천명으로 채우지 않는다.
- 판매 목록이 없거나 휴게소 상태 ID가 맞지 않으면 두 추천 배열은 비어 있다.
  도로공사 `recommended` 태그와 대표·계절 메뉴는 추천 목록을 결정하지 않는다.

`feature_id`는 기존 `make_feature_id` 값이다 — POI의 `feature_id`(Map PG UUID)가 아니므로 `/features/{id}`·POI 추가에 쓰지 않는다.

## 휴게소 장소 상세 — `GET /transport/rest-areas/{state_feature_id}`

2026-12-02 소유자 결정 — 지도 '휴게소' 분류 칩으로 고른 **휴게소 장소**(Map PG place, 분류 `06040101`)의 방향별 유가·먹거리·
편의시설. 장소 상세 카드(`GET /features/{id}/detail-card`)의 `rest_area_insights_available`이 true일 때만 웹이 부른다(서버 계산:
`PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED` + 인증된 Transport client + 분류 `06040101` + `transport_ref.kind="rest_area"`). 값은
Transport 상태 API에서 온다(ADR-086 "기본 화면 값" — `docs/decisions.md` ADR-086 결과 2026-12-02 분류).

- 키: 카드 `transport_ref.kind="rest_area"`(Map #1604 — `natural_key`·`state_feature_id`·`std_rest_code`)의 `state_feature_id`로 위
  상세를 바로 부른다. **키가 없는 카드는 칸이 없다**(기본 카드 그대로, 요청 0건). 장소 이름 + 500 m로 찾던 임시 폴백
  `GET /transport/rest-areas/by-place`와 `PINVI_REST_AREA_NAME_MATCH_FALLBACK_ENABLED`는 T-REST-AREA-REF ②(2026-12-03)로 걷었다 — 옛
  주소는 상태 id `by-place`로 해석돼 404다.
- 응답은 `TransportDetailResponse`다 — `item`(`layer=rest_area`, `feature_id`는
  transport 상태 id `f_global_…`라 POI·`/features/{id}`에 쓰지 않는다), `freshness`, `fuel_price_freshness`, `food`.
- `item.fuel_prices`는 늘 목록이다(Map ADR-136/#1604 목록·옛 단일 객체·null을 `RestAreaItem`이 편다 — #848). 계약을 어긴 행이
  있으면 그 휴게소 항목이 무효다: 레이어 목록은 그 항목을 건너뛰고(대량이면 레이어 강등), 이 단건 경로는 503이다(행을 몰래 버려
  "유가 없음"처럼 보이지 않는다). 행의 표시 이름은 웹이 `@pinvi/domain` `restAreaFuelStationLabel`(#848)로 만든다.
- `fuel_price_freshness.stale`이면 화면이 늦은 갱신 안내를 붙인다 — **보이는 유가가 하나 이상일 때만**(빈 목록이면 "아직 없음" 한 줄).
  `food`는 위 상세와 같다(Map ADR-127, 없으면 null).
- 오류: 404 `TRANSPORT_FEATURE_NOT_FOUND`, 503 `TRANSPORT_UNAVAILABLE`/`TRANSPORT_DISABLED`. 웹은 404에 칸을 숨기고(기본 카드),
  503에 "다시 시도"를 보인다.

주유소 항목은 Transport가 주는 `brand_code`(오피넷 상표 코드 — 로고 선택용, 이름보다 우선)와 `source_last_seen_at`(기준정보 반영
시각)을 그대로 전하고(2026-11-27 추가, 둘 다 nullable), 교통 돌발은 `route_no`(노선 번호)를 전한다.
`prices[]`는 계약대로 `price: null`(지금 판매하지 않음) 행을 포함한다 — 숨기는 것은 표시 규칙이다.

### 표시 규칙(웹·모바일 공용, `@pinvi/domain` `fuelStation.ts`)

kor-travel-transport 공개 유가 화면(`/public/fuel`)과 같은 정보·모양이다.

- 취급하지 않는 유종(가격 null·0·음수·NaN)은 행을 만들지 않는다 — "판매 안 함"·"-"도 없다. 하나도 없으면 "등록된 유효 유가가
  없습니다." 한 줄. 가격 추이도 같은 규칙으로 점을 뺀다.
- 유종 이름·순서: 휘발유·고급유·등유·경유·LPG(오피넷 코드 오름차순 = transport 행 순서). 가격 `1,689원/L`.
- 관측 시각(transport `observed_at`과 같은 규칙: `provider_updated_at`이 있으면 그것, 없으면 `collected_at`)이 7일보다 오래면
  "오래됨" — 오늘 다시 수집했어도 공시가가 7일 넘게 그대로면 붙는다. 편의시설은 셀프·24시간·세차·정비·편의점 순서로 `true`인 것만.
- 상표: `brand_code`(없으면 이름 별칭)로 오피넷 원본 로고(`apps/web/public/fuel-brands/`). 자가상표·모르는 코드는 주유기 아이콘.
- 데이터 출처(접힘): 원천, 기준정보 반영, 유종별 제공기관 공시 시각.
- 지도 마커: 주유소는 상표 로고 칩 + 흰 가격 라벨("휘 1,650", 판매 유종만), 교통 돌발은 24px 원 배지. 화면 22,000px²당 1곳(6~60곳)
  예산을 넘을 때만 줌 14까지 묶고, 줌 10 이하는 늘 묶는다(transport `clusterAtScale`, 근사: 창 크기·받은 항목 수로 센다).
- 시군구 등급·평균 대비와 30일 그래프는 아래 가격 비교 API를 별도로 조회한다.

## 가격 추이 — `GET /transport/fuel-stations/{feature_id}/price-history`

| query         | 설명                                                   |
| ------------- | ------------------------------------------------------ |
| `days`        | 1~90, 기본 30 (`since = 지금(KST) − days`)              |
| `product_key` | `gasoline` 등. 아는 키(`gasoline`·`diesel`·`premium_gasoline`·`kerosene`·`lpg`)는 Transport `product_code`(`B027`·`D047`·`B034`·`C004`·`K015`)로 바꿔 Map이 서버에서 거르게 하고, 응답 값으로도 한 번 더 거른다 — 모르는 키는 `product_code` 없이 요청하고 빈 목록 |

응답 `{feature_id, status: available|unavailable, reason, truncated, items[], current_prices[], freshness}`.
`unavailable`은 오류가 아니다(`reason=disabled`: transport가 아직 추이를 내보내지 않음). 주유소 자체를 못 읽으면 404/503.
web은 `reason`이 `upstream_timeout`·`upstream_unavailable`이면 "잠시 후 다시 시도해 주세요", 그 밖에는 "아직 제공되지 않습니다"를 보인다.
`reason`은 Transport `PriceHistoryBlock.reason` enum 그대로다(Map e0131ec1 기준 `disabled`·`not_configured`·`upstream_not_found`·
`upstream_unsupported`·`request_rejected`·`upstream_no_collection`·`upstream_timeout`·`upstream_unavailable`·`upstream_rejected`·
`upstream_contract`, 모르는 값은 `upstream_contract`로 접는다). PinVi는 Transport에 cursor를 보내지 않고 **첫 페이지만** 읽는다 —
Transport `limit`은 한 페이지의 유종 합계 행 수(기본 200, 최대 1000)라 PinVi는 항상 `limit=1000`을 보낸다 — 90일 × 유종 5개가 한 페이지에
들어가고, `product_key`를 주면 다른 유종 행이 상한을 먹지 않는다. 그래도 넘치면 `truncated=true`(= Transport `has_more`)로 잘린다. 페이지를 이으려면 Map ADR-114 D6
규칙(같은 `product_code`, `since`/`until` 생략 또는 동일, 409 `TRANSPORT_PRICE_HISTORY_CURSOR_EXPIRED`면 처음부터, unavailable
페이지에서 멈춤)을 따라야 한다.

## 주유소 가격 비교·30일 이력 — kor-travel-transport 직접 (ADR-086)

PinVi 서버가 transport service export를 직접 부른다. 연결 세부는
[`docs/integrations/kor-travel-transport.md`](../integrations/kor-travel-transport.md). `station_id`는 주유소 상세 항목의
`natural_key`(오피넷 uni_id, `^[A-Za-z0-9]{1,32}$`)다. `PINVI_KOR_TRAVEL_TRANSPORT_BASE_URL`·`…_SERVICE_TOKEN` 중 하나라도 비면 두
경로 모두 404 `TRANSPORT_EXPORT_DISABLED`다.

### `GET /transport/fuel-stations/opinet/{station_id}/price-distribution`

| query          | 설명                                                                     |
| -------------- | ------------------------------------------------------------------------ |
| `product_code` | `B027`·`D047`·`B034`·`K015`·`C004` 중 하나. 생략하면 서버(transport)가 고른다 |

```jsonc
{ "data": {
  "station_id": "A0000104",
  "station": { "name": "…", "brand_code": "SKE", "brand_name": "SK에너지", "is_electronic": true, "is_kpetro": null },
  "stale": false,
  "distribution": {
    "product_code": "B027", "generated_at": "…", "update_pending": false, "minimum_sample": 3,
    "sido_name": "서울", "sigungu_name": "종로구", "grade_rule": [ … ],
    "sigungu": { "scope": "sigungu", "label": "종로구", "station_count": 5, "minimum_price": 1600, "average_price": 1690,
                 "maximum_price": 1800, "sufficient": true, "bin_width": 20, "histogram": [ { "start": 1600, "end": 1620, "count": 1 } ],
                 "quantiles": [ … ] },
    "sido": { … }, "nationwide": { … },
    "station": { "price": 1700, "sells_product": true, "products": ["B027", "D047"],
                 "comparisons": [ { "scope": "sigungu", …, "price": 1700, "difference": 10, "percentile": 60, "grade": "C+",
                                    "grade_label": "조금 비싸요", "sufficient": true } ],
                 "product_grades": [ { "product_code": "D047", "grade": "B", "grade_label": "평범해요", … } ] } } } }
```

오류: 404 `FUEL_STATION_COMPARISON_UNAVAILABLE`(`details.reason` = `station_not_found`·`station_region_unknown`·`station_not_priced`),
503 `TRANSPORT_EXPORT_UNAVAILABLE`(`details.reason`, transport `Retry-After` 전달), 422(잘못된 유종·키).

### `GET /transport/fuel-stations/opinet/{station_id}/price-history`

최근 30일, 모든 유종, 최신순. `price`는 null일 수 있다(그리지 않는다). `truncated=true`면 1000행을 넘어 오래된 쪽이 잘렸다.

```jsonc
{ "data": { "station_id": "A0000104", "stale": false, "truncated": false,
  "items": [ { "product_code": "B027", "observed_at": "2026-12-01T00:00:00Z", "price": 1700 } ] } }
```

오류: 404 `FUEL_STATION_HISTORY_NOT_FOUND`, 503 `TRANSPORT_EXPORT_UNAVAILABLE`(`no_history`·`query_timeout` 등).

`GET /transport/fuel-stations/{feature_id}` 응답에는 `fuel_insights_available: bool`이 붙는다(서버 설정 + `natural_key`). false면
웹은 위 두 경로를 부르지 않고 예전 시트를 그린다.

자연키가 없을 때에도 상태 ID 기반 `/transport/fuel-stations/{feature_id}/price-history`는 같은 Transport에서 조회한다.

## 오래 관측되지 않은 주유소

Transport `GET /v1/service/transport/fuel-stations/unobserved`가 90일 넘게 관측되지 않은 주유소를 준다. 판정은 Transport가 하고 PinVi는
숨김과 표시만 한다. 서버가 6시간마다 읽어 메모리에 둔다. 사용자 요청은 이 조회를 기다리지 않는다.

- 지도 레이어, 여행 장소 주변, `/features/nearby`, 통합 검색의 장소 결과와 MCP `search_features`에서 뺀다.
- 여행 조회와 공유 조회의 장소, 통합 검색의 내 장소, 주유소 상세, 장소 상세 카드는 그대로 두고 `operation_unconfirmed: true`를 싣는다. 화면은 "운영 여부 확인 필요"를 보이고 상세에는 이유를 한 줄 붙인다.
- 여행 조회와 공유 조회는 이미 확인한 것만 싣고 기다리지 않는다. 처음 보는 장소는 배경에서 확인해 다음 조회에 싣는다.
- Kakao·Naver로 저장한 주유소는 유가 자료와 이을 키가 없어 표시가 붙지 않는다.
- `evaluation.status`가 `unknown`이면 바로 아무것도 숨기지 않는다. `undetermined`에 든 주유소도 숨기지 않는다.
- 404, 503, 시간 초과, 형식 오류는 판정 불가다. 직전 목록을 마지막 성공에서 24시간까지만 쓴다. 그 뒤에는 모두 보인다.
- Map 장소에는 유가 자료의 키가 없어 Map 상세의 `transport_ref.natural_key`로 확인한다. 이름이 목록에 있는 곳은 기다려 확인하고, 분류가 주유소인 나머지는
  배경에서 확인해 다음 조회부터 뺀다. 확인하지 못하면 숨기지 않는다. 한 번에 20곳까지 묻는다.
- 통합 검색과 MCP 검색은 Map에 여유분을 더 청해 `limit`을 채운다.

설계는 [`docs/execplan/fuel-station-unobserved.md`](../execplan/fuel-station-unobserved.md)에 있다.

## 주유소 장소 상세 — `GET /transport/fuel-stations/{state_feature_id}` (2026-12-05)

검색 결과·PG 장소 카드로 연 **주유소 장소**(Map PG place, 분류 `06020000`, UUID id)는 예전에는 유가가 없는 기본 카드였다 — 유가
시트는 교통 레이어 마커에서만 열렸다. Map #1639가 주유소 place에 `transport_ref.kind="fuel_station"`(`natural_key` = OpiNet uni_id,
`state_feature_id` = 기존 주유소 상태 id `f_global_p_…`, 그 밖의 필드 없음)을 싣는다. 장소 상세 카드의 `fuel_station_insights_available`이
true일 때만(서버 계산: `PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED` + 인증된 Transport client + 분류 `06020000` +
`transport_ref.kind="fuel_station"` — 휴게소와 같은 조건) 웹이 `state_feature_id`로 이 경로를 부르고, 교통 레이어 시트의 주유소
본문(`FuelStationBody`)을 그대로 그린다. 응답의 `fuel_insights_available`이 true면 그 안에서 가격 비교·30일 추이도 uni_id로 묻는다
(위 절과 같다) — 카드 플래그는 "칸을 열 수 있나", 응답 플래그는 "칸 안에서 transport 직결을 부를 수 있나"다.

- PG place `feature_id`(UUID)로는 부르지 않는다(상태 id와 다른 이름공간). 키가 없는 카드는 칸이 없다(요청 0건).
- 404는 칸을 숨기고(기본 카드), 503은 "다시 시도". 지도 장소 표면(in-bounds)은 여전히 주유소 계층을 뺀다(`exclude=place:06020000`)
  — 이 칸은 검색·여행 장소처럼 사용자가 명시해 고른 주유소에서 열린다.

## 공항·지하철역 상세 — kor-travel-transport 직접 (ADR-086)

장소 상세 카드(`GET /features/{id}/detail-card`, place)에 Map 공개 상세의 transport 조회 키와 서버 계산 플래그가 붙는다.

| 카드 필드 | 뜻 |
| --- | --- |
| `transport_ref` | `null` 또는 `kind` 판별 union — `{kind:"airport", iata_code, icao_code}` · `{kind:"rail_station", anchor_identity_key, lines:[{identity_key, source, operator_name, line_name, station_number, operator_code, line_code, station_code, timetable_supported}]}` · `{kind:"ferry_port", port_key, source, port_id}`. 모르는 kind·어긋난 값은 null |
| `airport_insights_available` | 서버 설정 + 공항 키(영문 3자 IATA). false면 웹은 아래 공항 두 경로를 부르지 않는다 |
| `station_timetable_available` | 서버 설정 + `timetable_supported` 노선 ≥1(일반철도·KTX `kric_general_portal`은 false) |
| `ferry_timetable_available` | 서버 설정(상태 조회 포함) + 항구 키 |

연결 세부·캐시·오류 매핑은 [`docs/integrations/kor-travel-transport.md`](../integrations/kor-travel-transport.md) §3.2·§3.3. 세 경로 모두
로그인 필요, 설정이 없으면 404 `TRANSPORT_EXPORT_DISABLED`, 일시 장애는 503 `TRANSPORT_EXPORT_UNAVAILABLE`(`details.reason`, transport
`Retry-After` 전달). PinVi 쪽 동시 상한(`details.reason=busy`, 내부 `BULKHEAD_FULL`)이면 transport 값이 없으므로 `Retry-After: 5`를
싣는다(주유소 두 경로도 같다). 웹은 400·422(키 형식 거절)를 "다시 시도"가 아니라 칸 숨김으로 다룬다.

### `GET /transport/airports/iata/{iata}/flights`

`iata` `^[A-Za-z]{3}$`. 오늘(한국) 출발·도착 전체, 예정 시각 순. 방향은 화면이 고른다.

```jsonc
{ "data": { "iata_code": "GMP", "local_date": "2026-12-02", "sample": false, "collected_at": "2026-12-02T02:58:40Z",
  "items": [ { "direction": "departure", "flight_number": "KE1101", "codeshare_flight_numbers": ["KE1101"], "airline": "대한항공",
               "scheduled_at": "2026-12-01T23:30:00Z", "estimated_at": "2026-12-01T23:40:00Z",
               "origin_airport": "김포", "destination_airport": "제주", "status": "출발", "line_type": "국내" } ] } }
```

오류: 404 `AIRPORT_FLIGHTS_UNAVAILABLE`(`airport_not_found`·`flights_unsupported`·`flights_disabled`), 503(`flights_upstream_unavailable`·
`flights_rate_limited`·`busy`·`transient_db`·`upstream_*`), 422(IATA 형식).

### `GET /transport/airports/iata/{iata}/parking`

```jsonc
{ "data": { "iata_code": "GMP", "airport_name": "김포국제공항", "stale": false,
  "totals": { "lot_count": 2, "available_spaces": 310, "total_spaces": 2400, "occupancy_ratio": 87.1, "observed_at": "…" },
  "lots": [ { "parking_lot_name": "국내선 제1주차장", "terminal": "국내선", "category": "단기", "available_spaces": 27,
              "total_spaces": 1200, "occupied_spaces": 1173, "occupancy_ratio": 97.8, "congestion_label": "혼잡",
              "observed_at": "…", "fresh": true, "typical": { "sample_days": 4, "occupancy_ratio": 85.0 }, "comparison": "busier" } ],
  "typical_now": { "weekday": 2, "hour": 12, "history_days": 28, "threshold_points": 10.0, "lot_count": 2, "occupancy_ratio": 87.1,
                   "typical_occupancy_ratio": 74.6, "difference_points": 12.5, "comparison": "busier", "label": "평소보다 붐빔" },
  "weekday_hour_available": true,
  "weekday_hour": { "history_days": 14, "rows": [ { "weekday": 0, "weekday_name": "월", "observations": 2016,
                                                     "average_available_spaces": [412.5, "… 24칸 (관측 없는 시 null)"] } ] } } }
```

`comparison`은 `busier`·`usual`·`quieter`·`insufficient`(비교할 주차장 없음 — `label` null). `weekday_hour` 칸 값은 **주차장 관측 하나당**
평균 여유 면(공항 합계 아님). 오류: 404 `AIRPORT_PARKING_UNAVAILABLE`(`airport_not_found`·`no_parking_data`), 503(`query_timeout`·`busy`·…).

### `GET /transport/airports/iata/{iata}/departure`

출발 수속의 지금 상태다. 국내선 다섯 공항(김포·김해·제주·청주·대구)은 혼잡도와 체크인부터 탑승까지 걸리는 시간, 인천은 출국장마다의 대기다. 저장된 값만
3초까지 기다려 읽는다.

- `congestion`, `process_time`: 값마다 `observed_at`(없으면 `collected_at`)이 기준이다. `total_seconds`에는 탑승에서 출발까지가 들어 있지 않다.
- `departure_gates`: `wait_minutes`는 null일 수 있고, `wait_over_limit`은 원천이 "60분 넘음"으로 준 것이다.
- 화면은 기준 시각에서 15분이 지나면 흐리게, 1시간이 지나면 그 값을 숨긴다. 남은 값이 없거나 오류이면 칸을 만들지 않는다.
- 오류: 404 `AIRPORT_DEPARTURE_UNAVAILABLE`(`departure_unsupported`), 503(`no_history`는 아직 수집 전).

### `GET /transport/airports/iata/{iata}/buses`

공항버스 노선이다. `first_time`, `last_time`, `interval`은 제공기관의 글 그대로라 오래된 안내가 섞여 있다. `suspended`는 운행 중지로 안내된 노선이고, 지금도
쉬는지는 알 수 없다. 요금이 null이면 모른다는 뜻이다. 노선이 없으면 404 `AIRPORT_BUSES_UNAVAILABLE`(`no_buses`)이고 화면에는 공항버스 단추가 없다.

### `GET /transport/ferry-ports/supplement?port_key=`

항구에 들르는 항로의 순서, 월별 계획과 운항, 항구 시설이다. 오늘 다니는지는 시간표로 본다.

- `routes[].recently_operated`: true는 최근 열두 달에 다닌 기록이 있는 항로다. null은 모른다는 뜻이고 쉬는 항로가 아니다.
- `routes[].services[].stops`는 들르는 순서다. 시간표의 배 한 편과 이어지지 않는다.
- `routes[].monthly`는 최근 달부터다. 자료가 없으면 비어 있고 화면도 그 줄을 만들지 않는다. `weather_cancellations: null`은 세지 않은 달이다. 계획과 운항의 차이가
  모두 결항은 아니므로 "결항률"로 적지 않는다.
- `facilities[].reference_date`를 화면에 함께 적는다.
- 오류: 404 `FERRY_SUPPLEMENT_UNAVAILABLE`, 503 `TRANSPORT_EXPORT_UNAVAILABLE`. 어느 쪽이든 시간표는 그대로 보인다.

### `GET /transport/national-parks/parking?park_id=`

국립공원 하나의 주차장이다. `park_id`는 국립공원공단의 공원 번호이고, 번호가 똑같은 주차장만 준다. 이름이나 주소로 잇지 않는다. 없으면 `items`가 비어 있다.
자료에 좌표, 요금, 남은 자리가 없다.

### `GET /transport/ferry-ports/timetable?port_key=&date=`

여객선 항구 하나의 하루 **계획** 출발편. 결항은 그날 아침에 받은 운항예보로만 알고, 실시간이나 실제 운항 결과가 아니다. `port_key`는 카드의 `transport_ref.port_key`이고, `date`는 오늘(한국)부터
7일 안의 날짜다(비우면 오늘, 범위 밖은 422).

```jsonc
{ "data": { "port_key": "data_go_kr_maritime:SEA…", "service_date": "2026-12-23", "status": "available",
  "collected_at": "2026-12-22T21:10:00Z", "stale": false, "source_name": "…",
  "forecast_collected_at": "2026-12-22T22:07:00Z",
  "departures": [ { "departure_time": "2026-12-23T08:30:00+09:00", "vessel_name": "…",
                    "forecast_status": "not_operating", "forecast_reason": "풍랑주의보",
                    "vehicle_capacity": 42, "booking_url": null,
                    "destinations": [ { "port_name": "대청도", "fare_krw": 64500 } ] } ],
  "notices": [ { "title": "…", "provider": "인천광역시", "url": "https://…", "checked_on": "2027-01-02" } ] } }
```

- `status`: `no_departures`는 그날 등록된 출발편이 없음, `not_collected`는 아직 받지 못함이다. 화면은 둘을 다르게 적는다.
- `destinations`는 이름순이고 들르는 순서가 아니다. `fare_krw: null`은 요금을 모른다는 뜻이다.
- `forecast_status`: `not_operating`은 예보가 결항이라고 한 편, `operating`은 운항이라고 한 편, `unknown`은 모르는 편이다. **`unknown`과 `operating`은 화면에서
  다르게 표시하지 않는다.** `forecast_reason`은 결항 사유 원문이고 없을 수 있다. transport가 이 값을 주지 않거나 모르는 값을 주면 `unknown`과 null이며, 시간표는 그대로 준다.
- `vehicle_capacity`는 면허에 적힌 차량 적재 대수다. 그날 남은 자리가 아니다. 0은 차량을 싣지 않는 배, null은 모르는 것이다. `booking_url`은 울릉도·독도 편에만 있다.
- `forecast_collected_at`은 그날의 운항예보를 받은 시각이다. 예보는 아침에 그날 것만 받으므로 다른 날은 null이다.
- 화면은 결항한 배에 "결항"을 글자로 적고 사유를 붙인다. 결항한 배는 다음 배로 세지 않는다. 결항이 있는 날에만 "결항은 오늘 07:07에 받은 예보"처럼 받은 시각을 적는다.
- 오류: 404 `FERRY_TIMETABLE_UNAVAILABLE`(항구가 없거나 transport가 아직 시간표를 주지 않음), 503 `TRANSPORT_EXPORT_UNAVAILABLE`.

### `GET /transport/rail-stations/timetable?identity_key=`

`identity_key`는 카드 `transport_ref.lines[].identity_key`(`|` 포함 원문, 1~400자, 제어 문자 금지 — 422). 점(`.`)으로만 된 키
(`.`·`..`)도 422다 — URL dot segment라 transport 경로가 접혀 다른 export를 부르게 된다(그러면 code 없는 404 → 거짓 `upstream_auth`).
client는 키의 `.`도 `%2E`로 인코딩한다. 일반철도·KTX 키는 transport를 부르지 않고 404다. 예정 시간표이며 실시간 도착 정보가 아니다.

```jsonc
{ "data": { "identity_key": "서울교통공사|2호선|222|강남", "station_name": "강남", "line_name": "2호선", "service_date": "2026-12-02",
  "basis": "calendar", "status": "stored", "collection_status": "stored", "stale": false, "collected_at": "…", "source_name": "KRIC",
  "next_departures_available": true,
  "groups": [ { "destination_name": "시청", "arrival_only": false, "first_time": "05:30", "last_time": "23:58",
                "next_departures": [ { "train_number": "2112", "departure_time": "12:10", "arrival_time": null,
                                       "origin_name": "성수", "destination_name": "시청" } ],
                "departures": [ "… 전체 예정(시각 순)" ] } ] } }
```

`status`는 `stored`·`not_collected`·`unlinked`·`day_unresolved`(시간표가 없어도 200). 시각은 `HH:MM`(서버가 원문 `HHMMSS`를 맞춘다).
오류: 404 `RAIL_STATION_TIMETABLE_UNAVAILABLE`(`station_not_found`·`timetable_unsupported`), 503(`query_timeout`·`busy`·…).

### `GET /transport/rail-stations/detail?identity_key=`

노선 하나의 앞뒤 역과 이 역의 편의시설. 키 규칙은 시간표와 같다.

```jsonc
{ "data": { "identity_key": "서울교통공사|2호선|222|강남", "station_name": "강남", "status": "stored", "stale": false,
  "collected_at": "…", "source_name": "KRIC",
  "routes": [ { "route_code": "2", "route_name": "2호선",
                "previous": { "status": "known", "stops": [
                  { "station_name": "교대(법원.검찰청)", "identity_key": "…",
                    "place": { "feature_id": "…", "coord": { "lon": 127.01, "lat": 37.49 } } } ] },
                "next": { "status": "unverified", "stops": [] } } ],
  "amenities": [ { "code": "elevator", "name": "엘리베이터", "status": "listed", "reference_date": "2025-12-31",
                   "items": [ { "ground": "지하", "floor": "1", "end_ground": "지상", "end_floor": "1", "exit_number": "1" } ] } ] } }
```

`previous`·`next`는 노선 자료의 순번이 하나 작은 역과 큰 역이다. 상행·하행을 뜻하지 않는다. 이웃 `status`는 `known`·`list_end`·
`branched`·`sequence_gap`·`unverified`다. `stops`는 `known`이면 한 역, `branched`면 두 역 이상이고 나머지는 비어 있다. `place`는 Map에서
찾은 그 역의 장소이고, 없으면 null이다. Map이 0.4초 안에 답하지 않거나 읽지 못해도 200이며 모든 `place`가 null이다. `list_end`는 순환선의 이음매일 수도 있어 종점으로 쓰지 않는다.
`amenities`의 `status`는 `listed`·`no_data`·`not_collected`이고, 시설의 값은 원문 문자열이다. 옛 transport면 빈 배열이고, 형식이 다른 시설 종류는 빠진다.
`operation_status`는 승강기류의 운행 상태 원문이며 파일을 만든 때의 상태다. 자료가 없다는 것이
시설이 없다는 뜻은 아니다.
응답 `status`는 `stored`·`not_collected`·`no_data`·`not_listed`·`unlinked`(`stored`가 아니면 `routes`가 비고 200).
오류: 404 `RAIL_STATION_DETAIL_UNAVAILABLE`(`station_not_found`·`detail_unsupported`), 503은 시간표와 같다.

## 주차장·전기차 충전소·졸음쉼터·유람선과 도선 검색

로그인한 사용자가 `GET /transport/mobility/{dataset}` 또는 `transportApi(client).mobility(dataset, {q, limit, offset}, {signal})`로 조회한다. 서버가 교통 서비스의 같은 이름의 export를 읽는다. 설정이 없으면 404 `TRANSPORT_EXPORT_DISABLED`, 수집본이 없거나 계약이 어긋나면 503 `TRANSPORT_EXPORT_UNAVAILABLE`이다.

검색어 `q`는 최대 100자, `limit`은 1~500(기본 100), `offset`은 0~10000000(기본 0)이다. 전국 문자열 검색이므로 지도 범위는 별도로 거른다. 응답 `data`는 `dataset`, `collected_at`, `has_more`, `items`로 구성한다. 다음 페이지는 반환 개수만큼 offset을 더한다. 수집 시각이 바뀌면 첫 페이지부터 다시 읽는다.

| dataset | 표시 정보 |
| --- | --- |
| parking | 15134478 주차장 주소와 총 면수, 입구 좌표 |
| parking-live | 15099883 주차장과 무료 시간. 검색어가 있으면 교통의 `parking-spaces`에서 같은 번호의 남은 자리와 수집 시각을 붙인다 |
| ev | 충전소 운영사, 운영 시간, 전체·사용 가능 수, 최대 kW 및 충전기별 상태와 갱신값 |
| shelters | 졸음쉼터의 노선, 방향, 주소와 시설 정보 |
| small-ferry | 유람선과 도선 항로의 타는 곳, 내리는 곳, 거리. 좌표가 없다 |

항목 키는 `dataset`과 `provider_id`의 조합이다. Map 장소 ID로 쓰지 않는다. 위도 또는 경도가 없으면 마커는 생략한다. `availability_collected_at`은 남은 자리를 받은 시각이다. 시각이 있는데 `available_spaces`가 0이거나 null이면 화면은 "남은 자리를 알 수 없어요"라고 적는다. 원천의 0이 만차인지 알 수 없어 "만차"라고 쓰지 않는다. 받은 지 90분이 지났거나 시각이 없으면 남은 자리 줄을 만들지 않는다. 검색과 장소 상세 모두 화면 복귀 시 만료 여부를 다시 확인한다. 주차장명으로 검색한 뒤 `@pinvi/schemas`의 `matchParkingLot(page, card, offset)`으로 첫 페이지에 전체 결과가 있고 이름과 주소가 정확히 한 번 일치할 때만 연결한다.

기존 지도 레이어 `rest_area`와 `/transport/rest-areas/{feature_id}`는 계속 고속도로 휴게소 상태를 제공한다. 이 항목의 `facility_type`은 `service_area`다. 졸음쉼터는 `shelters`에서 `facility_type=rest_area`로 받는다. 장소 카드에서는 `rest_area_insights_available`이 참인 경우에만 휴게소 상세를 호출한다.
