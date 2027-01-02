# 탐색 지도 분류 칩 — OR 조합 (T-MAP-CATEGORY-CHIPS, C안)

- 상태: PinVi PR-2b(기능) 구현. 2026-12-01. 역·공항 칩 추가(칩 하나 = 코드 여럿) 2026-12-02.
  빈 선택·역과 공항의 최소 확대·휴게소 묶음 아이콘 2026-12-22. 여객선 칩 2026-12-23.
- 결정: 소유자(2026-12-01) — 칩 조합은 **OR**다. 고른 칩 중 하나라도 맞으면 보인다. 칩을 더 고르면 결과는 늘거나 같을 뿐
  줄지 않는다. 적대 리뷰 2인(Map 계약·SQL / PinVi·UX·단순성)이 두 차례 검토했다.
- Map 쪽 결정·계약: Map [ADR-134](https://github.com/digitie/kor-travel-map/blob/main/docs/adr/134-feature-match-selectors.md)와
  Map 설계 문서 [`docs/architecture/feature-match-selectors.md`](https://github.com/digitie/kor-travel-map/blob/main/docs/architecture/feature-match-selectors.md)
  (선택자 문법·검증·echo·SQL 정본). **PinVi ADR은 만들지 않는다** — 한 화면·한 엔드포인트의 설계라 이 문서와 Map ADR 링크로
  충분하다(소유자 지시 2026-12-01: ADR에는 중요한 설계 결정만).
- 필수 요구: 묶음(cluster) 개수와 개별 항목 목록은 **같은 서버 술어 하나**에서 나와야 한다.

## 1. 흐름

| 단계 | 위치 | 동작 |
|---|---|---|
| 칩 정의 | `apps/web/lib/exploreKindFilters.ts` | kind 칩 3개(`EXPLORE_KIND_FILTERS`) + 장소 세부 분류 칩 9개(`EXPLORE_CATEGORY_GROUPS`) |
| 칩 UI | `apps/web/components/map/MapFilterChips.tsx` | [전체][장소] ⎸ [관광지][음식점][카페][숙박][역][공항][여객선][휴게소][화장실] ⎸ [축제·행사][공지] ⎸ [주유소][교통 돌발] — 15개(2026-12-02 '휴게소' 더함·'휴게소 유가' 뺌, §9) |
| 칩 상태·상태 줄 | `apps/web/lib/useExploreFilterChips.ts` | 상태 {K, G}·실효 쿼리 ref·죽은 탭/장소 토글 알림 — 탐색·여행 지도 공용 훅 |
| 조회 | `apps/web/components/map/FeatureMapView.tsx` | `featureApi.inBounds({bbox, zoom, kinds, categoryGroups})` |
| 여행 지도 | `apps/web/components/trips/TripMapView.tsx` | 같은 칩 줄·훅(2026-12-01). 지도 feature 레이어(`showFeatures`) 조회만 거르고(`limit: 300` + 같은 파라미터) 여행 장소 핀은 거르지 않는다. 교통 칩은 같은 `useTransportLayers` 토글, 켠 레이어 상태는 `MapLayerStatusCard`(옛 체크박스 패널 `MapLayerControls` 삭제) |
| api-client | `packages/api-client/src/endpoints/feature.ts` | `kinds`·`category_groups` 반복 파라미터 |
| PinVi API | `apps/api/app/api/v1/features.py` `GET /features/in-bounds` | 검증 → 선택자 번역(`services/feature_selection.py`) → Map 호출 |
| Map 호출 | `apps/api/app/clients/kor_travel_map.py` `features_in_bounds(match=, exclude=)` | 응답 `meta.feature_match` echo 대조(fail closed) |

## 2. OR 의미와 칩 상호작용

### 2.1 정의

화면 상태는 셋이다: '전체' 여부 A, kind 칩 집합 K ⊆ {place, event, notice}, 분류 칩 집합 G ⊆ {관광지, 음식점, 카페, 숙박, 역,
공항, 여객선, 휴게소}. A이면 K = G = ∅이다. **A가 아니고 K = G = ∅이면 아무것도 고르지 않은 상태**다 — 장소를 비우고 조회하지 않는다
(소유자 결정 2026-12-22).
분류 칩 g는 분류 코드 집합 codes(g)를 가진다 — 대개 하나이고 '역'만 둘(기차역 `06030300`, 지하철역 `06030200`)이다.

```
실효 분류 G* = ∅   (place ∈ K — 장소가 모든 분류를 포함한다. G는 상태에 그대로 남는다)
            = G   (place ∉ K)
show(f) ⇔ bbox ∧ public ∧ ¬(f.category ⊑ 06020000)
          ∧ ¬(f가 지금 확대에서 숨는 분류)                 (§2.4)
          ∧ [ A ? f.kind ∈ DEFAULT
                              : f.kind ∈ K ∨ ∃g∈G* ∃c∈codes(g) (f.kind = place ∧ f.category ⊑ c) ]
DEFAULT = {place, event, notice}   (2026-12-02 price를 뺐다 — §9)
x ⊑ c ⇔ x가 c의 하위 분류 접두(Map `category_subtree_prefix`)로 시작
```

- **분류 칩은 place에만 건다.** '관광지'(`place:01000000`)를 골라도 축제(`01090000`, kind=event)는 따라오지 않는다.
  축제·행사는 kind 칩이 맡는다.
- **주유소 계층은 kind와 상관없이 빠진다** — PinVi가 실효 kind마다 `exclude=<kind>:06020000`을 보낸다(§3.1).
- **교통 칩은 OR 바깥의 독립 레이어**다(`/transport/markers-in-bounds`, ADR-076). feature 칩의
  영향을 받지 않는다. '전체'를 누르면 교통 칩도 끄고, '전체'에서 교통 칩이나 졸음쉼터를 켜면 장소를 비워 그 레이어만 보인다.
- **'전체'**는 기본 3 kind에서 주유소를 뺀 것이다. weather·route·area·price는 보이지 않는다(price는 §9).

### 2.2 장소 칩과 분류 칩

배타가 아니다. 장소가 켜져 있어도 G를 지우거나 따로 옮겨 두지 않는다.

| 동작 | 상태 변화 |
|---|---|
| 분류 칩 탭, place ∉ K | G에서 그 칩을 토글한다 |
| 분류 칩 탭, place ∈ K | **변화 없음**(죽은 탭). 보이는 안내를 낸다 |
| 장소 칩 탭 | K에서 place만 토글한다. G는 그대로다 |
| 다른 kind 칩 탭 | K에서 그 kind만 토글한다. G는 그대로다 |
| '전체' 칩 탭 | A, K = ∅, **G = ∅**, 교통·졸음쉼터 끔 |
| 눌린 '전체' 칩 탭 | 아무것도 고르지 않음 |
| '전체'에서 다른 칩 탭 | '전체'를 풀고 그 칩만 고른다 |
| 마지막 칩을 끔 | 아무것도 고르지 않음('전체'로 돌아가지 않는다) |

- 처음 상태는 '전체'다. '전체' 칩은 A일 때만 눌린 상태다.
- **아무것도 고르지 않은 상태**: 장소 마커·묶음·지도에서 고른 장소의 popup을 지우고, 지도를 움직여도 in-bounds를 부르지 않는다.
  검색으로 고른 장소, 여행 장소, 날씨, 켜 둔 교통 레이어는 그대로다. 안내 문구는 띄우지 않는다.
- **추천 복원**: 저장된 추천은 아직 아무 칩도 건드리지 않았을 때만 적용한다. 늦게 온 복원은 비운 상태나 교통만 켠 상태를 덮지 않는다.
  적용한 추천을 모두 풀면 아무것도 고르지 않은 상태가 되고, 적용한 적이 없으면 보던 선택을 그대로 둔다.
- 모바일 앱의 칩도 같은 규칙이다. 탐색 지도는 '전체'로, 여행 지도는 아무것도 고르지 않은 상태로 시작한다(여행 장소가 먼저다).
- **"장소에 포함" 표시**(place ∈ K일 때 화장실을 뺀 분류 칩): 모두 `aria-disabled="true"`, `aria-describedby` 설명("장소에 포함 —
  장소를 끄면 고른 분류만 볼 수 있습니다"), 포함 표시(체크). G에 든 칩은 `aria-pressed="true"`와 눌린 모양(ink 채움, 흰 원 위
  아이콘)을 **유지**한다 — 화면 밖 눌린 칩 단서(`useScrollCue`의 `[aria-pressed="true"]`)가 계속 동작하고, 장소를 끄면 무엇이
  돌아오는지 보인다. G에 없는 칩은 `aria-pressed="false"`에 포함 채움(`surface-strong`)이다. `disabled`가 아니라
  `aria-disabled`라 포커스·클릭이 남고, 누르면 안내가 뜬다.
- **죽은 탭 안내**: 칩 줄 아래 상태 줄(`role="status"`, `data-testid="map-chip-status"`)에 보이는 문구를 낸다. 영역은 늘 두고
  문구 노드만 `seq`로 다시 붙여 같은 칩을 다시 눌러도 다시 낭독된다. 4.5초 뒤, 지도를 움직이면, 칩을 바꾸면 내린다.
- **같은 자리를 쓰는 짧은 안내**: 확대 안내(§2.4)와, 탐색 지도의 "좌표 복사됨", "장소 제안이 접수됐습니다", "현재 위치가 국내 서비스
  범위 밖". 오류, 다시 시도, 불러오는 중, 건수 표시는 상태가 이어지므로 따로 남긴다.
- **장소 토글 알림**: 고른 분류가 있을 때 장소를 켜고 끄면 같은 영역에 낭독기 전용(`sr-only`) 문구를 낸다 — "장소를 켰습니다 —
  음식점·카페·숙박도 장소에 포함됩니다" / "장소를 껐습니다 — 고른 분류(…)만 봅니다".
- **변화 감지는 상태로, 요청은 쿼리로 한다.** 상태가 바뀌면 칩을 다시 그리고, 실효 쿼리(`exploreFilterQuery`)가 직전 쿼리와
  다를 때만 조회한다. 예: kind 4개가 모두 눌린 상태에서 '전체'를 누르면 칩 모양은 바뀌고 새 요청은 0건이다.
- **1차의 "kind 4개를 모두 고르면 '전체'로 접는다" 규칙은 없앴다**(그 규칙은 소유자 결정이 아니라 2026-11-30 리뷰 항목이었다).
  kind 4개가 모두 켜지면 칩은 눌린 채 남고, 쿼리만 기본값과 같게 정규화한다.
- 분류 칩은 장소 칩 바로 뒤에 **중첩 `role="group"`**("장소 세부 분류")으로 묶고, 양쪽 구분선과 안쪽 여백으로 부모·자식
  관계를 보인다.

**고정 시퀀스**(vitest `FeatureMapView.categoryChips.test.tsx`와 canvas e2e `map-explore.e2e.ts` 모두):

| 번호 | 시작 | 동작 | 화면 결과 | 요청 |
|---|---|---|---|---|
| ① | K={장소}, G=∅ | 음식점 탭 | 상태 불변. 보이는 안내, 다시 누르면 다시 알린다 | 0건 |
| ② | K=∅, G={음식점, 카페, 숙박} | 장소 탭 | 장소 켜짐. 분류 3개는 눌린 채 포함 표시, 관광지는 포함 채움 | `kinds=place` |
| ② 이어서 | | 장소 다시 탭 | 분류 3개가 다시 실효 | `category_groups=02010000&category_groups=02020000&category_groups=03000000` |
| ③ | K={축제·행사, 공지}, G={음식점} | 장소 탭 | kind 3개 모두 눌림, '전체'는 안 눌림, 음식점은 눌린 채 포함 표시 | 파라미터 없음(기본) |
| ③ 이어서 | | 장소 다시 탭 | 시작 상태로 복원 | `kinds=event&kinds=notice&category_groups=02010000` |
| ④ | K={장소}, G={음식점} | 전체 → 장소 → 장소 | 지도를 비운다('전체'는 눌리지 않는다). '전체'가 G를 지웠으므로 음식점은 돌아오지 않는다 | 마지막 탭은 0건 |
| ⑤ | K=kind 3개 | 전체 탭 | 칩 3개 해제, '전체' 눌림 | **0건** |
| ⑥ | 전체 | 전체 다시 탭 | 지도를 비운다 | 0건 |

### 2.3 선택 → 술어 표

| 화면 선택(실효) | PinVi API 쿼리 | Map `match` | Map `exclude`(각 `:06020000`) | 결과 |
|---|---|---|---|---|
| 아무것도 고르지 않음 | 조회하지 않음 | — | — | 빈 지도 |
| 전체 | (없음) | `place`,`event`,`notice` | 세 kind | 기본 3 kind − 주유소 |
| {장소} | `kinds=place` | `place` | place | 장소 − 주유소 |
| {음식점} | `category_groups=02010000` | `place:02010000` | place | 장소 중 `0201*` |
| {축제·행사, 음식점, 카페} | `kinds=event&category_groups=02010000&category_groups=02020000` | `event`,`place:02010000`,`place:02020000` | event·place | event ∪ `0201*` ∪ `0202*` |
| {공지, 숙박} | `kinds=notice&category_groups=03000000` | `notice`,`place:03000000` | notice·place | notice ∪ `03*` 장소 |
| {역} | `category_groups=06030300&category_groups=06030200` | `place:06030300`,`place:06030200` | place | 장소 중 `060303*` ∪ `060302*`(버스 정류장 `060301*`·택시 승강장 `060304*` 미포함) |
| {역, 공항} | 위 + `category_groups=06050000` | 위 + `place:06050000` | place | 기차역 ∪ 지하철역 ∪ `0605*` |
| {휴게소} | `category_groups=06040100` | `place:06040100` | place | 장소 중 `060401*`(고속도로 휴게소 — Map이 적재하는 `06040101` 포함) |
| API에 `kinds=price&category_groups=01000000` 직접(웹 칩 없음) | 그대로 전달 | `price`,`place:01000000` | price·place | `01*` 장소(price는 Map에 없다 — §9) |
| {장소}에 G가 남아 있음 | `kinds=place`(웹은 G를 보내지 않는다) | `place` | place | 장소 − 주유소 |
| API에 `kinds=place&category_groups=02010000` 직접 | 그대로 전달 | `place`,`place:02010000` | place | 합집합 = 장소 − 주유소 |
| API에 `category_groups=06020000` 직접 | 그대로 전달 | `place:06020000` | place | **빈 결과**(예외 규칙 없음) |
| 전체, 확대 10 | `exclude_category_groups=06030300&…=06030200&unclustered_category_groups=06050000&…=06060000` | 기본 | 기본 + `place:06030300`,`place:06030200` | 전체 − 역. 공항과 여객선터미널은 묶지 않고 따로 준다(§2.4) |
| {장소, 화장실} | `kinds=place&category_groups=05060000` | `place`,`place:05060000` | place | 장소 ∪ 화장실 − 주유소 |
| kind 3개 모두 | (없음)으로 정규화 | 기본 | 기본 | = 전체(칩은 눌린 채) |

- 장소가 실효인 선택은 화장실을 고르지 않는 한 `place:05060000`도 뺀다(표에서는 생략했다, 맨 아래 절).
- 식음 Tier1에만 해당하는 `02000000`은 음식점·카페 어느 칩에도 들지 않는다. '장소'를 고르면 보인다.
- 알려진 한계: MCST `01000000` 행 일부(펜션·식당)는 '관광지'에 나온다. 저장된 분류의 품질 문제다(Map 데이터 품질 후속 후보).
- 검색창(통합 `GET /search`)과 nearby는 칩을 따르지 않는다. 칩은 지도 레이어 필터다.

### 2.4 확대에 따라 달라지는 분류 (2026-12-22)

| 분류 | 기준 확대 | 기준보다 낮으면 | 기준 이상이면 |
|---|---|---|---|
| 역(`06030300`·`06030200`) | `STATION_MIN_ZOOM` = 13 | 조회에서 뺀다 | 묶지 않고 하나씩 그린다 |
| 공항(`06050000`) | `AIRPORT_MIN_ZOOM` = 9 | 조회에서 뺀다 | 묶지 않고 하나씩 그린다 |
| 여객선(`06060000`) | `FERRY_MIN_ZOOM` = 9 | 조회에서 뺀다 | 하나씩 받아 가까운 것끼리 숫자로 묶어 그린다 |

- 상수와 규칙의 정본은 `packages/domain/src/exploreCategories.ts`(`exploreSelectionAtZoom`)다. 확대는 조회에 보내는 정수 확대다.
- **숨는 분류**는 고른 칩이면 쿼리에서 빼고, '전체'·'장소'·추천 조회면 `exclude_category_groups`로 보낸다. 그래서 낮은 확대의
  묶음 개수에도 들지 않는다. 고른 것이 모두 숨으면 조회하지 않는다.
- **묶지 않는 분류**는 `unclustered_category_groups`로 보낸다. PinVi API는 그 분류를 묶음에서 빼고, 개별 항목으로 한 번 더 받아
  `items`에 합친다(§3.1). 웹도 역과 공항 마커는 클라이언트 묶음 층 밖에 그린다. 여객선터미널은
  섬마다 있어 붙어 보이므로 묶음 층에 넣는다(`groupsOnMap`). 누르면 확대하는 동작은 다른 묶음과 같다.
- 이름이 다른 역·공항·여객선터미널의 원이나 이름과 겹치면 이름만 숨긴다(`apps/web/lib/markerLabelOverlap.ts`). 원은 늘 남는다.
- **개별 선택** — 웹 탐색·여행 지도에서 휴게소·여객선·관광지·음식점·카페·숙박·화장실을 직접 켜면 보이는 지도 중심을 유지하며 줌 13까지 한 번 확대한다. 이미 더 확대했거나 분류를 끌 때, 전체·장소에 포함돼 조회가 바뀌지 않을 때는 움직이지 않는다. 묶음을 누르면 해당 지점에서 최소 줌 13까지 이동한다. 이후 직접 축소하면 다시 묶는다. 기준은 `@pinvi/domain`의 `INDIVIDUAL_MARKER_ZOOM`이다.
- **확대 안내**: 숨는 확대에서 역·공항 칩을 **눌러 켤 때만** "지도를 확대하면 역이 보입니다"를 §2.2의 상태 줄(`map-chip-status`)에
  잠깐 띄운다. 누른 칩만 알리고 4.5초 뒤 스스로 내려간다. 축소해서 숨을 때, 지도를 움직일 때, 칩을 끌 때, 화면을 처음 열 때는
  띄우지 않는다. 장소가 켜져 있으면 "장소에 포함" 안내만 뜬다(소유자 결정, 2026-12-22).
- **휴게소만 센 묶음**은 개수 거품 대신 휴게소 마커와 같은 그림이고 접근 이름은 "휴게소 N곳 — 눌러 확대"다. 서버 묶음 응답에는
  종류가 없으므로 휴게소 칩 하나만 고른 조회인지로 가르고, 클라이언트 묶음은 묶인 장소의 분류로 가른다. 누르면 확대하는 동작은 같다.
- 모바일 앱은 별도 비묶음 조회를 쓰지 않으므로 역·공항을 포함한 세부 분류를 켜거나 묶음을 누르면 같은 줌 기준까지 확대한다.

## 3. PinVi API `GET /features/in-bounds`

### 3.1 파라미터와 번역

- `kinds`(반복, 그대로)와 `category_groups`(반복, 8자리 분류 코드 — 그 하위 분류 전체)를 받는다.
- `exclude_category_groups`(반복)는 고른 것에서 뺄 장소 분류다. 묶음 개수에도 들지 않는다. 아래 파라미터와 합쳐 8개까지다 — Map `exclude` 상한 16에서
  주유소 제외 몫(kind 7개)과 화장실 제외 하나를 뺀 수다.
- `unclustered_category_groups`(반복)는 묶음에 넣지 않고 하나씩 받을 장소 분류다. 묶음으로 답하는 확대(12보다 낮음)에서만 효과가
  있다 — 그 분류를 묶음 조회의 `exclude`에 넣고, 같은 범위를 개별 항목으로 한 번 더 조회해 `items`에 합친다. Map 계약 변경은 없다.
- 의미: 둘 다 비면 기본 4 kind다. 아니면 `kinds ∪ (place ∩ 각 그룹)`이다.
- 번역(`app/services/feature_selection.py` `build_in_bounds_selection`):

  ```
  match     = kinds + ["place:" + g for g in category_groups]     (둘 다 비면 DEFAULT 4 kind)
  실효 kind  = match에 나온 kind의 집합
  exclude   = [k + ":06020000" for k in 실효 kind]                  (최대 7개)
            + ["place:" + g for g in exclude_category_groups]         (place가 실효일 때, 최대 8개)
            + ["place:05060000"]                                      (place가 실효이고 화장실을 고르지 않았을 때)
  ```

  - **주유소 제외는 실효 kind마다 보낸다.** 어떤 kind가 `0602`를 쓰는지에 대한 데이터 가정에 기대지 않는다. kind는 일곱
    가지뿐이라 Map 상한(16) 안이다.
  - 0602 예외 규칙은 없다. `category_groups=06020000`을 보내도 결과는 비어 있다. 주유소는 transport 레이어로만 본다.
- **in-bounds에서 없앤 것**: 응답 후거르기(`without_transport_layer_features`), 여유분 요청(`overfetch_limit`), 교통 돌발 방어
  필터(Map migration 419로 PG 교통 돌발 퇴역). Map에 `max_items = limit`을 그대로 보내고 `truncated`는 Map 값 그대로다. nearby의
  거르기는 후속 PR-4b까지 둔다(`services/transport_place_overlap.py`). 값싼 상한 방어 하나는 남긴다: Map이 `max_items`를 넘겨
  주면(계약 위반) WARNING(`features_in_bounds.trimmed_over_max_items`)을 남기고 잘라 `truncated=true`로 알린다.

### 3.2 검증과 오류

| 조건 | 응답 |
|---|---|
| `category_groups` 값이 `^[0-9]{8}$`가 아님 | 422 `VALIDATION_ERROR`, `details={"parameter":"category_groups","invalid_values":[...]}` |
| kinds + groups가 중복 제거 뒤 16개 초과 | 422 `VALIDATION_ERROR`, `details={"max_items":16,"received":n}` |
| 카탈로그에 없는 코드·깊이 0 코드(`00000000`) 등 | Map 422 `details`의 선택자 키만 실은 422 `VALIDATION_ERROR`(예: `{"unknown_categories":["02019900"]}`) |
| 옛 `category` 값이 옴 | 422 `PARAMETER_REMOVED` "category는 category_groups로 바뀌었습니다." |
| Map echo가 없거나 다름 | 503 `FEATURE_FILTER_UNVERIFIED`(§4) |

- 카탈로그 존재 여부와 깊이 0은 Map이 판정한다. 이를 위해 `KorTravelMapBadRequest`가 problem 본문의 `details`를 담고,
  `_map_kor_travel_map_errors(forward_details=True)`가 in-bounds 경로에서만 그 `details`를 PinVi 422 본문에 싣는다 — 선택자 키
  (`unknown_categories`·`invalid_selectors`·`unknown_kinds`·`max_items`·`received`·`parameter`·`max_length`)만 옮기고 나머지
  (Map 파라미터 이름·되돌린 입력 등)는 버린다.
- **옛 `category` tombstone**: 선언을 남긴 채(`deprecated`) 값이 오면 422 `PARAMETER_REMOVED`다. 조용히 무시하면 옛 클라이언트의
  필터가 소리 없이 풀린다. 적중마다 counter `pinvi_api_removed_parameter_hits_total{route,parameter}`를 올리고 WARNING 로그
  (`removed_parameter.hit`)를 남긴다(`app/core/removed_parameters.py`). **종료 조건**: 최소 1 릴리스가 지나고 이 counter가
  **14일 연속 0건**이면 선언을 지운다(PinVi 후속 PR, 판정 근거 — 조회 방법과 결과 — 를 PR 본문에). 수집 서버가 14일치를 보존하지
  않으면 로그 검색으로 판정한다.

## 4. Map 호출과 fail closed

- client `features_in_bounds(match=…, exclude=…)`는 옛 `kind`·`category`를 보내지 않는다(Map은 두 계열을 섞으면 422). `match`는
  필수이고 비어 있으면 `ValueError`다 — 늘 선택자를 보내므로 echo 검사를 건너뛸 길이 없다('전체'도 기본 4 kind를 보낸다).
- 선택자를 보낸 응답의 `meta.feature_match`(Map `FeatureMatchMeta = {match: [str], exclude: [str]}`)를 보낸 선택자와
  **집합으로** 비교한다. 순서 차이로는 닫지 않는다(Map은 중복 제거·코드포인트 순으로 정렬해 되돌린다).
- 불일치: echo 없음, `feature_match: null`, 객체가 아님, `match`/`exclude` 키 없음, 목록이 아님, 문자열이 아닌 원소, 집합이 다름.
- 불일치면 `KorTravelMapFilterEchoMismatch`(`KorTravelMapContractError`의 하위)를 내고 보낸 선택자와 받은 echo를 ERROR 로그
  (`kor_travel_map.feature_filter_unverified error_class=FeatureFilterEchoMismatch`)로 남긴다. 라우터는 **HTTP 503
  `FEATURE_FILTER_UNVERIFIED`**로 바꾼다 — 장애(`FEATURE_SERVICE_UNAVAILABLE`)와 구분되고, 500이 아니다.
- **검사는 `_send`가 돌아온 뒤에 한다.** 회로 차단기는 `_send` 안에서 이미 성공으로 셌으므로 불일치는 회로 실패로 세지 않는다.
- 막는 경우: 옛 Map이 모르는 query를 조용히 버리고 거르지 않은 결과를 주는 경우 — 핀 원장과 실물이 어긋났을 때, 로컬·개발
  환경에서 PinVi가 옛 Map을 볼 때.
- echo 모양은 vendored 스냅샷(Map ff54ea04, PinVi #833)의 `FeatureMatchMeta`이고, 계약 시험(`_CONSUMED_FIELD_CONTRACTS`의
  `FeatureMatchMeta`, Meta 결합 목록의 `("feature_match", "FeatureMatchMeta")`, client 전송 query의 `match`/`exclude`)이 고정한다.

## 5. 웹 칩 UI

- **칩 목록은 웹 상수**다(`EXPLORE_CATEGORY_GROUPS` — 칩 키 code·분류 목록 categories[{code, prefix}]·label·icon·palette key). 모바일이 채택할 때 `@pinvi/domain`으로
  옮긴다.

  | 칩 | 코드 | prefix | 아이콘 | 팔레트(`CATEGORY_MARKER`) | 흰 칩 | 포함 채움 `#f2f2f2` |
  |---|---|---|---|---|---|---|
  | 관광지 | `01000000` | `01` | Landmark | `관광명소` P-11 `#D81B60` | 4.95:1 | 4.42:1 |
  | 음식점 | `02010000` | `0201` | UtensilsCrossed | `음식점` P-01 `#E53935` | 4.23:1 | 3.78:1 |
  | 카페 | `02020000` | `0202` | Coffee | `카페` P-12 `#6D4C41` | 7.61:1 | 6.80:1 |
  | 숙박 | `03000000` | `03` | BedDouble | `숙박` P-10 `#8E24AA` | 7.04:1 | 6.29:1 |
  | 역 | `06030300` + `06030200` | `060303`·`060302` | TrainFront | (없음) Map 마커 색 P-10 `#8E24AA` | 7.04:1 | 6.29:1 |
  | 공항 | `06050000` | `0605` | Plane | (없음) Map 마커 색 P-10 `#8E24AA` | 7.04:1 | 6.29:1 |
  | 여객선 | `06060000` | `0606` | Ship | (없음) Map 마커 색 P-10 `#8E24AA` | 7.04:1 | 6.29:1 |
  | 휴게소 | `06040100` | `060401` | Hamburger | (없음) Map 마커 색 P-06 `#00897B` | 약 4.0:1 | 약 3.6:1 |

  - **칩 하나 = 분류 코드 여럿**(2026-12-02): '역'은 기차역과 지하철역 둘을 싣는다. 부모 `06030000`(교통 > 정류장)은 버스
    정류장 `06030100`·택시 승강장 `06030400`까지 끌어오므로 쓰지 않는다. 칩 키(`code`, 상태 G의 원소·`data-testid`
    `map-group-chip-{code}`)는 늘 대표 코드 `categories[0].code`다 — 코드 하나짜리 칩은 키가 곧 그 코드라 이전 칩과 상태·test
    id가 같다. 쿼리는 고른 칩의 코드를 칩 순서·칩 안 순서로 펼쳐 보낸다(`06030300`, `06030200`). **PinVi API·Map은 칩을 모른다**
    — 8자리 코드 목록만 받으므로 API 변경이 없다. 펼친 뒤 최대 개수는 장소를 끈 kind 2개 + 코드 10개 = 12라 서버 상한 16 안이다
    (`MAX_EXPLORE_QUERY_SELECTORS`, vitest 고정).
  - 역·공항·휴게소 색·아이콘: `CATEGORY_MARKER`에 항목이 없어 Map이 그 마커에 실제로 주는 값을 따른다(휴게소는 `krex.REST_AREA_MARKER_COLOR`
    = P-06. Map은 휴게소에 maki `fast-food`를 주지만 패스트푸드·분식 음식점 `02010600`·`02010900`도 같은 이름이라, `resolveMarkerStyle`이
    분류 `060401*`일 때만 PinVi 전용 키 `rest-area`(Hamburger)로 바꾼다 — `fast-food`는 묶지 않아 음식점 마커는 maki SVG 그대로다) —
    Map `transport_reference_places._RAIL_MARKER_COLOR`·`krairport.AIRPORT_MARKER_COLOR` = P-10, maki `rail`·`airport`(앱 그림
    TrainFront·Plane, `MARKER_ICON_GLYPHS`). 지하철역 마커의 maki `rail-metro`도 `MARKER_ICON_GLYPHS`에서 TrainFront로 묶어(고르기
    목록 밖의 유일한 키) 기차역·지하철역 마커와 '역' 칩이 같은 그림이다.
  - **숙박·역·공항·여객선은 같은 P-10**이다. 네 칩은 색이 아니라 **아이콘(BedDouble·TrainFront·Plane·Ship)과 라벨**로 구분한다 — 색만으로
    구분하는 칩은 없다(WCAG 1.4.1). 지도 마커도 같다(Map이 넷 모두에 P-10을 준다).
  - '역' 칩의 접근 이름은 "역(기차·지하철)"(`ariaLabel`)이고 보이는 라벨은 "역"이다 — 보이는 라벨이 이름 앞에 그대로 있어
    음성 명령도 맞는다(WCAG 2.5.3).

  - 모두 비텍스트 대비 3:1을 넘는다(vitest가 흰 칩·포함 채움 둘 다 고정). 눌린 칩의 ink 채움 위에서는 카페·숙박이 기준 미달이라
    1차와 같이 흰 원 위에 아이콘을 둔다.
  - prefix는 popup 판정에만 쓴다(vitest: "prefix = code에서 끝의 `00` 쌍을 뗀 값"). 코드의 유효성은 Map이 런타임 422로 판정한다.
  - 더하는 일은 상수 한 줄과 대비 확인이다(편의점/마트 P-04는 흰 칩 위 2.50:1이라 대체 색이 필요하다).
- **상태**는 `{all?, kinds, groups, recommendations?}`(`ExploreFilterState`)다. `ALL_EXPLORE_FILTER`가 처음 상태,
  `EMPTY_EXPLORE_FILTER`가 아무것도 고르지 않은 상태다.
- **쿼리**(`exploreFilterQuery`): 실효 선택을 칩 순서로 고정한다. 장소가 켜져 있으면 groups는 보내지 않고, kind 3개가 모두 켜져
  있으면 파라미터를 생략한다(= 전체). kind 칩은 3개다(2026-12-02 '휴게소 유가' 뺌 — §9). 캐시 키는 `${zoom}:${bbox}:k=${kinds}|g=${groups}`로 kind와 group을 구분한다.
- **배치**: 칩이 모두 한 줄이고 데스크톱(46rem)도 가로 스크롤이다. 기존 흐림 마스크와 '화면 밖 눌린 칩 점'을 그대로 쓴다.
- **popup**: 선택에 출처(`ExploreMapPoint.source: 'layer' | 'search'`)를 기록한다. 지도 마커는 `layer`, 검색 결과
  (`explorePointFromSearch`)는 `search`다. 칩을 바꿨을 때 **layer 출처 선택만** 검사해서 새 실효 쿼리에 맞지 않으면 닫는다(맞음 =
  kind ∈ K, 또는 kind = place이고 category가 쿼리에 실린 분류 코드 중 하나의 prefix로 시작 — `explorePointMatchesQuery`). search 출처 popup은 칩으로
  닫지 않는다. '전체'로 바꾼 경우와 truncated 응답은 닫는 근거가 아니다. 다만 화장실은 '전체'에 들지 않으므로 그 분류를 끄면 닫는다.
- 탐색·여행 지도는 빈 결과 안내와 추천 0건 표시를 생략한다. 칩 상태는 URL에 싣지 않는다(1차 유지).
- **모바일**: 모바일 앱 지도도 같은 칩과 `kinds`/`category_groups`를 쓴다(`apps/mobile/components/ExplorePlaces.tsx`).

## 6. 시험

| 층 | 파일 | 내용 |
|---|---|---|
| API unit | `tests/unit/test_feature_selection.py` | §2.3 번역 표의 모든 행, 실효 kind마다 fuel exclude(`route`·`area`·`weather`), 형식·16 상한(중복 제거 뒤) |
| API unit | `tests/unit/test_features_in_bounds_selection.py` | 라우터 — 선택자 전달, 옛 `category` 422 + counter, 검증 422 `details`, overfetch·후거르기 없음·truncated는 Map 값 |
| API unit | `tests/unit/test_kor_travel_map_feature_match_echo.py` | 실제 client 해석 경로(`httpx.MockTransport`)로 echo 없음·null·타입 오류·집합 불일치 → 예외 + ERROR 로그 + 503 `FEATURE_FILTER_UNVERIFIED`, 순서만 다른 echo 통과, 반복 불일치에도 회로 닫힘, Map 422 `details` 전달 |
| API integration | `tests/integration/test_features_api.py` | "주유소는 어떤 요청에도 in-bounds에 없다"(Map 의미를 흉내 낸 fake), `max_items == limit`, `PARAMETER_REMOVED`, Map 422 `details`, 실제 client로 echo 불일치 → 503 |
| 계약 | `tests/unit/test_kor_travel_map_contract.py` | `FeatureMatchMeta.{match, exclude}`, Meta 결합, client 전송 query — PR-2a(#833) 재vendor 스냅샷 위에서 green |
| vitest | `tests/MapFilterChips.test.tsx` | 15개 칩·중첩 group, 역·공항(코드 펼치기·칩 키 = 대표 코드·선택 값 상한 12 ≤ 16·역 popup 판정은 버스 정류장 제외·아이콘 = 마커 그림), 포함 상태(`aria-disabled`·설명·`aria-pressed` 유지·포함 채움), 대비(흰 칩·포함 채움), prefix 상수, 쿼리 정규화(접지 않음), 상태 전이, popup 출처 규칙 |
| vitest | `tests/FeatureMapView.categoryChips.test.tsx` | 시퀀스 ①~⑥의 정확한 요청 순서, 빈 상태(교통만·늦은 추천 복원·추천 모두 풀기 포함), 낮은 확대의 역·공항, 휴게소 묶음(조회마다 화면 범위를 옮겨 캐시를 비켜 간다), 역·공항 코드 펼침 순서, 죽은 탭 재알림, popup 출처, 빈 결과 안내 미표시 |
| vitest | `tests/apiClientInBoundsQuery.test.ts` | `category_groups` 반복 파라미터, 캐시(query) 키가 kinds와 groups를 구분 |
| e2e(mocked) | `e2e/map-explore.e2e.ts` | 데스크톱·390px에서 15개 칩 모두 도달·단서(키보드 Tab 포함) |
| e2e(canvas) | `e2e/map-explore.e2e.ts` `탐색 지도 분류 칩은 …` | 시퀀스 ①~⑥(같은 화면의 같은 쿼리는 viewport 캐시가 그리므로 "처음 보는 쿼리의 순서" + '0건'), '관광지'가 `category_groups=01000000`만 보내고 축제 마커가 섞이지 않음(목 응답 기준), 역은 확대한 뒤 두 코드를 보내고 버스 정류장을 섞지 않음, 휴게소 묶음 아이콘, 여객선터미널의 숫자 묶음, 검색 출처 popup 유지 |
| live | `e2e-live/specs/search/explore-map.live.spec.ts` SRCH-056 | 운영 Map이 역·공항 코드를 200으로 받고 그 분류 장소만 준다(읽기 전용) |

- canvas e2e 제목은 모두 `test:e2e:map-canvas`의 `--grep` 목록에 이미 있는 '탐색 지도 분류 칩은'으로 시작한다 — 목록에 없는
  canvas 시험은 어느 CI 단계에서도 돌지 않는다.
- 다시 쓴 1차 고정 시험: "전부 고름 = 미선택" 접힘 단언(vitest·e2e), 칩 개수 `7` → `11`(2026-12-02 역·공항으로 `13`, 2026-12-23 여객선으로 `14`), "데스크톱 가로 스크롤 없음" → "모든 칩
  도달 + 단서".

## 7. 배포·롤백

**순서**: Map PR-1(#1593) 머지 → PinVi PR-2a(기계적 재vendor) 머지 → 쌍 교체 → 배포 확인 3종(Map 설계 문서 §7) → **PinVi
PR-2b(이 기능) 머지·쌍 교체** → live spec(§7.1).

| 쌍(Map, PinVi) | 동작 |
|---|---|
| (PR-1 전, PR-2a 전) | 오늘 |
| (PR-1, PR-2a) | 오늘과 같다. PinVi는 옛 `kind×4` 요청을 보내고 그 요청의 Filter는 main과 같다 |
| (PR-1, PR-2b) | 분류 칩이 동작한다 |
| (PR-1 전, PR-2a 이후) | 쌍 계약 preflight가 거부하므로 정상 경로로는 생기지 않는다. 실물이 어긋나면 PR-2b는 echo가 없어 503으로 닫힌다 |

- **PR-2b → PR-2a 롤백**(같은 Map): 계약상 안전하다 — 옛 `kind`·`category`가 아직 받아들여진다(Map PR-5 전까지).
- **수용한 구멍**: PR-2b 번들을 열어 둔 브라우저는 롤백된 API에 `category_groups`를 보낸다. 롤백된 API는 선언하지 않은 query를
  조용히 버리므로 그 화면은 걸러지지 않은 결과를 보인다. 새로고침하면 해소된다. 출시 전 내부 테스트 단계라서 받아들인다.
- **(PR-1, PR-2a) → 이전 쌍**: 둘을 함께 되돌린다. **Map PR-5 뒤**에는 PR-2b 이전 PinVi로 돌아갈 수 없다(옛 파라미터가 422) —
  PR-5 배포 영수증에 이 롤백 창이 닫힌다고 적는다.
- 마이그레이션·데이터 변경이 없다.

### 7.1 배포 뒤 n150 live spec — 읽기 전용

PR-2b 교체 뒤, 로그인 세션으로 PinVi API만 호출한다.

- (a) `category_groups=02010000`의 items가 **1건 이상**이고, 모두 `kind=place`이며 category가 `0201`로 시작한다.
- (b) 주유소가 있는 bbox에서 '전체'(파라미터 없음) items에 category가 `0602`로 시작하는 항목이 없다.
- (c) 묶음과 항목: '전체'(주유소가 있는 bbox)와 분류 하나에 대해 각각 — A = items 모드 zoom(예: 14)에 `cluster_unit=sigungu`,
  B = 같은 bbox·zoom의 items. B가 1건 이상이고 truncated가 아니면 **sum(A.feature_count) ≤ len(B.items)**(차이는 시군구 코드가
  없는 feature 수). '전체' 쪽이 옛 불일치(묶음에만 주유소)의 회귀 시험이다.
- (c′) `category_groups=06020000&cluster_unit=sido` → `clusters == []`. `cluster_unit=sido`에서 Σ{음식점, 카페} = Σ{음식점} +
  Σ{카페}이고 각 항이 0보다 크다(`0201`·`0202`는 겹치지 않는다).
- (c″) truncated가 아닌 같은 시점 연속 요청에서 count{음식점, 카페} = count{음식점} + count{카페}, 각 항 > 0.
- (d) fail closed의 음성 경로는 live로 만들 수 없다 — §6 unit 시험이 맡는다.

## 8. 후속(같은 결정의 나머지, 칩 출시와 독립)

| PR | 저장소 | 내용 |
|---|---|---|
| PR-3 | Map | `/features` 목록(서명 keyset cursor 선행), search·nearby·by-target·contained-features를 같은 선택자 조각으로 |
| PR-4a | PinVi | 기계적 재vendor(Map PR-3 머지 커밋) |
| PR-4b | PinVi | nearby·search를 선택자로 옮기고 nearby 후거르기·overfetch(`transport_place_overlap.py`)를 없앤다 |
| PR-5 | Map | 모든 공개 조회에서 옛 `kind`·`category`를 422 `PARAMETER_REMOVED`로 막고 적중 counter |
| PR-6~8 | Map·PinVi | 재vendor, 옛 선언 삭제(14일 연속 0건) |
| 후속 | PinVi | PinVi 옛 `category` 선언 제거(§3.2 종료 조건) |

## 9. 2026-12-02 — '휴게소' 분류 칩, '휴게소 유가' kind 칩 제거 (소유자 결정)

**결정(소유자, 2026-12-02)**: 고속도로 휴게소는 PinVi 지도 칩 줄의 **장소 칩**('휴게소')으로 보이고, 휴게소의 유가(방향별)와
먹거리는 그 휴게소 장소의 **상세 시트**에서 본다. 2026-11-16의 "지도 transport 레이어에서 공항·휴게소를 뺀다"(PinVi #749,
live NEAR-002)는 그대로다 — 교통 레이어 체크박스·`rest_area` 레이어 요청은 되살리지 않는다.

- **'휴게소' 칩**: `EXPLORE_CATEGORY_GROUPS`에 `06040100`(고속도로 휴게소) 하나, prefix `060401`. Map이 적재하는 한국도로공사 휴게소
  place `06040101`이 그 하위다(Map ADR-134 — 코드는 하위 분류 전체). 부모 `06040000`(휴게소 전체)이 아니라 고속도로로 좁힌다 —
  칩이 약속하는 것(유가·먹거리가 있는 휴게소)과 맞춘다. 색 P-06·그림 Hamburger(PinVi 전용 마커 키 `rest-area` — 음식점과 가른다) — §5 표.
- **'휴게소 유가'(`price`) kind 칩을 뺐다**: Map migration 419(Map ADR-114 결정 7, 2026-10-24)가 PG 유가 price feature(주유소·
  휴게소)를 모두 퇴역시켜 그 칩은 늘 빈 지도였다 — 누르면 "고른 분류의 장소가 없습니다"만 나오는 칩은 사용자를 오도한다. 휴게소
  유가의 정본은 Map Valkey transport 상태이고 PinVi는 장소 상세로 보인다. 그래서 서버 기본 kind(`DEFAULT_IN_BOUNDS_KINDS`)도
  `place·event·notice`로 줄였다(kind 칩 집합 = 서버 기본 불변식 유지). API는 `kinds=price`를 직접 받으면 그대로 전달한다(빈 결과) —
  계약을 좁히지 않는다. 칩 개수는 13개 그대로다(하나 빼고 하나 더함).
- **ADR-086 분류**: 휴게소 상세 칸의 현재 유가·편의시설·먹거리 요약은 **"기본 화면 값"**이라 Map transport 상태 표면에서 읽는다
  (원천 직결 아님). 조인은 Map 키(`transport_ref.state_feature_id`)로만 한다 — 이름 + 위치 매칭 임시 예외는 T-REST-AREA-REF ②로 걷었다(`docs/decisions.md` ADR-086 결과 2026-12-02 분류).
- **상세 시트 — 찾는 길**: 장소 id(Map PG UUID)와 transport 상태 id(`f_global_…`)는 **다른 이름공간**이다(ADR-076 D7).
  - Map 공개 상세 `transport_ref.kind="rest_area"`(Map #1604 — `natural_key`·`state_feature_id`·`std_rest_code`)가 있으면 웹이
    `GET /transport/rest-areas/{state_feature_id}`를 바로 부른다. **키가 없으면 칸이 없다**(기본 카드). 2026-12-02~03에 두었던 임시
    폴백(`/transport/rest-areas/by-place` — 근처 500 m + NFKC 이름 일치, 로그 `transport.rest_area_name_fallback`,
    `PINVI_REST_AREA_NAME_MATCH_FALLBACK_ENABLED`)은 T-REST-AREA-REF ②로 걷었다 — 이름으로 엉뚱한 휴게소를 고를 길을 남기지 않는다.
  - 카드 `rest_area_insights_available` = Map transport를 부를 수 있음(플래그 **와** service token 있는 client — 공항이 transport
    client 존재로 가르는 것과 같다) + 분류 `06040101` + `transport_ref` rest_area.
- **상세 시트 — 화면**: 방향별 주유소(제목 h4 = `@pinvi/domain` `restAreaFuelStationLabel`(#848) — 그 제목이 가격 영역의 이름,
  휘발유·경유·LPG 원/L, 관측 시각 "… 기준" 한 번, 7일 넘으면 "오래됨"), 데이터셋 stale이면 늦은 갱신 안내(**보이는 유가가 하나 이상일
  때만** — 빈 목록은 "아직 없음" 한 줄), 노선·편의시설(주유소·LPG 충전·전기차 충전), 먹거리 요약(`RestAreaFoodSection`, 제목 h4).
  빈 목록 문구는 주유소·LPG 충전소 유무에 맞춘다(주유소 없음 + LPG 있음 = "LPG 충전소만 있습니다"). 실패: 404(이어진 휴게소 없음)·
  꺼짐은 칸이 없고 기본 카드 그대로, 503(계약 위반 포함)은 "다시 시도"(#843·#844와 같은 강등).
- **Map `fuel_prices` 모양(소유 경계)**: Map #1604(ADR-136)가 단일 객체 → 목록(양방향 휴게소는 방향마다 주유소 한 곳)으로 바꾼다.
  해석·정규화는 **#848**(`fix/rest-area-fuel-prices-list`)이 소유한다 — `RestAreaItem.fuel_prices`의 BeforeValidator(목록·옛 객체·
  null → 목록), `RestAreaFuelPrices`의 `service_area_name`·`direction`, zod preprocess, 표시 이름 함수 `@pinvi/domain`
  `restAreaFuelStationLabel` 하나. 이 기능(#849)은 그 위에서 그리기만 한다: `/by-place`는 `/rest-areas/{id}`와 같은
  `TransportDetailResponse`를 내고, 계약을 어긴 행은 그 항목을 무효로 해 503이다(레이어 목록은 그 항목을 건너뛰고 대량이면 강등 —
  같은 규칙의 단건판).
- 운영에서 유가가 실제로 보이려면 Map #1604 배포(연결 키 0615 표준 코드)가 먼저다 — 2026-12-02 prod는 휴게소에 붙은 유가가 0건이다.
  live NEAR-047(`specs/nearby/rest-area-fuel.live.spec.ts`)은 '휴게소' 칩 → 기흥휴게소 → 상세의 원 단위 가격을 본다.

## 추천 원천과 분류의 교차 (2026-12-16)

탐색·여행 지도의 추천 선택은 원천끼리 합집합을 내고 장소 분류와 교차한다. 종류 칩이나 전체를 누르면 일반 조회로 돌아간다.
`GET /users/me/map-recommendations`와 같은 경로의 `PUT`이 내 계정의 선택 목록과 표시 여부만 다룬다.
표시를 끄면 선택은 남으며 초기화 뒤 선택 지우기를 눌러야 비워진다. 늦게 도착한 복원 응답은 새 조작을 덮지 않는다.

한국관광 100선은 2013–2014부터 2025–2026까지 7회다. 국가유산 방문 캠페인의 두 번째 여권은
`passport-2` 판본으로 구분한다. 등대 스탬프와 수목원·정원 스탬프도 Map 공개 목록으로만 구성한다.
공식 목록은 공개 공급자와 소속을 확인하고 같은 장소 식별자를 합친다. 한 지점에 여러 장소가 있으면 좌표로 하나를 버리지 않고 목록에서 고른다.
Map의 공개 소속이 없으면 공식 선택 결과는 비어 있다. 국가유산 등록 자료에는 소장 유물이 포함될 수 있다.

## 공중화장실은 골랐을 때만 (2027-01-02, 소유자 결정)

공중화장실은 수가 많아 평소 지도와 검색을 덮는다. 그래서 찾을 때만 보인다. 서버가 거르므로 옛 앱에도 그대로 적용된다.

| 자리 | 화장실이 보이는 때 | 거르는 곳 |
|---|---|---|
| 지도(`in-bounds`), 추천 | `category_groups`에 화장실(`05060000`)이 있을 때 | Map `exclude` — 묶음 개수에도 들지 않는다 |
| 둘레(`nearby`) | `category`로 화장실을 고를 때 | `services/restrooms.py` |
| 통합 검색, MCP 검색 | 검색어에 "화장실"이 있을 때(띄어쓰기 무시) | `services/restrooms.py` |

- 국립공원 화장실도 같은 분류라 함께 적용된다. 고르지 않았으면 forest에도 화장실 자료를 묻지 않는다.
- Map 검색에는 제외 조건이 없어 `limit`보다 20건 이상 넉넉히 받아 뺀다. 그래도 몫에 못 미치면 한 번만 200건으로 다시 받는다.
- 둘레 조회는 다시 받지 않는다. 화장실이 여유분보다 많은 곳에서는 `limit`보다 적게 줄 수 있다. 지금 이 조회를 쓰는 화면은 없다.
- 여행에 저장한 화장실과 번호로 여는 상세는 거르지 않는다.
- '화장실' 칩은 '전체'와 '장소'에 들지 않는다. 장소를 켠 채로도 따로 켜고 끄며 "장소에 포함" 표시를 달지 않는다. kind가 모두 켜져 있어도
  화장실을 고르면 kind를 생략하지 않는다 — 생략하면 서버가 화장실만 고른 것으로 읽는다.
