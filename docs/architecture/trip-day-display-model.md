# Trip-day 표시 모델 — 파생 effective_date + 일자 팔레트 색 + 서버 계산 display_marker_color + 일자 rise/set

> 이 문서는 종전 **ADR-055**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-055 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 결정을 바꾸려면 이 문서를 고친다.

- **상태**: accepted
- **날짜**: 2026-07-15
- **결정자**: 사용자 + Claude

### 컨텍스트

Trip detail 재작성(TDR)의 6·8번 feature는 (a) trip 지도가 POI를 **일자별 16색 마커**로 칠하고
(b) 일자 행이 공휴일 + 일출/일몰을 보이게 한다. 동시에 여행 기간이 줄면 범위를 벗어난 일자를
경고하고(F1), POI가 있는 일자 삭제를 확인해야 한다(F2). 이 화면들의 근본 데이터는 **일자
표시 모델**이다. 현재 구현에는 이 모델을 깨뜨리는 결함이 있다.

- `services/poi.py#ensure_trip_day`(≈58–60행)는 auto-생성 일자에 대해 `trip_days.date =
trip.start_date + (day_index-1)`을 **materialize**한다. 반면 `services/trip.py#update_trip`은
  start_date 편집 시 기존 일자의 `date`를 건드리지 않는다. 결과적으로 `trip_days.date`는
  **frozen 값 + NULL이 섞인 상태**가 되어, `date ?? derived` 류의 어떤 로직도 틀린다(start_date를
  바꿔도 예전에 만들어진 일자는 옛 날짜를 그대로 보인다).
- 마커 색은 지금 feature/snapshot에서 온 값만 있고 **일자 축(day_index)** 개념이 없다. per-POI
  custom override(F7, `trip_day_pois.custom_marker_color/custom_marker_icon` + `resolveMarkerStyle`
  custom tier)는 이미 있으나 "이 일자 전체를 한 색으로"가 없다.
- 일출/일몰은 `app.trip_poi_rise_sets`(PER-POI, ETL-fill, snapshot-only)만 있다. **일자 단위**
  값이 없고, per-POI 최초값을 그냥 골라 쓰면 sort_order(LexoRank)가 사용자 드래그로 바뀔 때
  기준점이 흔들린다.
- 공휴일은 unmerged branch `agent/codex-admin-holiday-ui`에서 `TripViewDay.holidays[]`(KASI
  `app.kasi_special_days` join, `services/trip_view_builder.py`)로 이미 계산된다.

`day_index`는 (trip_id, day_index) composite PK이며 reorder 연산이 없어 **영구적으로
sparse/gappy**하다. 모든 civil date는 Asia/Seoul plain DATE이고 `now()` 파생을 쓰지 않는다.

### 결정

#### 1. effective_date는 항상 파생한다 (materialize 폐지)

- `ensure_trip_day`는 더 이상 `date`를 채우지 않는다 — 신규 일자는 `date=None`으로 생성한다.
- `trip_days.date`는 **명시적 per-day override 전용** 컬럼으로 의미를 바꾼다.
- 서버가 언제나 `effective_date = date ?? (start_date + (day_index - 1))`를 계산한다. start_date가
  NULL이면 effective_date도 NULL이다.
- start_date 편집은 override가 없는 모든 일자를 자동 reflow한다(별도 UPDATE 불필요 — 파생이므로).
- `trip_days`에 `CHECK (day_index >= 1)`를 추가한다. day_index는 sparse/gappy를 유지한다.
- **backfill 없음**: 기존 frozen `date` 값은 그대로 두면 override로 해석되어 동작이 바뀐다.
  마이그레이션은 `start_date + (day_index-1)`과 동일한 frozen `date`를 NULL로 정규화한다(사용자가
  실제로 조정한 값만 override로 남긴다).

#### 2. out_of_range는 서버 필드다 (클라 재계산 금지)

- `TripViewDay`에 `out_of_range: bool` — start_date가 있고 `effective_date > end_date`일 때 true.
- `apps/web/lib/tripDateLabels.ts`는 effective_date/out_of_range를 **더 이상 파생하지 않고** 서버
  값을 consume만 한다. 공유 뷰·shared endpoint view-builder도 같은 필드를 emit한다.

#### 3. marker_color: nullable + 일자 팔레트 기본값 (공용 resolver에서 계산)

- `trip_days.marker_color` = **NULLABLE `String(16)`**. NULL은 팔레트 기본값
  `P-{((day_index-1) % 16) + 1:02d}`을 뜻한다(P-01~P-16 순환).
- 이 팔레트 파생은 **공용 `@pinvi/domain` resolver**(`packages/domain/src/marker.ts`)에서 계산하고,
  `services/trip_view_builder.py`가 이를 **mirror**한다(서버·웹·모바일 단일 정의).
- backfill·3-insert-site materialize 없음. `PATCH /days/{i}`는 **`exclude_unset`**로 처리해
  요청에서 생략된 `marker_color`가 저장된 override를 clobber하지 못하게 한다(명시적 `null`만
  "기본값으로 되돌리기").

#### 4. 우선순위 체인 (PIN)

일자 색을 도입하며 마커 색 우선순위를 다음으로 **고정**한다:

```
custom(POI) > dayColor > resolved > upstream > snapshot > category > kind > fallback
```

- `dayColor`는 **항상 존재하는 server-resolved tier보다 위**에 놓는다. 그렇지 않으면 resolved가
  늘 채워져 있으므로 trip 지도에서 per-day 색이 절대 이기지 못한다.
- 이는 trip 지도에서 per-feature 색을 **의도적으로 일자 색으로 덮는다**. 단, per-POI custom(F7)은
  여전히 최상위로 이긴다.
- resolver 순수성 유지: `dayColor`는 `MarkerStyleInput`에 **선택적으로 주입되는 입력**으로 추가하고
  (custom과 resolved 사이 tier), 기존 `resolveMarkerStyle`의 나머지 순서·순수성은 그대로 둔다.

#### 5. display_marker_color: 서버가 POI마다 1개 계산 (지도 = 리스트 badge)

- `TripView`의 각 POI에 서버가 `display_marker_color`를 계산한다(`custom > dayColor > resolved >
upstream` 축약 — §4 체인의 색 부분).
- 웹은 이 값을 **지도 핀과 `TripPoiList` 번호 badge 양쪽에 동일하게** 렌더한다. 클라이언트 측
  우선순위 계산 없음 → 지도/리스트 색 parity 보장, mobile-safe.

#### 6. 일자 일출/일몰: 전용 `app.trip_day_rise_sets`

- 신규 table `app.trip_day_rise_sets`, key `(trip_id, day_index)`, 자체 ETL asset,
  status `pending|success|error`.
- **결정적 기준 좌표**: (1) 그 일자 POI centroid → (2) 없으면 `created_at` 최선(first-ADDED) POI →
  (3) 그래도 없으면 `primary_region_code` centroid fallback. **"earliest-by-sort_order"는 거부**한다
  (LexoRank는 사용자 드래그로 바뀌어 기준점이 불안정).
- `TripViewDay`에 `rise_set` + `rise_set_reference`("XX 장소 기준")를 노출한다.

#### 7. 비동기 pending/stale

- effective_date가 바뀌면 rise/set을 **파생-date 일자에만 scope된 단일 batched UPDATE**로 re-seed한다.
- 마지막 성공값은 **null로 지우지 않고** `stale`/`needs_refetch` 플래그를 세워 유지한다(UI는
  "계산 중" 표시).
- ETL 완료 신호(WS 이벤트 또는 bounded client poll)를 emit해 값이 도착하면 헤더가 갱신된다.

#### 8. DELETE-day 관용구

- **1차**: 클라이언트가 이미 로드된 `poi_count`로 confirm(round-trip 0). POI가 있으면 확인 다이얼로그.
- **서버 self-defense**: `?cascade=true` 없이 DELETE하면 POI가 있을 때만 `409 DAY_HAS_POIS`(body에
  **고유 `code`** + `poi_count`)를 반환한다. version-conflict 409는 자기 code를 유지한다. 항상-204가
  아니다.

#### 9. 공유 뷰 per-feature 가시성 매트릭스 (PIN)

`SharedTripView.tsx`(공개 read-only)와 shared endpoint view-builder는 아래를 따른다:

| feature                            | trip detail(소유자) | SharedTripView(공개) |
| ---------------------------------- | ------------------- | -------------------- |
| 일자 색 마커(display_marker_color) | O                   | O                    |
| 공휴일 badge(holidays[])           | O                   | O                    |
| 일출/일몰(rise_set)                | O                   | O                    |
| out_of_range 경고/연장 배너        | O                   | **X**                |
| F4 자동 feature-request            | O                   | **X**                |
| F3 검색/autocomplete               | O                   | **X**                |

shared endpoint view-builder는 소유자 뷰와 **동일한 일자 필드**(effective_date, display_marker_color,
holidays, rise_set/reference)를 emit한다.

### 근거

- **파생 > materialize**: day_index가 sparse/reorder-free이므로 effective_date는 순수 함수다.
  materialize는 start_date 편집과 영원히 어긋나므로(현 결함) 저장할 이유가 없다. override 컬럼만
  남기면 "사용자가 특정 일자만 다른 날짜로"라는 실제 요구도 그대로 표현된다.
- **dayColor를 resolved 위에**: server-resolved는 늘 채워져 있으므로 그 아래에 두면 per-day 색이
  구조적으로 死문(dead)이 된다. 반대로 per-POI custom은 사용자가 개별 지정한 최상위 의도라 dayColor
  위에 둔다.
- **서버 단일 display_marker_color**: 지도와 리스트가 각자 우선순위를 계산하면 drift가 난다. 서버가
  1개로 확정해 내려주면 parity가 자명하고 모바일도 `paletteHex(display_marker_color)` 직접 소비로
  안전하다.
- **결정적 기준 좌표**: 일출/일몰은 좌표 1개에 대한 계산이므로 기준점이 안정해야 캐시·재계산이
  결정적이다. LexoRank sort_order 기반은 드래그마다 기준이 바뀌어 부적합하다.
- **stale-keep**: 값을 null로 지우면 헤더가 깜빡이며 비어 UX가 나쁘다. 마지막 성공값 + "계산 중"이
  더 낫다.
- **exclude_unset**: PATCH가 부분 갱신인데 생략 필드를 기본값으로 덮으면 저장된 override를 조용히
  잃는다. `null`(초기화)과 생략(무변경)을 구분해야 한다.

### 결과

- `trip_days`: `date` 의미 변경(override-only) + `CHECK (day_index >= 1)` + nullable `marker_color
String(16)`. `ensure_trip_day`는 `date=None`으로 생성.
- 신규 table `app.trip_day_rise_sets(trip_id, day_index, status, stale, rise_set 값, reference…)`
  - 전용 ETL asset + batched re-seed + 완료 signal(T-305).
- `resolveMarkerStyle`에 `dayColor` optional tier 추가(순수 유지). `trip_view_builder.py`가 팔레트
  파생·display_marker_color·effective_date·out_of_range를 mirror/계산.
- `TripViewDay` 확장: `effective_date`, `out_of_range`, `marker_color`(effective), `holidays[]`,
  `rise_set`, `rise_set_reference`. per-POI `display_marker_color`.
- `tripDateLabels.ts`는 파생 로직 제거 → 서버 필드 consume. DELETE `/days/{i}`에 409 `DAY_HAS_POIS`
  가드 추가.
- pydantic/zod(`packages/schemas`)/api-client 계약 동기 갱신(T-301과 함께). 공유 endpoint
  view-builder도 동일 필드 emit.
- **copy_trip 주의(범위 외, 문서화)**: 기존 target 일자로 merge-into할 때는 **target 일자 색을
  유지**하고 source 색은 버린다. 버그가 아니라 정의된 동작이다.

### 후속

- **모바일 범위 외**(T-284 scope gate): resolver는 순수 유지하되 모바일 지도는 이번 스프린트에
  `dayColor`를 threading하지 않는다(모바일이 조용히 recolor되지 않게). 이후 별도 task로 모바일 지도에
  dayColor 주입 + 공유 화면 enrichment를 mirror한다.
- 다중-일자 cluster 색 규칙(neutral/mixed)은 별도로 정하거나 명시적으로 defer한다.
- `prefers-reduced-motion`(flyTo/fitBounds/day-color churn)은 알려진 gap으로 남긴다.
