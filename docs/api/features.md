# Feature API (`/features/*`)

`kor-travel-map` 독립 프로그램의 지도 feature를 Pinvi가 OpenAPI HTTP로 읽어서
클라이언트에 제공한다. **Pinvi는 응답 셰입을 갖고, 데이터는 kor-travel-map
`openapi.user.json` 계약으로 가져온다**(ADR-026 / ADR-003). 공통 규약
[`common.md`](./common.md).

## 1. 책임

- 본 API는 Pinvi가 제공 — URL/응답 셰입은 본 저장소 소유
- 데이터는 kor-travel-map API `12701`의 OpenAPI HTTP 호출
  (`docs/kor-travel-map-integration.md`)
- Pinvi는 provider/feature 도메인 wrapper를 두지 않음. HTTP client는 transport
  역할만 한다.
- 좌표를 query/body에 받는 endpoint는 `app.location_access_log` 자동 적재
  (`docs/architecture/user-location.md`)

### 1.1 `status` 필드 제거 (breaking, 2026-08-21)

`FeatureSummary`/`FeatureDetail`/detail-card 응답에 **`status` 키가 더 이상 없다.**
kor-travel-map의 3축 feature state cutover(`1f2bdc3a feat(api): complete feature state
cutover`)로 user 표면(`FeatureSummary`/`NearbyFeatureSummary`/`FeatureDetailResponse`)에서
`status`가 삭제됐고 **대체 필드가 없다** — lifecycle/publication/quality 3축은 admin 표면
전용이라 일반 사용자 응답으로 내려오지 않는다. 2026-08-17~2026-08-20 사이에는 web/mobile
계약을 깨지 않으려고 **항상 `null`인 키만** 남겨 뒀고, T-VN-42에서 그 키까지 제거했다.

값은 그 기간 내내 `null`이었으므로 이 필드로 분기하던 클라이언트는 이미 아무 정보도 얻지
못하고 있었다 — 표시 동작은 바뀌지 않고 키만 사라진다. feature의 상태가 필요하면 admin 표면의
3축(`lifecycle_state`/`publication_state`/`quality_state`)을 쓴다. 재도입 방지 게이트:
`apps/api/tests/unit/test_feature_schemas.py`(선언 등호 + OpenAPI 노출),
`apps/web/tests/featureContract.test.ts`(Zod 미러).

## 상세 카드 대기 예산 (#663)

GET /features/{feature_id}/detail-card는 Map 상세·카탈로그·선택적 카카오/네이버 보강이
하나의 2.5초 handler 대기 예산을 공유한다. UI 3초 목표에서 인증·직렬화·전송 여유를
남긴 값이며 네트워크·인증까지 절대 3초를 보장하는 계약은 아니다.

정본 DTO를 못 받으면 기존 503 FEATURE_SERVICE_UNAVAILABLE로 종료한다. 정본을 이미
받았으면 기본 카드와 완료된 보강 결과를 보존하고, 늦은 부분을 degraded_providers로
표시한다. category_labels는 카탈로그 조회 실패/대기 포기를 뜻한다. 정상 카탈로그에
없는 코드라는 이유만으로 저하를 표시하지 않는다. 카카오·네이버는 기존 provider 이름을 쓴다.
초기 모달과 행사 등 모든 kind에서도 부분 정보 안내를 표시한다. 카드 wire shape와 색상은 같다.

한 요청의 취소는 공유 카탈로그 갱신을 취소하지 않고 사용자 요청 취소도 부분 성공으로 바꾸지 않는다.
고정 단계 map_detail/category_wait/enrichment 및 전체 시간, API 로그 DB 저장 대기를 별도
구조화 로그로 남긴다. HTTP latency 수치에 DB 로그 저장 시간이 포함된 것으로 해석하지 않는다.
운영 워터월드 제주 8.5초의 직접 원인은 이 소스 수정만으로 확정하지 않는다.

## 상세 카드의 "이 장소를 덮는 구역" (2026-11-27)

detail-card의 `containing_areas[]`(`feature_id`·`name`·`area_kind`·`category_label`)는 Map
`GET /v1/features/{id}/containing-areas`(`area_kind`=national_park·protected_area·hazard_zone, 작은 면 먼저)의 투영이다.
place·event 카드에만 붙는다 — Map은 대표점 한 점으로 판정하므로 route·area 카드에는 의미가 없다. 카드 예산 안의
`containing_areas` 단계(자기 예산 0.8초, 자기 회로 `areas`)이고, 실패·예산 만료·404는 `degraded_providers`에
`containing_areas`로만 남는다. 플래그
`PINVI_MAP_CONTAINING_AREAS_ENABLED`(기본 false)가 꺼져 있으면 Map을 부르지 않고 빈 목록이다 — Map 국립공원 경계
재적재 배포 뒤에 켠다. 화면은 `hazard_zone`만 경고 스타일이다.

## 산사태 예보 (2026-12-23)

`GET /features/{feature_id}/landslide-notice`는 장소의 시군구에 발효 중인 산사태 예보를 준다. 카드의 `landslide_notice_available`이 `true`일 때만 부른다.
카드는 예보를 읽지 않으므로 이 조회가 느려도 상세는 늦지 않는다. 규칙은 [설계](../design/landslide-notice.md)에 있다.

| `status`  | 뜻                                                                       |
| --------- | ------------------------------------------------------------------------ |
| `ok`      | 모두 읽었다. `notices`가 비면 발효 중인 것이 없다                        |
| `partial` | 읽지 못한 예보가 있다. `notices`가 비어도 없다는 뜻이 아니다             |
| `stale`   | 새 자료를 받지 못했다. `notices`는 앞서 받은 것 가운데 아직 발효 중인 것 |
| `unknown` | 발효 중인 것이 있는지 알 수 없다                                         |

`notices[]`는 높은 것부터이고 `kind`와 `issuer`는 원본 이름 그대로다. `as_of`는 산림청 자료를 마지막으로 받은 시각이다. `PINVI_LANDSLIDE_NOTICE_ENABLED`가
꺼져 있으면 카드에 `landslide_notice_available`이 없고 이 경로는 404 `LANDSLIDE_NOTICE_DISABLED`다.

## 다른 기관의 자료와 출발 전 확인 (2027-01-03)

규칙과 문구는 [설계](../design/new-source-data.md)에 있다. 아래 칸은 모두 선택이고, 내용이 없으면 응답에 나오지 않는다.

| 카드의 칸 | 뜻 |
| --- | --- |
| `picks[]` | 선정된 사실 한 줄(`title`, `line`) |
| `info_sections[]` | 접는 자료. 서버가 제목, 접었을 때의 한 줄, 묶음을 만든다 |
| `article` | 한국민족문화대백과사전 글. 있으면 `introduction_supplements`의 위키백과는 비운다 |
| `park_id` | 이 장소가 국립공원이면 그 공원의 번호. 주차장 안내가 쓴다 |
| `safety_available` | `true`일 때만 `/safety`를 부른다 |
| `heritage_zones_available` | `true`일 때만 `/heritage-zones`를 부른다 |

Map이나 Forest의 부가 자료를 읽지 못하면 나머지를 보이고 `degraded_providers`에 `place_info`를 넣는다.

`GET /features/{feature_id}/safety`는 `sections[]`를 준다. 모양은 `info_sections`와 같다. 탐방로 통제 공지, 공원에만 붙은 공지, 산불위험예보가 이 순서로
나온다. 알릴 것이 없으면 빈 목록이다. 통제 공지를 읽지 못하면 503 `SAFETY_UNAVAILABLE`이다. 산불위험예보만 읽지 못하거나 4초 안에 오지 않으면 그 칸 없이 `wildfire_unread`가 `true`다. 예보가 없거나 이 기능이 꺼져 있으면 `false`다. 카드는 이 조회를 기다리지 않는다.

`GET /features/{feature_id}/heritage-zones`는 `zones[]`(`title`, `zone`=`designated`·`buffer`, `geometry`=MultiPolygon)를 준다. 지정·보호구역의 참고용 경계다.

날씨 응답(`/features/{id}/weather`, 일정 장소의 날씨)의 `alert_check`는 기상특보 수집이 끊겼을 때만 있다. `last_success_at`은 마지막으로 받은
시각이고 `last_alerts[]`는 그때의 특보 이름이다. 이때 `metrics`에는 특보가 없다.

## 상세 카드의 transport 조회 키 (2026-12-02, ADR-086)

place 카드에 Map 공개 상세 최상위 `transport_ref`(공항·기차역·지하철역·여객선터미널만, Map #1602)를 typed로 싣고, 서버가 정한
`airport_insights_available`·`station_timetable_available`·`ferry_timetable_available`(transport 설정 + 쓸 키)을 더한다. 역 노선마다 `timetable_supported`
(일반철도·KTX `kric_general_portal`이면 false)도 서버가 더한다. 카드 경로는 transport를 부르지 않는다 — 웹이 그 칸을 열 때
`/transport/airports/iata/{iata}/…`·`/transport/rail-stations/timetable`·`/transport/rail-stations/detail`을 부른다. 모양·오류는 [`docs/api/transport.md`](transport.md)
"공항·지하철역 상세".

고속도로 휴게소(분류 `06040101`, 2026-12-02 소유자 결정)는 Map #1604의 `transport_ref.kind="rest_area"`(`state_feature_id`)로 연다 —
서버가 `rest_area_insights_available`(`PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED` + service token + 분류 + `transport_ref` rest_area)을 정하고,
웹은 true일 때 `/transport/rest-areas/{state_feature_id}`를 부른다. 키가 없으면 칸 없이 기본 카드다(이름 매칭 폴백은
T-REST-AREA-REF ②로 걷었다). [`docs/api/transport.md`](transport.md) "휴게소 장소 상세".

주유소(분류 `06020000`, 2026-12-05 소유자 결정)도 같은 모양이다 — Map #1639의 `transport_ref.kind="fuel_station"`
(`natural_key` = OpiNet uni_id, `state_feature_id` = Map 주유소 상태 id)로 연다. 서버가 `fuel_station_insights_available`
(`PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED` + service token + 분류 + `transport_ref` fuel_station)을 정하고, 웹은 true일 때
교통 레이어 주유소 시트와 같은 `/transport/fuel-stations/{state_feature_id}`를 불러 같은 본문을 그린다. 그래서 통합 검색·PG 장소
카드로 연 주유소에도 유가가 보인다. 키가 없으면(Map #1639 배포 전) 칸 없이 기본 카드다. [`docs/api/transport.md`](transport.md)
"주유소 장소 상세".

카드의 `operation_unconfirmed`는 90일 넘게 유가 자료에 나오지 않은 주유소에서만 `true`다. 화면은 "운영 여부 확인 필요"를 보인다.

## 2. Endpoint

### 2.1 `GET /features/in-bounds`

viewport 안 feature 조회 + zoom별 클러스터링. 필터는 **OR**다 — `kinds`와 `category_groups`(장소 세부 분류) 중 하나라도
맞으면 보인다. 설계 정본: [`docs/architecture/explore-map-category-chips.md`](../architecture/explore-map-category-chips.md)
(Map 선택자 계약은 Map ADR-134·`docs/architecture/feature-match-selectors.md`).

```http
GET /features/in-bounds?min_lon=129.0&min_lat=35.0&max_lon=129.2&max_lat=35.2&zoom=12&kinds=event&category_groups=02010000&category_groups=02020000
Cookie: pinvi_access=...
```

- `min_lon`, `min_lat`, `max_lon`, `max_lat`: 지도 범위(EPSG:4326). 네 값을 모두 보낸다. 옛 `bbox=min_lon,min_lat,max_lon,max_lat`도 받는다.
  둘을 섞거나 하나가 빠지면 400이다. 응답의 `bbox`에도 같은 이름이 있고, 옛 `lng_min`…`lat_max`는 같은 값으로 남는다.
- `zoom`: 5~19 (`apps/api/app/api/v1/features.py`와
  `packages/schemas/src/feature.ts` 기준. Satellite/Hybrid는 z18까지)
- `kinds`: `place,event,notice,price,weather,route,area` 중 반복 파라미터 (`kinds=a&kinds=b`)
- `category_groups`: 장소(place) 분류 그룹 반복 파라미터 — 8자리 Map 카탈로그 코드이고 **그 하위 분류 전체**를 뜻한다
  (`02010000` = 음식점 전체). place에만 건다(`01000000` 관광지를 골라도 kind=event 축제는 따라오지 않는다).
  서버는 칩을 모른다 — 웹 칩 하나가 코드 여럿일 수 있다('역' 칩 = `06030300` 기차역 + `06030200` 지하철역, 부모
  `06030000`은 버스 정류장·택시 승강장까지 포함해 쓰지 않는다. '공항' = `06050000`. '휴게소' = 고속도로 휴게소 `06040100`
  — Map이 적재하는 `06040101`이 그 하위, 2026-12-02).
- `exclude_category_groups`: 결과에서 뺄 장소 분류 반복 파라미터(8자리 코드, 하위 분류 전체). 고른 것보다 우선하고
  묶음 개수에도 들지 않는다. 웹은 낮은 확대에서 역·공항·여객선터미널을 뺄 때 쓴다.
- `unclustered_category_groups`: 묶음에 넣지 않고 하나씩 받을 장소 분류 반복 파라미터. 묶음으로 답할 때만 효과가 있다 — 그 분류를 묶음에서
  빼고 개별 항목으로 한 번 더 조회해 `items`에 합친다. 웹은 공항과 여객선터미널에 쓴다. 두 파라미터는 중복 제거 뒤 합쳐 8개 이하다(넘으면 422
  `details={"max_items":8,"received":n}`).
- **공중화장실**(`05060000`)은 `category_groups`로 그 분류를 고를 때만 온다. 전체, `kinds=place`, 편의시설(`05000000`), 추천에는 들지 않고 묶음
  개수에서도 빠진다. `kinds=place&category_groups=05060000`은 장소와 화장실을 함께 준다.
- 의미: `kinds`와 `category_groups`가 둘 다 비면 기본 3 kind(`place·event·notice`). 아니면 `kinds ∪ (place 중 각 그룹)`.
  `price`는 2026-12-02에 기본에서 뺐다 — Map migration 419가 PG 유가 price feature를 모두 퇴역시켰다(휴게소 유가는 휴게소 장소
  상세, `docs/api/transport.md`). `kinds=price`를 직접 보내면 그대로 전달한다(빈 결과).
  kinds + category_groups는 중복 제거 뒤 **16개 이하**(넘으면 422 `VALIDATION_ERROR` `details={"max_items":16,"received":n}`),
  그룹 값은 8자리 숫자(아니면 422 `details={"parameter":"category_groups","invalid_values":[...]}`). 카탈로그에 없는 코드·
  미분류 `00000000`은 Map이 판정하고 그 422 `details`의 선택자 키(예: `{"unknown_categories":["02019900"]}`)만 싣는다.
- `category`(**없앤 파라미터**): 선언은 남아 있지만 값을 보내면 422 `PARAMETER_REMOVED` — `category_groups`를 쓴다. 적중은
  `pinvi_api_removed_parameter_hits_total{route,parameter}`로 세고, 14일 연속 0건이면 선언을 지운다.
- `forest_groups`: 지도 단추 "숲·산"에서 고른 묶음 반복 파라미터. `trail`, `forest`, `park`, `view`, `facility`다. 다른 선택과 더해지고, 이것만 보내면 Map을 부르지 않는다. 줌 13부터
  하나씩, 그보다 넓으면 서버가 화면 64px 칸으로 묶어 `clusters`로 준다. 고르지 않으면 이 묶음에만 있는 자료(경관자원, 조망점 등)는 지도에 나오지 않는다.
- `cluster_unit`(선택), `limit`(기본 500, 최대 2000 → kor_travel_map `max_items` 그대로)
- include_geometry(기본 false): zoom14 이상에서 route/area GeoJSON을 요청한다. 낮은 zoom에서는 422다. 탐색·여행 지도는 실제 줌을 먼저 확인하고 point 조회와 별도로 호출한다. 도형 요청은 bbox 가로·세로 1.0° 이하만 받고(초과 422, zoom은 호출자가 고르는 값이라 범위를 따로 묶는다) `limit`은 200으로 잘린다. 계약을 어긴 도형 하나는 웹이 그 항목의 geometry만 비운다.
- items[].geometry는 LineString/MultiLineString/Polygon/MultiPolygon 또는 null이다. 내부 구멍을 보존하며 geometry가 있어도 nullable coord를 임의 중심점으로 채우지 않는다.
- `forest_group`은 `forest_groups`로 찾은 장소에만 있고, 그 장소가 든 묶음이다. 많아서 일부만 들었으면 `forest_truncated`가 참이고 묶음의 수도 실제보다 적다. 이때 지도 단추에
  "숲·산 · 일부"라고 적는다. 상한을 넘으면 다른 분류와 반씩 나눈다.
- truncated는 Map과 숲 정보 서버(forest)의 잘림 여부를 보존한다. true면 일부 결과이므로 지도 범위를 좁혀 다시 조회할 수 있도록 안내한다.
- degraded_sources는 답하지 못해 빠진 출처다(통합 검색과 같은 이름). forest가 답하지 않으면 `["features"]`이고, 이때 숲·산 장소가 빠졌을 수 있다. 항구 목록(transport)은 서버가 미리 읽어 두고, 서버가 뜬 뒤 한 번도 읽지 못했을 때만 여기에 든다. 화면은 받은 장소를 보이고 "일부 장소를 불러오지 못했습니다."와 "다시 시도"를 띄우며, 이 응답을 기억하지 않는다. `truncated`만 참이면 알리지 않는다.
- `recommendations`는 `concierge`, `heritage`, `forest` 중 최대 세 값을 반복해서 보낸다. Map의 대표 원천 필터로 합집합을 구하고, 별도 분류 조건이 없으면 장소만 조회한다. 국가유산투어는 국가유산청 등록 장소를 가리킨다.
- 단위를 지정하지 않으면 줌 12·13에서도 개별 항목을 조회하며 응답은 원래 줌을 유지한다. 지도는 줌 12까지만 인접한 항목을 다시 묶는다. 더 낮은 줌의 지역 집계도 `singleton`이 있으면 직접 선택할 수 있는 마커로 반환한다. 단위는 `cluster_unit`에 담긴다.

응답 200 — 개별 feature(`items`) + 서버 cluster(`clusters`) 분리:

```jsonc
{
  "data": {
    "items": [
      {
        "feature_id": "f_2611000000_p_abc123...",
        "kind": "place",
        "name": "광안리 해수욕장",
        "coord": { "lon": 129.118, "lat": 35.155 }, // null 가능
        "category": "01060100", // Map 카테고리 코드(필터·마커 계약)
        "category_label": "해수욕장", // 표시용 이름(코드의 잎 단계, 모르면 null) — 화면은 이것만
        "marker_color": "P-07",
        "marker_icon": "swimming",
      },
    ],
    "clusters": [
      {
        "cluster_key": "11680", // 행정구역 코드(자연키)
        "coord": { "lon": 127.04, "lat": 37.52 },
        "feature_count": 47,
      },
    ],
    "cluster_unit": "sigungu",
    "truncated": false,
    "degraded_sources": [],
    "zoom": 12,
    "bbox": { "lng_min": 129.0, "lat_min": 35.0, "lng_max": 129.2, "lat_max": 35.2 },
  },
}
```

kor-travel-map 호출: `GET /v1/features/in-bounds` (평면 `lon`/`lat`, `cluster_key`, `max_items`) — 필터는 선택자
`match`(OR)·`exclude`(제외 우선)로만 보낸다(옛 `kind`·`category`는 보내지 않는다). `match = kinds + ["place:" + g]`(둘 다
비면 기본 4 kind), `exclude = [<실효 kind>:06020000 …] + ["place:" + 제외 분류 …]`.

**주유소 제외(2026-12-01, Map ADR-134)**: 주유소 계층(`06020000` = Map `TRANSPORT_FUEL` 하위 전체)은 **실효 kind마다** Map
`exclude`로 Map 술어 안에서 뺀다 — 그래서 묶음(`clusters[]`) 개수와 `items`가 같은 술어에서 나온다(예전에는 PinVi가 응답에서
걸러 묶음에만 주유소가 남았다). 주유소는 transport 레이어("주유소" 토글)만 그린다. 예외 규칙이 없어 `category_groups=06020000`도
빈 결과다. PinVi는 응답을 거르지 않으므로 여유분을 더 청하지 않고, `truncated`는 Map 값 그대로다. 통합 검색(`GET /search`)과
여행 장소(POI)는 사용자가 고른 것이라 이 규칙으로 거르지 않는다(nearby의 주유소 거르기는 후속 PR-4b까지 남는다).

**필터 확인(fail closed)**: Map 응답 `meta.feature_match`(적용한 선택자 echo)가 보낸 선택자와 집합으로 다르거나 없으면 결과를
쓰지 않고 **503 `FEATURE_FILTER_UNVERIFIED`**를 낸다 — Map 장애(`FEATURE_SERVICE_UNAVAILABLE`)와 구분된다. 옛 Map이 모르는
query를 조용히 버리고 거르지 않은 결과를 주는 경우를 막는다.

Rate limit: 분당 60회 per user. 클라이언트 측 디바운스 250ms + AbortController 권장.

### 2.2 `GET /features/{feature_id}`

feature 상세.

```http
GET /features/f_2611000000_p_abc123...
```

응답 200:

```jsonc
{
  "data": {
    "feature_id": "f_2611000000_p_abc123...",
    "kind": "place",
    "name": "...", // 표시명 (kor_travel_map `name`)
    "coord": { "lon": 129.0, "lat": 35.0 }, // null 가능
    "category": "01070100",
    "category_label": "사적·기념물", // in-bounds·nearby·상세·detail-card 공통(모르면 null)
    "address": {
      /* 구조화 주소 객체 (kor_travel_map 원본) */
    },
    "legal_dong_code": "1168010100",
    "sido_code": "11",
    "sigungu_code": "11680",
    "marker_color": "P-07",
    "marker_icon": "swimming",
    "urls": { "homepage": "...", "review_naver": null },
    "detail": {
      // kind+category별 payload (kor_travel_map PlaceDetail / EventDetail / ...)
      "phones": ["051-..."],
    },
    "updated_at": "...",
  },
}
```

kor-travel-map 호출: `GET /v1/features/{feature_id}` (`name`, 구조화 `address`, `*_code`).

### 2.3 `GET /features/{feature_id}/weather`

선택한 장소의 좌표를 함께 보낸다. feature_id는 응답 연결용이다. lat 또는 lon이 빠지면 빈 카드다. Map에서 좌표를 다시 찾지 않는다.

```http
GET /features/{feature_id}/weather?lat=35.155&lon=129.118&asof=2026-06-02T14:00:00%2B09:00
```

`asof`(선택): 보고 싶은 **관측/예보 시각**(valid time). 생략하면 최신 카드.
offset을 붙인 KST 값(`+09:00`)을 권장한다 — offset 없이 보내면 서버가 **KST(Asia/Seoul)로
해석**하고(`app/api/v1/features.py normalize_asof_query`), offset이 있으면 그대로 존중한다.

서버가 Weather 서비스에서 직접 읽는다(ADR-087). 서비스 클라이언트 미설정 시 503 WEATHER_SERVICE_UNAVAILABLE이다. 지난 KST 날짜는 빈 카드다. 오늘 이후에는 확인 가능한 부분만 반환하며 읽지 못한 경우 빈 카드다. 과거 요약은 여행 일자와 POI 상세에서 제공한다.

응답 200 — **평탄한 metric 목록 + `forecast_style` 태그**를 준다(KMA 시간축 그룹핑은
프런트 표현 계층):

```jsonc
{
  "data": {
    "feature_id": "...",
    "asof": "2026-06-10T12:00:00+09:00", // null 가능 — 요청 asof의 에코가 아니라 서버가 실제로 고른 시각
    "latest_at": "2026-06-10T11:00:00+09:00", // null 가능
    "is_stale": false,
    "source_styles": ["nowcast", "short"],
    "metrics": [
      {
        "metric_key": "T1H",
        "metric_name": "기온",
        "forecast_style": "nowcast", // nowcast|ultra_short|short|mid|observed|index|advisory
        "timeline_bucket": null,
        "valid_at": "...",
        "issued_at": null,
        "observed_at": null,
        "value_number": 23.0,
        "value_text": null,
        "unit": "℃",
        "severity": null,
      },
    ],
  },
}
```

프런트는 `forecast_style` 별로 metric을 그룹핑해 한 카드로 표시한다. Pinvi가
별도 KMA/AirKorea provider 변환을 직접 구현하지 않는다(금지룰 — `kor-travel-weather`에
위임).

### 2.4 `GET /features/nearby`

좌표 주변 feature 조회.

```http
GET /features/nearby?lon=129.118&lat=35.155&radius_m=5000&kinds=place,event
Cookie: pinvi_access=...
```

- 좌표: EPSG:4326 (`lon`/`lat` 쿼리 — 구 `lng`는 거부)
- `radius_m`: meter, 최대 `50000` (50km)
- `kinds`(반복), `category`(선택), `limit`(기본 100, 최대 500 → kor_travel_map `page_size`)

응답: `FeatureSummary[]` 배열 — `features_in_bounds`의 `items` 셰입에 **`distance_m`**
(기준 좌표로부터 거리, meter)가 추가된다. cluster는 없다.

kor-travel-map 호출: `GET /v1/features/nearby`. 기준 feature(등록된 POI cache target)가
있으면 `GET /v1/features/nearby/by-target`를 우선한다(admin flow 등록 필요 — 후순위).

주유소 장소·교통 notice는 in-bounds와 같은 규칙으로 뺀다(위 §2.1 "transport 레이어 항목 제외"). 공중화장실은 `category=05060000`일 때만 준다.

### 2.5 `POST /features/requests`

사용자가 "feature 추가 요청"을 Pinvi 소유 Admin 검토 큐에 등록한다. 이 엔드포인트는
`kor-travel-map`을 직접 호출하지 않고 `app.feature_suggestions`에만 적재한다. Admin
검사/승인 뒤 kor-travel-map feature change API로 반영하는 단계는 T-179에서 연결한다.

```http
POST /features/requests
Content-Type: application/json
Cookie: pinvi_access=...

{
  "type": "new_place",
  "kind": "place",
  "title": "새 카페",
  "coord": { "lon": 129.0, "lat": 35.0 },
  "categories": ["카페"],
  "note": "...",
  "coord_source": "map_pick"
}
```

`coord_source`(기본 `map_pick`)는 `coord`가 무엇인지 선언한다. `map_pick`은 사용자가 지도에서 고른
지점이라 개인위치정보가 아니고, `device`는 사용자 자신의 위치라 **위치 동의를 요구한다** — 없으면
`403 LOCATION_CONSENT_REQUIRED`다. 확인자료(`location_access_log`)에는 어느 쪽이든 출처가 함께
기록된다(ADR-063). `source`(`user`/`kakao`/`naver`)는 제안의 **provider 출처**로 이것과 다른 축이다.

`type`(기본 `new_place`)은 `new_place` | `correction` | `closure` 중 하나다. `correction`/`closure`
(기존 feature 정보 수정·폐업 제보)는 `target_feature_id`가 **필수**이고, `new_place`는
`target_feature_id`를 가질 수 없다(위반 시 `422 VALIDATION_ERROR`).

동일 사용자가 같은 `type` + `target_feature_id` + `kind` + 정규화된 `title` + 소수 6자리 좌표로
이미 `pending` 제안을 등록했다면 기존 row를 반환한다(`new_place`와 `correction`은 같은 이름/좌표여도
별개). 신규 등록은 사용자당 24시간 20건으로 제한하고, 초과 시 `429 RATE_LIMITED` +
`Retry-After: 86400`을 반환한다.

응답 201:

```jsonc
{
  "data": {
    "request_id": "uuid",
    "status": "pending",
    "type": "new_place",
    "kind": "place",
    "title": "새 카페",
    "coord": { "lon": 129.0, "lat": 35.0 },
    "categories": ["카페"],
    "note": "...",
    "target_feature_id": null,
    "created_at": "2026-06-09T11:10:00+09:00",
    "resolved_at": null,
  },
}
```

### 2.5.1 `GET /features/requests/{request_id}`

로그인 사용자가 본인이 등록한 feature 제안 1건을 조회한다. 다른 사용자의 제안은
존재 여부를 숨기기 위해 `404 RESOURCE_NOT_FOUND`로 응답한다.

```http
GET /features/requests/018f4b6e-1a2b-7c3d-8e9f-001122334455
Cookie: pinvi_access=...
```

응답 셰입은 `POST /features/requests`와 같다.

### 2.6 `GET /features/search`

장소/이벤트/공지 등 지도 feature 자유 텍스트 검색. Pinvi는 URL/응답 셰입만 갖고,
검색 인덱스와 ranking은 kor-travel-map HTTP 계약에 위임한다.

```http
GET /features/search?q=광안리&bbox=129.0,35.0,129.2,35.2&kinds=place,event&limit=20
Cookie: pinvi_access=...
```

- `q`: 2자 이상
- `bbox` (선택): bias용 bbox (`min_lon,min_lat,max_lon,max_lat`)
- `kinds` (선택): `place,event,notice,price,weather,route,area`
- `limit`: 기본 50, 최대 200

응답은 `FeatureSummary[]` 배열이다.

```jsonc
{
  "data": [
    {
      "feature_id": "f_2611000000_p_abc123...",
      "kind": "place",
      "name": "광안리 해수욕장",
      "coord": { "lon": 129.118, "lat": 35.155 }, // null 가능
      "category": "해수욕장",
      "marker_color": "P-07",
      "marker_icon": "swimming",
    },
  ],
}
```

호출 경계: feature 검색은 kor-travel-map `GET /v1/features/search`로 조회한다(분리 4-float
bbox + `page_size`). Naver/Kakao 검색 API는 현재 사용하지 않는다.

### 2.6.1 `GET /features/categories`

마커 범례 / 필터 칩용 카테고리 카탈로그. 저빈도 데이터 → 클라이언트 긴 `staleTime` 권장.

```http
GET /features/categories?active_only=true
Cookie: pinvi_access=...
```

응답은 `FeatureCategory[]` 배열:

```jsonc
{
  "data": [
    {
      "code": "01070100", // 8자리 카테고리 코드
      "label": "해수욕장",
      "parent_code": "010701",
      "depth": 3,
      "path": ["자연", "해안", "해수욕장"],
      "maki_icon": "swimming",
      "is_active": true,
      "sort_order": 5,
    },
  ],
}
```

`active_only`(기본 `true`)는 **Pinvi가 직접 적용한다** — kor-travel-map에는 전달하지 않는다.
kor-travel-map 호출은 `GET /v1/categories`(`include_counts`만 선언)이고, 필터는 응답 항목의
`is_active`로 Pinvi가 건다. 상류로 넘기던 시절에는 FastAPI가 모르는 query를 조용히 버려
`active_only=true`가 전량을 돌려주면서 필터가 걸린 척했다(kor-travel-map T-VN-04 F-1에서
`active_only` 삭제; 삭제 전에도 그 스위치는 목록이 아니라 `db_feature_count` 집계 기준만
바꿨다). 정본 카탈로그는 kor_travel_map이며 Pinvi는 필요한 필드만 투영한다.

현재 카탈로그 145건은 전부 `is_active: true`라 `active_only=true|false`의 결과는 같다. 이
필터는 kor_travel_map이 항목을 비활성화하는 순간부터 의미를 갖는다.

### 2.7 `GET /search`

통합 검색은 T-129 future endpoint다. 구현 시 한 화면에서 다음 bucket을 함께 반환한다.

```http
GET /search?q=광안리&viewport=129.0,35.0,129.2,35.2&limit=10
Cookie: pinvi_access=...
```

```jsonc
{
  "data": {
    "trips": [
      /* app.trips 검색 결과 */
    ],
    "my_pois": [
      /* 접근 가능한 trip_day_pois 검색 결과 */
    ],
    "features": [
      /* /features/search 결과 */
    ],
    "addresses": [
      /* kor-travel-geo v2 REST search 결과 */
    ],
  },
}
```

- `trips`, `my_pois`는 Pinvi `app` schema 검색이다.
- `features`는 본 문서 §2.6을 내부 호출 또는 서비스 함수로 재사용한다.
- `addresses`는 `kor-travel-geo` v2 REST search(ADR-025)로 조회한다. kor-travel-map 경유
  geocoding이나 `kor_travel_geo` in-process import를 쓰지 않는다.
- T-129 전까지 Web은 `/features/search` + local trip list search를 별도 호출한다.

## 3. 응답 정책

- 좌표 정밀도: 6자리 (~10cm) — 라이브러리 원본 그대로
- 단, 사용자 위치 자체를 응답에 포함할 때는 4자리 (`docs/api/common.md` §4.2)
- `feature_id`는 kor-travel-map `make_feature_id`가 발급한 안정적 불투명 문자열이다.
  Pinvi는 UUID나 특정 prefix 구조로 파싱하지 않고 그대로 저장·전달한다(ADR-028).
- `marker_color` / `marker_icon`은 라이브러리가 카테고리 마스터로 부여한 값.
  사용자가 POI에서 override한 값은 별도 (`docs/api/pois.md`)
- `same_feature_ids`는 이 표시가 대신하는 같은 곳의 다른 번호다. 지도 범위 조회에만 채운다. 그 번호로 담은 곳도 이미 담은 곳이다.

## 4. 캐싱

- 클라이언트: TanStack Query, `staleTime: 60_000` (1분)
- 백엔드: kor-travel-map HTTP 응답은 짧은 TTL 캐시를 둘 수 있다. 캐시 키에는 path,
  query/body, 사용자 권한 범위를 포함한다.
- viewport 동일 bbox+zoom 1분 캐시 (위에)

## 5. 구현 상태 (T-173/174/176/178 완료)

- [x] `apps/api/app/schemas/feature.py` Pydantic + `packages/schemas/src/feature.ts` Zod — kor_travel_map
      `openapi.user.json` 셰입 정합(`name`/평면 `lon`,`lat`/구조화 `address`/`cluster_key`/평탄 `metrics`)
- [x] `apps/api/app/api/v1/features.py` 라우터 — `clients/kor_travel_map.py` HTTP client 호출 + 응답
      투영 + 에러/저하 정책(T-178: 5xx/timeout→503, 429→Retry-After, 404)
- [x] `apps/api/app/clients/kor_travel_map.py` HTTP client + lifespan (T-170/171/181)
- [x] 클러스터링은 kor_travel_map 서버 위임 — Pinvi `services/cluster_query.py`(직접 `feature` SQL =
      경계 위반) 제거 (T-174)
- [x] `apps/api/app/middleware/location_audit.py` — `nearby` 좌표 query 적재
- [x] 통합 테스트 `tests/integration/test_features_api.py` + 매핑 단위 테스트
      `tests/unit/test_feature_mapping.py`

### 날씨 카드의 오래된 정보 표시

Weather 경로는 선택된 부분의 freshness.stale가 true이거나 source_status가 stale이면 내부 사실에 경고 근거를 보존한다. provider 중복 제거와 여행 날짜 선택 이후 남은 사실 중 하나라도 해당하면 카드의 is_stale가 true다. 위치 roster의 신선도와 위치 해석 캐시의 stale는 카드에 섞지 않으며, 대상 날짜가 과거라는 이유만으로 경고하지 않는다.

이 bool은 카드 전체에 업데이트가 지연된 자료가 포함됨을 뜻한다. 특정 현재기온 한 값이 오래됐다는 뜻은 아니다. freshness 메타 부재에서 false는 최신 검증을 뜻하지 않으며, 근거 없는 수집 SLA를 새로 정하지 않는다.

## 장소 카드의 교통 정보

`GET /features/{feature_id}/detail-card`의 장소 응답에서 아래 항목은 선택 사항이다. 원천별 근거는 기존 소개나 저장한 메모와 분리해 표시한다.

- `parking_lot`은 Map 주차장의 `capacity`(면수), `classification`(구분), `fee`(요금 안내)다. 빈 값은 미상이다. 여유 면수는 [교통 검색](transport.md)에서 별도로 조회한다.
- `facility_type`은 휴게소 `service_area`와 졸음쉼터 `rest_area`를 구분한다. 쉼터의 `shelter`에는 노선 번호·이름, 방향, 주차 면수, 화장실 여부, 편의시설, 기준일, CCTV 수가 들어간다. 쉼터에는 휴게소 유가·음식 정보를 연결하지 않는다.

경로 요약 `route`에는 Map이 제공하는 경우 `route_idx`, `route_name`, `mountain_name`, `dataset_id` 문자열도 전달한다. 앞자리 0을 보존한다.
