# Notice Plan API (`/notice-plans/*`, `/admin/notice-plans/*`)

Admin이 작성한 **추천 여행 plan** 사용자 조회 + 사용자 trip으로 copy + Admin CRUD.
도메인 상세는 [`docs/architecture/notice-plans.md`](../architecture/notice-plans.md).
공통 규약 [`common.md`](./common.md).

> **혼동 주의**: 본 문서의 "notice plan" ≠ SPEC V8 D-10 "notice feature"
> (지도 위 공지·자연현상). 두 도메인은 별개. 자세히는 ADR-013.
> ADR-029 이후 DB/ORM 정본 이름은 `curated_trip_plans` /
> `curated_plan_pois` / `curated_plan_attachments`다. `/notice-plans` 경로와
> `notice_plan_id` / `notice_poi_id` 응답 필드는 Sprint 4 호환 alias로 유지한다.
> ADR-036 이후 POI의 `feature_id`는 nullable이다. 생성 소스는 PinVi-native 큐레이션과
> kor-travel-map canonical collection import다. canonical import는 service OpenAPI만 호출하며
> Python import나 Map DB 직접 접근을 쓰지 않는다. `source_curated_feature_*`는 sealed legacy
> backfill을 마칠 때까지만 유지하는 migration provenance다.

## 1. 사용자 API

### 1.1 `GET /notice-plans`

published 추천 plan 목록.

```http
GET /notice-plans?category=recommended&page=1&limit=20
Cookie: pinvi_access=...
```

```jsonc
{
  "data": {
    "items": [
      {
        "notice_plan_id": "uuid",
        "slug": "busan-2-night-3-day",
        "title": "부산 2박 3일",
        "category": "recommended",
        "summary": "...",
        "source_name": "한국관광공사 추천",
        "destination": "부산",
        "starts_on": "2026-06-01",
        "ends_on": "2026-06-03",
        "cover_attachment": {
          /* image attachment */
        },
        "poi_count": 8,
        "updated_at": "...",
      },
    ],
  },
  "meta": { "page": 1, "limit": 20, "total": 42 },
}
```

`is_published = true AND deleted_at IS NULL`만. category 필터 옵션.

### 1.2 `GET /notice-plans/{plan_id}`

상세 — POI 목록 + 첨부 포함.

```jsonc
{
  "data": {
    "notice_plan_id": "uuid",
    "slug": "...",
    "title": "...",
    "category": "...",
    "summary": "...",
    "source_name": "...",
    "destination": "...",
    "starts_on": "...",
    "ends_on": "...",
    "is_published": true,
    "version": 3,
    "attachments": [
      {
        "attachment_id": "uuid",
        "storage_key": "...",
        "content_type": "image/jpeg",
        "role": "image",
        "sort_order": 0,
      },
    ],
    "pois": [
      {
        "id": "uuid",
        "day_index": 1,
        "sort_order": "a1",
        "feature_id": "f_2611000000_p_...", // null 가능
        "feature_snapshot": {
          "name": "광안리 해수욕장",
          "coord": [129.118, 35.155],
          "category": "해수욕장",
          "marker_color": "P-07",
        },
        "memo": "일출 명소",
        "budget": null,
        "user_url": null,
        "attachments": [
          /* ... */
        ],
      },
    ],
  },
}
```

`feature_snapshot`은 적재 시점 캐시. 최신 feature 정보는 클라이언트가 `feature_id`로
`GET /features/{id}` 호출하면 됨 (옵션).

### 1.3 `POST /notice-plans/{plan_id}/copy`

```http
POST /notice-plans/{plan_id}/copy
Content-Type: application/json
Cookie: pinvi_access=...

{
  "target_trip_id": null,            // null이면 새 trip 생성
  "trip_title": "부산 여행 (내가 추가)",  // null이면 notice title 사용
  "trip_start_date": "2026-07-15",   // null이면 notice 기간 사용 또는 미정
  "trip_end_date": "2026-07-17",
  "poi_ids": ["uuid", "uuid", ...]   // 가져올 POI subset (전체면 비움 또는 모든 ID)
}
```

응답 201:

```jsonc
{
  "data": {
    "trip_id": "uuid",
    "created_trip": true,                 // 새로 만들었나
    "copied_poi_ids": ["uuid", ...],      // 새로 생성된 trip_pois IDs
    "skipped_poi_ids": [],                // 라이브러리 feature 없어서 skip한 IDs (옵션)
    "copied_attachment_count": 5
  }
}
```

서버 처리:

1. curated trip plan + 선택 POI 로드 + 권한 검증 (published or admin)
2. target_trip_id null → 새 trip 생성
3. target_trip_id 채워짐 → owner / editor 권한 검증
4. 필요한 `trip_days` 생성 (`day_index`)
5. `curated_plan_pois` → `trip_day_pois`로 INSERT (`memo`, `budget_amount`, `currency`,
   `user_url`, custom marker 포함. `sort_order`는 새 trip이면 그대로, 기존 trip이면
   마지막 + LexoRank append)
6. `curated_plan_attachments` 복사 (`source_attachment_id` 설정, `storage_key` 동일)
7. RustFS object는 **복사 안 함** (같은 object 참조)

에러:

- `403 PERMISSION_DENIED` — target_trip_id가 사용자 trip이 아님
- `404 RESOURCE_NOT_FOUND` — notice plan published=false
- `422 VALIDATION_ERROR` — poi_ids에 존재하지 않는 ID
- `409 VERSION_CONFLICT` — target_trip 동시 편집 충돌

### 1.4 `GET /notice-plans/{plan_id}/highlights` — 주변 축제·큐레이션 (2026-11-16)

추천 여행 카드에서 펼치는 보조 정보. PinVi DB에 복사하지 않고 kor-travel-map 공개 표면을
요청마다 읽는다(`services/notice_plan_highlights.py`).

- **축제·행사** — Map `GET /v1/public/festivals/monthly`. 기간 창은 plan 기간이 아직 끝나지
  않았으면 plan 기간(`window_basis=plan`), 아니면 오늘(Asia/Seoul)부터 30일(`upcoming`).
  이미 지난 날은 빼고 최대 2개월을 조회한다. 지역은 POI snapshot 주소의 시도 코드
  (`sido_code` → `sigungu_code`/`bjd_code` 앞 2자리) 1~2개면 그 시도(`region_scope=sido`),
  없거나 3개 이상이면 전국(`nationwide`). `ended`와 기간 밖 행사는 버리고 최대 10건.
  축제 자리(4) 공유 때문에 조회는 순차다.
  전남광주통합특별시(12·29·46), 강원(42·51), 전북(45·52), 대구(군위군 47720)는 옛 코드와 새 코드로 저장된 축제가 섞여 있다.
  Map은 시도 코드를 하나만 받으므로 plan에 이 시도가 있고 좌표가 있으면 `sido_code` 없이 bbox로 달마다 한 번 묻고 PinVi가
  시도를 고른다. 호출은 늘지 않는다. 옛 전남과 광주는 한 시도로 센다. 좌표가 없는 plan은 저장된 코드로만 묻는다.
  POI 좌표가 있으면 그 bbox ±0.3°(약 30km)를 Map `min_lon`/`min_lat`/`max_lon`/`max_lat`로 함께
  보내고(시도와 AND) `next_cursor`를 (월, 시도)마다 최대 3페이지(150건) 따라간다 — 바쁜 달에도 근처
  축제가 첫 50건 밖으로 밀리지 않는다(2026-11-17, Map bbox 추가). bbox를 모르는 옛 Map은 query를
  조용히 버리므로 응답 좌표로 한 번 더 걸러, 배포 순서와 무관하게 결과는 같은 범위다(좌표 없는 축제는 제외).
- **주변 큐레이션** — Map `GET /v1/curations`(bbox). POI 좌표 bbox ±0.05°, page 60건에서
  plan에 이미 있는 Feature와 `included`가 아닌 membership을 빼고 최대 8건. 좌표 있는 POI가
  없으면 조회하지 않는다(빈 목록).
- 두 구역 모두 POI 좌표가 있으면 가장 가까운 plan 장소까지 거리(`distance_m`) 순.
- Map 미구성·장애·예산(8초) 초과는 **그 구역만** `unavailable`에 넣고 200으로 돌려준다.

응답 200:

```jsonc
{
  "data": {
    "notice_plan_id": "uuid",
    "window_start": "2026-12-01", "window_end": "2026-12-03",
    "window_basis": "plan",            // plan | upcoming
    "region_scope": "sido",            // sido | nationwide
    "events": [{ "feature_id": "…", "name": "…", "start_date": "2026-12-01", "end_date": "2026-12-03",
                 "status": "scheduled", "venue_name": "…", "address": "…", "summary": "…(≤160자)",
                 "homepage_url": "…", "lon": 128.9, "lat": 37.8, "marker_color": "P-11",
                 "marker_icon": "star", "distance_m": 1234.5 }],
    "curated": [{ "feature_id": "…", "name": "…", "kind": "place", "category": "01020100",
                  "lon": 128.88, "lat": 37.78, "address": "…", "distance_m": 420.0,
                  "themes": [{ "theme_name": "…", "collection_title": "…", "edition_key": "2025-2026",
                               "summary": null, "source_url": null }] }],
    "unavailable": []                  // "curated" | "events"
  }
}
```

에러: `404 RESOURCE_NOT_FOUND` — plan 없음/비공개. 인증은 목록과 같다(공개 published plan).

웹: `/notice-plans` 카드의 '주변 축제·큐레이션' 토글(펼칠 때만 조회, 구역별 3건 + '더 보기').
좌표 있는 항목은 '추가' → 여행·일자 선택 → `POST /trips/{id}/pois`(일자 끝 append, `source=feature`).

## 2. Admin API

### 2.1 `GET /admin/notice-plans`

```http
GET /admin/notice-plans?q=is_published:true+category:seasonal&page=1
```

- 모든 plan (published, draft, archived)
- 검색 문법 SPEC V8 M-9

### 2.2 `POST /admin/notice-plans`

```http
POST /admin/notice-plans
Content-Type: application/json

{
  "slug": "busan-summer-2026",
  "title": "...",
  "category": "seasonal",
  "summary": "...",
  "source_name": "한국관광공사",
  "destination": "부산",
  "starts_on": "2026-07-01",
  "ends_on": "2026-08-31",
  "is_published": false
}
```

생성 후 POI는 별도 endpoint로 추가.

### 2.3 `PATCH /admin/notice-plans/{plan_id}`

```http
PATCH /admin/notice-plans/{plan_id}
If-Match: 3
Content-Type: application/json

{ "is_published": true, "summary": "..." }
```

`updated_by_admin_id` 자동 기록 + `admin_audit_log` chain.

### 2.4 `DELETE /admin/notice-plans/{plan_id}`

`deleted_at = now()`. 단 슬러그는 partial unique index 덕에 같은 slug 재사용
가능.

### 2.5 POI 추가 / 편집 / 순서 변경

```http
POST /admin/notice-plans/{plan_id}/pois
PATCH /admin/notice-plans/{plan_id}/pois/{poi_id}
DELETE /admin/notice-plans/{plan_id}/pois/{poi_id}
POST /admin/notice-plans/{plan_id}/pois/reorder
```

body 셰입은 [`pois.md`](./pois.md)와 거의 동일하다. 내부 DB에는 `curated_plan_id`를
자동 채우고, 외부 응답에서는 호환 alias `notice_plan_id`를 유지한다.
trip 권한 검사 대신 admin 권한 검사.

정책:

- `feature_id`가 없으면 feature 없는 자유 curated POI를 생성한다.
- `feature_id`가 있으면 같은 plan의 기존 feature-backed POI를 먼저 찾는다.
- 기존 POI가 없으면 새 `curated_plan_pois` row를 생성해 plan에 연결한다.
- kor_travel_map feature schema와 FK는 만들지 않는다. feature 최신 정보는 필요 시
  `/features/{feature_id}`로 조회한다.

### 2.5.1 kor-travel-map canonical collection import

PinVi는 Map admin `curated_features` snapshot을 더 이상 읽거나 새로 import하지 않는다.
새 큐레이션은 service scope의 canonical collection/item snapshot만 소비한다. collection UUID는
plan 하나에, item UUID는 POI 하나에 대응하고, source-derived POI만 authoritative set으로
갱신·삭제한다. 수동 POI는 유지한다.

- 일반 import: `POST /admin/notice-plans/imports/kor-travel-map-curation-collections`
- legacy plan 변환: sealed mapping receipt를 전제로
  `POST /admin/notice-plans/curation-cutover/backfills`
- 변환 전 검사: `GET /admin/notice-plans/curation-cutover/legacy-preflight`

일반 import는 kor-travel-forest의 같은 명단도 읽어, Map에 없는 숲·산 항목을 더한다. 더한 수는 응답의
`source_forest_item_count`다. 명단을 읽지 못하면 503(`CURATION_FOREST_LIST_UNAVAILABLE`)이고 아무것도 바꾸지 않는다
([연동 문서](../integrations/kor-travel-forest.md)).

모든 command는 UUID `Idempotency-Key`와 canonical ETag/item-set receipt를 사용한다. `304`는
local mutation 및 audit이 없는 terminal no-op이고, `409`·`413`은 operator가 새 사전 점검 또는
새 command로 수렴해야 한다. 정확한 HTTP·transaction·cutover 순서는
[`t-vn-40-curation-consumer.md`](../execplan/t-vn-40-curation-consumer.md)가 정본이다.

### 2.6 첨부

```http
GET /admin/notice-plans/{plan_id}/attachments
POST /admin/notice-plans/{plan_id}/attachments
DELETE /admin/notice-plans/{plan_id}/attachments/{attachment_id}

GET /admin/notice-plans/{plan_id}/pois/{poi_id}/attachments
POST /admin/notice-plans/{plan_id}/pois/{poi_id}/attachments
DELETE /admin/notice-plans/{plan_id}/pois/{poi_id}/attachments/{attachment_id}
```

자세히는 [`storage.md`](./storage.md).

첨부 응답은 storage 정본 `curated_plan_id` / `curated_poi_id`와 `/notice-plans` 호환
alias `notice_plan_id` / `notice_poi_id`를 함께 제공한다. 두 필드는 같은 값을 가리키며
불일치 payload는 schema에서 거부한다.

## 3. 권한 매트릭스

| 액션                                 | 인증 사용자 | admin | operator | cpo |
| ------------------------------------ | ----------- | ----- | -------- | --- |
| `GET /notice-plans` (published)      | ✓           | ✓     | ✓        | ✓   |
| `GET /notice-plans/{id}` (published) | ✓           | ✓     | ✓        | ✓   |
| `POST /notice-plans/{id}/copy`       | ✓           | ✓     | ✓        | ✓   |
| `GET /notice-plans/{id}/highlights`  | ✓           | ✓     | ✓        | ✓   |
| `GET /admin/notice-plans` (all)      | ✗           | ✓     | ✓        | ✓   |
| `POST /admin/notice-plans`           | ✗           | ✓     | ✓        | ✗   |
| `PATCH /admin/notice-plans/{id}`     | ✗           | ✓     | ✓        | ✗   |
| `DELETE /admin/notice-plans/{id}`    | ✗           | ✓     | ✗        | ✗   |
| `POST /admin/notice-plans/{id}/pois` | ✗           | ✓     | ✓        | ✗   |
| `*/attachments` (admin)              | ✗           | ✓     | ✓        | ✗   |

## 4. AI agent 구현 체크리스트

- [ ] `apps/api/app/schemas/notice.py` Pydantic + `packages/schemas/src/notice-plan.ts` Zod
- [ ] `apps/api/app/services/notice_plan.py` (v1 로직 재작성, schema 정합성 보장)
- [ ] `apps/api/app/api/v1/notice_plans.py` (사용자 endpoint)
- [ ] `apps/api/app/api/v1/admin/notice_plans.py` (Admin endpoint)
- [ ] 통합 테스트 `apps/api/tests/integration/test_notice_plans_api.py`
- [ ] copy 흐름 — RustFS object 비복사 + `source_attachment_id` 추적 검증
- [ ] LexoRank append 로직 (notice → 기존 trip 합치기)
- [ ] `feature_id` 라이브러리에 없을 때 fallback 동작 (`feature_link_broken_at`)
- [ ] `docs/architecture/notice-plans.md` cross-ref 업데이트
