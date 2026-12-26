# Feature 상세 detail-card 투영과 옵트인 외부 enrichment — 설계 문서

> 이 문서는 **ADR-056**의 세부 설계다. 결정과 상태는 [ADR-056](../decisions.md#adr-056-feature-상세는-kind별-투영-detail-card--옵트인-외부-enrichment로-읽는다)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-056과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-056 결정 N`·`ADR-056 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: Feature 상세는 kind별 투영 `detail-card` + 옵트인 외부 enrichment로 읽고, 풀스크린 모달을 공용 `useModalDialog`로 연다

- **상태**: accepted
- **날짜**: 2026-07-15
- **결정자**: 사용자 + Claude

### 컨텍스트

현재 사용자 상세 읽기는 `GET /features/{id}`(`FeatureDetail`) 하나뿐인데, 이 응답은
kor_travel_map 원본을 그대로 투영한 **불투명 dict**다: `address: dict[str, Any]`,
`urls: dict[str, Any]`, `detail: dict[str, Any]`. `FeatureMapView`는 이걸
`featureApi.get` + `weather`로 읽어 260px `Popup`에 `addressLine()`/`currentTempC()`
같은 **클라이언트 방어 파서**로 겨우 한 줄씩 뽑아 쓰고 있다(키 미확정 → `pick('road') ??
pick('full') ??…`). 이 구조로는 place/event/notice/price 각각의 사용자 표시 필드를
타입 안전하게 노출할 수 없고, F5(뷰포트 feature 풀스크린 상세 모달) 요구를 지탱하지 못한다.

추가로 세 가지 갭이 있다: (1) `_DEFAULT_INBOUNDS_KINDS`가 `[place, event, notice]`라
price 마커가 기본 뷰포트에서 빠진다. (2) trip POI 중 `feature_id=null`인 항목(ADR-031
soft-delete / ADR-054 외부 소스 스냅샷 POI)은 참조할 feature가 없어 상세 모달을 열 근거가
없다. (3) Kakao/Naver 실시간 상세(전화/링크)를 붙이고 싶지만 ADR-054가 이를 **display-only,
비영속**으로 못박았으므로 상세 읽기 계약도 그 규칙을 지켜야 한다. UI 쪽은 기존
`ConflictDialog`가 focus trap/restoration 없이 `document` keydown만 걸어 WCAG 2.4.3/2.1.2를
위반하고, 새 상세 모달·확인 모달이 같은 결함을 복제할 위험이 있다.

### 결정

- **`GET /features/{id}/detail-card`를 THE 사용자 상세 읽기로 신설한다.** 응답 스키마
  `FeatureDetailCard`는 **kind로 판별하는 discriminated union**(Pydantic `Field(discriminator=
"kind")`, `packages/schemas` Zod 미러)이며, kind별 arm은 **일반 사용자 노출 필드만** 담는다:
  - `place` — name/category/address(한 줄 표시용 정규화)/marker/좌표/영업정보 등 일반 필드
  - `event` — name/기간/장소/카테고리
  - `notice` — name/공지 본문·기간
  - `price` — name/품목·가격 표시 필드
  - **GENERIC FALLBACK arm** — `name`/`category`/`address`/`kind`만. `weather`/`route`/`area`는
    이 fallback으로 처리하고 kind별 리치 arm을 만들지 않는다(현 스프린트 스코프 밖).
    원본 `detail`/`urls` 불투명 dict는 이 응답에 그대로 노출하지 않는다(서버가 투영·정제).
- **`GET /features/{id}`(`FeatureDetail`)는 raw/debug passthrough로 강등한다.** 불투명 dict를
  그대로 반환하는 이 엔드포인트는 디버그/관리 용도로만 유지하고, 사용자 경로(모달·팝업)는
  `detail-card`로 전환한다. `FeatureMapView`의 클라이언트 파서(`addressLine`/`currentTempC`
  중 상세용)는 제거하고 서버 투영 값을 소비한다.
- **외부 enrichment는 옵트인 `?providers=kakao,naver`**다. 미지정이 기본(내부만). enrichment는
  ADR-054대로 **display-only·라이브 재조회·비영속**이며, provider당 실패는 응답의 `degraded`
  마커(`/search`의 `degraded_sources`와 동일 패턴)로 표시하고 카드 본문은 내부 값으로 degrade한다.
  가시적 "카카오"/"네이버 검색" attribution + back-link는 enrichment 행마다 필수(ADR-054 M19).
- **match-confidence 가드**: 외부 매칭은 name + 좌표 fuzzy match다. 신뢰도가 임계 미만이면
  틀린 전화/URL을 붙이는 대신 **"일치하는 외부 정보 없음"**을 표시한다(오귀속 방지).
- **feature-less trip POI(`feature_id=null`)는 저장된 POI 스냅샷으로 모달을 렌더한다.**
  `feature_id` 없이도 `trip_day_pois`의 user-authored name/좌표/note + 불투명 `external_ref`
  (ADR-054)만으로 모달을 구성한다. 옵트인 enrichment는 `external_ref`의 `(provider, external_id)`
  로 라이브 재조회한다.
- **`price`를 `_DEFAULT_INBOUNDS_KINDS`에 추가**한다(`[place, event, notice, price]`).
- **공용 `useModalDialog` 훅**을 신설한다: focus trap + focus restoration + Escape + backdrop
  클릭 닫기 + `aria-modal` + `history`/`popstate` 뒤로가기 닫기. `ConfirmDialog`,
  `FeatureDetailModal`, **리팩터된 `ConflictDialog`**가 모두 이 훅을 경유한다(현
  `ConflictDialog`의 trap/restoration 결여를 해소).
- **`FeatureDetailModal`은 모바일에서 bottom sheet**다: drag-handle + X를 thumb zone에 두고
  `overflow-y-auto overscroll-contain`, `padding: max(1rem, env(safe-area-inset-*))`. ~~모바일에서
  마커 탭은 중간 아이콘 없이 **시트를 바로 연다**.~~ → **2026-11-30 개정(아래 "개정")**: 모바일도 작은
  미리보기 팝업이 먼저 뜨고, "상세보기"를 눌러야 시트가 열린다.
- **weather는 인라인 기온 팝업을 유지**하고 "상세보기"(풀스크린 모달) 대상에서 제외한다.
  `WeatherMarker` + `currentTempC` 인라인 표시는 그대로 둔다.

### 근거

- kor_travel_map 원본을 불투명하게 흘리던 계약을 kind별 투영으로 바꾸면, 클라이언트가 응답 키를
  추측(`pick(...)`)하지 않고 타입 안전하게 표시할 수 있고 kind마다 다른 사용자 필드를 정확히
  노출한다. weather/route/area까지 리치 arm을 만드는 대신 GENERIC FALLBACK으로 덮어 스코프를
  좁게 유지한다.
- enrichment를 옵트인·display-only로 두면 ADR-054의 ToS(비영속) 경계를 상세 읽기에서도 그대로
  지키면서, 기본 경로는 외부 호출 0으로 비용/장애 표면이 없다. match-confidence 가드는 오귀속
  (엉뚱한 장소의 전화/URL)이라는 신뢰 리스크를 UX 레벨에서 차단한다.
- 스냅샷 기반 모달은 `feature_id=null` POI(soft-delete·외부 소스)도 동일 UI로 열게 해
  "상세를 못 여는 POI"라는 빈틈을 없앤다 — Pinvi 소유 스냅샷만 읽으므로 kor_travel_map 소유
  경계를 침범하지 않는다.
- 모달 3종(`ConfirmDialog`/`FeatureDetailModal`/`ConflictDialog`)이 접근성 로직을 각자 복제하면
  drift와 WCAG 회귀가 반복된다. 단일 `useModalDialog`로 focus trap/restoration/Escape/popstate를
  한 곳에서 보장한다.

### 결과

- `apps/api/app/schemas/feature.py`에 `FeatureDetailCard`(discriminated union) + kind별 arm +
  generic fallback arm이 추가되고, `apps/api/app/api/v1/features.py`에
  `GET /features/{id}/detail-card`(옵트인 `providers`, `degraded` 필드)가 신설된다.
  `GET /features/{id}`는 raw/debug로 문서에 명시된다. `_DEFAULT_INBOUNDS_KINDS`에 `price` 추가.
  Zod 미러는 `packages/schemas/src/feature.ts`, 클라이언트 메서드는 `api-client`에 반영한다.
- `apps/web/components/map/FeatureMapView.tsx`는 상세 소비를 `detail-card`로 전환하고 상세용
  클라이언트 파서를 제거한다. 마커 팝업 → "상세보기" → `FeatureDetailModal`(양 지도: 뷰포트
  지도·trip 지도)로 흐름이 이어진다. weather 마커는 인라인 기온 팝업으로 유지(모달 제외).
- `apps/web`에 `useModalDialog` 훅 + `FeatureDetailModal`(모바일 bottom sheet) 신규,
  `ConfirmDialog`·`ConflictDialog`는 이 훅으로 리팩터된다.
- ToS 준수: enrichment로 받은 provider 콘텐츠(전화/주소/카테고리/평점)는 어떤 경로로도 영속하지
  않는다(ADR-054). 저장은 user-authored 필드 + 불투명 `external_ref`만.

### 후속

- weather/route/area 리치 상세 arm은 필요 시 본 ADR을 확장하는 후속 PR로 추가한다(현재는 generic
  fallback). weather는 기존 `GET /features/{id}/weather` 카드가 별도로 존재한다.
- enrichment provider 확대(예: 추가 로컬 검색 소스)는 `providers` 파라미터·`degraded` 계약을 그대로
  두고 소스만 추가한다.
- match-confidence 임계값은 운영 데이터로 튜닝하고, 임계 근처 로그를 남겨 오귀속/누락 비율을 관측한다.
- `prefers-reduced-motion`(시트 슬라이드/flyTo)은 알려진 갭으로 남기고 후속에서 다룬다(ADR-055 후속과 동일).

### 개정 — 2026-11-30: 모바일 마커 탭도 미리보기 팝업 먼저(소유자 결정)

- **결정**: 탐색 지도(`FeatureMapView`)·여행 지도(`TripMapView`) 모두, 모바일에서도 feature 마커를 누르면 데스크톱과
  같은 작은 미리보기 팝업(`FeaturePopupCard` — 사진·분류·날씨·주소·오늘 영업시간·출처/공공누리·소개 한 줄)이 먼저
  뜬다. 전체 상세 시트는 팝업의 "상세보기"로만 연다. 시트가 열리면 팝업을 내리고, 시트를 닫으면 선택을 끝낸다(팝업을
  다시 띄우거나 다시 읽지 않는다). 2026-12-17 개정으로 지도 이동·확대와 같은 마커 재선택은 미리보기를 유지한다.
  빈 지도 탭·닫기는 선택을 끝낸다. 저장된 여행 마커도 미리보기를 거쳐 상세보기로 장소 정보를 열며 일정 목록에서는 바로 연다.
- **근거**: 2026-11-29 팝업이 상세의 핵심(분류·주소·영업·날씨·사진·소개)을 작은 면적에 담게 되면서, 바로 시트로 가면
  지도 맥락을 잃는 비용이 이득보다 커졌다(소유자 2026-11-30). 팝업 버튼은 coarse pointer에서 44px(DESIGN.md).
- **영향**: 팝업 비키기(`usePopupClearOfOverlays`)는 두 지도 모두 적용한다 — 그 자동 `panBy`는 drag가 아니라 팝업을
  닫지 않고 내 위치 따라가기(#816)도 끄지 않는다. 좌표 없는 검색 결과 feature는 계속 시트로 바로 간다. live 카탈로그의
  "모바일 직행" 단계(CORE-013·CORE-019·SRCH-045)는 "팝업 → 상세보기 → 시트"로 바꿨다.

### 개정 — 2026-12-22: 상세는 창이 아니라 지도를 막지 않는 패널

- **결정**: 장소와 교통 상세는 common의 `DetailSheet`(`components/map/DetailPanel.tsx`)로 연다. 모바일은 요약 높이로 열리는 아래
  시트, 데스크톱은 지도 왼쪽 360px 패널이다. 상세를 연 채 지도를 움직이고 다른 장소를 고를 수 있으며 상세는 한 번에 하나다.
  `FeatureDetailModal`(창)은 필터 상세, 겹친 장소 고르기, 주차장·충전소 검색에만 남는다.
- 뒤로 가기 규칙은 `docs/execplan/back-button.md`, 배치는 `docs/execplan/mobile-map-detail-polish.md` 4번이다.
