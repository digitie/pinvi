# [향후] Pinvi 모바일·지도 UX 개선 및 한국민족문화대백과사전 연계 TODO

- **작성일**: 2026-12-20
- **상태**: Draft (향후 구현 백로그 · 설계 참고용)
- **연계 Draft PR**:
  - `kor-travel-transport` #427 (휴게소 `service_area` / 졸음쉼터 `rest_area` export 포함)
  - `kor-travel-map` #1691 (100대 명산 · 찾아가는 양조장 curated feature 및 휴게소/졸음쉼터 마커 연계)

---

## 요약 매트릭스

| # | 항목 | 확인된 코드 위치 (`main` 기준) | 핵심 원인 / 설계 포인트 |
|---|---|---|---|
| 1 | 모바일 일정 장소 드래그 순서·날짜 변경 | `apps/mobile/app/(app)/trips/[tripId]/edit.tsx` | 현재 위/아래 버튼(`canMove('up'|'down')`)만 존재, 드래그 앤 드롭 및 날짜 간 이동 제스처 미구현 |
| 2 | 지도에서 주유소 선택 시 전체 장소 노출 버그 | `apps/web/components/map/MapFilterChips.tsx`, `TransportMarkers.tsx`, `apps/mobile/components/TransportLayers.tsx` | 교통 레이어(`fuel_station`) 토글 시 일반 POI 필터/뷰포트 조회 조건과의 결합·배타 상태 점검 필요 |
| 3 | `'일부 장소만 표시됩니다...'` 멘트 제거 | `apps/web/components/map/MapFilterChips.tsx:401` (및 관련 테스트) | 안내 문구 렌더링 제거 + 모바일 동일/유사 문구 유무 점검 |
| 4 | 한국민족문화대백과사전(`3059498`·`3059514`) 연계 | `apps/api/app/services/feature_detail.py`, `poi_place_details.py`, `FeatureDetailCardBody.tsx`, `FeatureDetailModal.tsx`, `apps/mobile/lib/placeDetails.ts` | **`python-enckc-api`에 구현** 후 프로젝트에서 활용(`3059498` 73,587건 + `3059514` 71,418건 조합). **`pinvi` vs `kor-travel-map` 소유 위치 추후 검토** |
| 5 | (연계) 휴게소·졸음쉼터 마커 구분 | `TransportMarkers.tsx`, `TransportLayers.tsx` | `service_area`(휴게소) / `rest_area`(졸음쉼터) 모두 표출하되 서로 다른 마커로 구분 |

---

## 1. Pinvi 모바일 일정 장소 드래그 순서 변경 및 다른 날짜 이동

### 현행 코드 확인
- `apps/mobile/app/(app)/trips/[tripId]/edit.tsx` (L315, L361, L410~424):
  - 현재 모바일 일정 편집 화면은 `canMove(poiId, 'up')` / `canMove(poiId, 'down')` 버튼으로 같은 날 내 한 칸 이동만 지원하며, **드래그 앤 드롭으로 순서를 바꾸거나 다른 날짜(`day_number`)로 옮기는 인터랙션**이 구현되어 있지 않다.

### TODO 및 설계 참고 사항
- [ ] **제스처 기반 드래그 앤 드롭 도입**:
  - Expo Dev Client / RN New Architecture 환경 호환 라이브러리(`react-native-gesture-handler` + `react-native-reanimated` 기반 드래그 리스트 또는 커스텀 섹션 드래그) 검토.
  - 스크롤(`ScrollView`/`FlatList`)과의 제스처 충돌을 막기 위해 전용 **드래그 핸들(또는 롱프레스)** 활성화 패턴 적용.
- [ ] **같은 날 순서 변경 + 다른 날짜 섹션 드롭 동시 지원**:
  - 드롭 시 날짜 변경(`day_number`) + 새 정렬 순서(`sort_order`)를 기존 일정 이동 mutation(`moveMutation`)으로 원자적 반영하고, 실패 시 낙관적 UI 롤백 처리.
  - 접근성 및 폴백: 드래그가 어려운 사용자를 위해 기존 위/아래 이동 또는 날짜 변경 메뉴도 보조 수단으로 유지할지 결정.

---

## 2. 지도에서 주유소 선택 시 모든 위치가 나오는 현상 수정

### 현행 코드 확인
- 웹: `apps/web/components/map/MapFilterChips.tsx` (`fuel_station` 칩 토글), `apps/web/components/map/TransportMarkers.tsx` (`p.layer === 'fuel_station'`), `apps/web/e2e/map-explore.e2e.ts`.
- 모바일: `apps/mobile/components/TransportLayers.tsx` (`item.layer === 'fuel_station'`).

### TODO 및 원인 조사·설계 참고 사항
- [ ] **재현 및 원인 규명 (웹·모바일 양쪽)**:
  1. 주유소(`fuel_station`) 칩만 단독 선택했을 때 일반 장소(POI) 레이어 쿼리가 "분류 미선택 = 전체 장소"로 취급되어 주유소 외 모든 POI가 함께 렌더링되는지 확인.
  2. 또는 주유소 목록 API 요청 시 `bbox`가 누락되거나 비정상(전국 범위/이전 뷰포트)으로 전달되어 화면 밖/전국 주유소가 전부 내려오는지 확인.
- [ ] **기대 동작 확정**:
  - 사용자가 주유소만 선택했을 때 현재 지도 뷰포트(`bbox`) 내 주유소만 깔끔하게 표시되도록 필터·레이어 상태를 정리하고 회귀 테스트(웹 E2E + 단위 테스트) 추가.

---

## 3. `'일부 장소만 표시됩니다. 지도를 확대하거나 분류를 좁혀 보세요.'` 멘트 제거

### 현행 코드 확인
- **정확한 위치**: `apps/web/components/map/MapFilterChips.tsx:401`:
  ```tsx
  <span className="block">일부 장소만 표시됩니다. 지도를 확대하거나 분류를 좁혀 보세요.</span>
  ```
- **연관 테스트**:
  - `apps/web/tests/MapFilterChips.test.tsx:593-596` (노출 여부 검증)
  - `apps/web/e2e/map-explore.e2e.ts:470`, `FeatureMapView.categoryChips.test.tsx`, `TripMapView.categoryChips.test.tsx`

### TODO
- [ ] `MapFilterChips.tsx:401`의 해당 안내 문구 렌더링을 제거(또는 노출하지 않도록 정리)한다.
- [ ] `apps/mobile`에도 동일하거나 유사한 truncated/일부 표기 안내 문구가 있는지 전수 확인 후 함께 제거한다.
- [ ] `MapFilterChips.test.tsx` 등 기존 테스트 기대값을 새 정책에 맞게 갱신한다.

---

## 4. 한국민족문화대백과사전 (`3059498` + `3059514`) 연계 및 간단히보기/상세보기 보강

> **2027-01-03 끝남.** 소유 위치는 Map으로 정했다. Map이 장소와 이은 글을 상세 응답의 `supplements`로 주고 PinVi는 보이기만 한다([설계](../design/new-source-data.md)). 아래는 정하기 전의 검토 기록이다.

### 구현 경계 및 소유 위치 원칙 (중요)
- **라이브러리 구현 원칙**: 한국민족문화대백과사전 파일데이터(`3059498`, `3059514`) 다운로드·파싱·정규화·매칭 및 OpenAPI 연동 기능은 **`digitie/python-enckc-api`에 구현**하고, 서비스 프로젝트는 해당 라이브러리를 소비해 활용하는 방식으로 설계한다.
- **소유 위치 추후 검토 (`pinvi` vs `kor-travel-map`)**: 백과사전 데이터 저장·장소 매칭 파이프라인을 **`pinvi`에 두는 것이 맞을지, `kor-travel-map`에 통합 적재해 `pinvi`로 서빙하는 것이 맞을지**는 착수 전 아키텍처 검토를 통해 결정한다(예: `kor-travel-map`의 `463_place_wikipedia_matches`처럼 공용 장소 보강 자산으로 둘지, `pinvi` 전용 표시 레이어로 둘지 비교).

### 원천 조사 (2개 파일데이터 조합)
1. **`3059498` — `한국학중앙연구원_한국민족문화대백과사전_20240130`** (`https://www.data.go.kr/data/3059498/fileData.do`)
   - 형식·규모: CSV, **73,587행**, 수시(1회성 데이터)
   - 컬럼: `항목명` (`VARCHAR(200)`), `분야` (`VARCHAR(200)`), `웹사이트 주소` (`URL`, 예: `http://encykorea.aks.ac.kr/Contents/Item/E0000002`)
2. **`3059514` — `한국학중앙연구원_한국민족문화대백과사전 미디어 메타데이터_20200923`** (`https://www.data.go.kr/data/3059514/fileData.do`)
   - 형식·규모: CSV, **71,418행**, 수시(1회성 데이터)
   - 컬럼: `제목`, `설명`(요약 해설 텍스트), `키워드`(슬래시 구분 태그)

### TODO 및 설계 시 참고·보강 사항
- [ ] **`python-enckc-api` 확장**:
  - `3059498`(항목명·분야·원문 URL/항목 ID)과 `3059514`(제목·설명·키워드) 파일데이터 파싱·통합 인덱스 로더를 `python-enckc-api`에 구현한다.
  - `웹사이트 주소`에서 항목 ID(`E0000002` 등)를 추출하고 `http://` → `https://` 정규화 여부를 처리한다.
- [ ] **장소 매칭 정확도 보강 (동명이의어 방지 필수)**:
  - 백과사전에는 인물·제도·언어·사건 항목이 다수이므로 단순 `장소명 == 항목명` 비교 시 오매칭이 발생한다.
  - **1차 필터**: `3059498`의 `분야` 컬럼에서 장소·지명·문화유산·건축·자연 등 장소성 분야를 우선 필터링하고, `3059514`의 `키워드`/`설명`과 교차 검증한다.
  - **2차 매칭**: 괄호/행정구역 접두사 정규화 및 장소 카테고리·지역 힌트 교차 확인.
- [ ] **간단히보기 / 상세보기 노출 (`apps/web`, `apps/mobile`, `apps/api`)**:
  - 대상 컴포넌트: `FeatureDetailCardBody.tsx`, `FeatureDetailModal.tsx`, `apps/mobile/lib/placeDetails.ts`, `apps/api/app/services/feature_detail.py` / `poi_place_details.py`.
  - **간단히보기**: 매칭된 항목이 있으면 백과사전 배지·`분야`·`3059514` 기반 짧은 `설명` 요약 및 원문 링크 표시.
  - **상세보기**: `3059514` 설명·키워드 + `3059498` 원문 링크, 필요 시 `python-enckc-api` OpenAPI(`articles.get(eid)`)로 상세 본문 보강.

---

## 5. (연계) 휴게소(`service_area`) / 졸음쉼터(`rest_area`) 마커 구분 표출

- `kor-travel-transport` #427에서 한국도로공사 전국 졸음쉼터를 휴게소 export로 함께 내보내며 타입을 **`service_area`(휴게소)** / **`rest_area`(졸음쉼터)**로 구분한다.
- Pinvi의 휴게소 보기 화면(`apps/web/components/map/TransportMarkers.tsx`, `apps/mobile/components/TransportLayers.tsx`)에서 **둘 다 표시하되 `service_area`와 `rest_area`를 서로 다른 마커/아이콘으로 구분**해 표출하도록 반영한다. *(주의: 기존 코드에서 휴게소 레이어 식별자로 쓰던 `rest_area`와 혼동되지 않도록 DTO 필드명·매핑 계약을 명확히 분리한다.)*
