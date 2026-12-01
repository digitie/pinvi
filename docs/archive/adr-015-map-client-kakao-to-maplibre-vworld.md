# 지도 클라이언트의 Kakao Maps SDK → maplibre-vworld-js 변경 — 설계 문서

> 이 문서는 대체된 **ADR-015**의 세부 기록이다. 결정의 요지와 대체 관계는 [ADR-015](../decisions.md#adr-015-지도-클라이언트-변경--kakao-maps-sdk--maplibre-vworld-js)에 있고, 이 문서는 기록용이며 더 고치지 않는다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-015 결정 N`·`ADR-015 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 지도 클라이언트 변경 — Kakao Maps SDK → `maplibre-vworld-js`

- **상태**: superseded by ADR-046 (ADR-011 frontend 스택의 지도 항목 정정 — SPEC V8
  A-1 #4 채택 superseded. Kakao 폐기 / VWorld + MapLibre 채택 결정은 유효하고, 웹
  소비 패키지와 의존성 핀 방식은 ADR-046이 대체)
- **날짜**: 2026-05-26
- **결정자**: 사용자
- **컨텍스트**: SPEC V8 A-1 #4 + ADR-011은 `react-kakao-maps-sdk`를 채택했지만,
  사용자가 내부 라이브러리 `maplibre-vworld-js` (Antigravity 2.0 + Gemini 3.1
  Pro로 만든 VWorld + MapLibre GL JS 선언형 React 통합)를 이미 보유하고 있어
  지도 클라이언트를 전환.
- **결정**:
  - 지도 SDK를 `maplibre-vworld-js`로 변경
  - 환경변수 `NEXT_PUBLIC_KAKAO_MAP_APP_KEY` / `KAKAO_REST_API_KEY` 제거 →
    `NEXT_PUBLIC_VWORLD_API_KEY`만 사용
  - `apps/web/lib/coordAdapter.ts` (`(lat, lng)` 변환 어댑터) 제거 — VWorld는
    `(lng, lat)` GeoJSON 순서를 따르므로 Pinvi stack과 일관
  - 라이브러리는 git URL pin 또는 npm 배포로 `apps/web`이 직접 import
  - Pinvi에 wrapper class 만들지 않음 (ADR-005 mirror) — 부족 기능은
    `maplibre-vworld-js` 저장소에 PR
  - 라이브러리에 있는 `PlaceMarker` / `PriceMarker` / `WeatherMarker` /
    `ClusterLayer` (이전 `MarkerClusterer`) / `PolygonArea` / `RouteLine` /
    `Popup` (이전 `MapPopup`) generic primitive 직접 사용
  - 16색 팔레트 (P-01 ~ P-16) hex 값을 라이브러리 마커 컴포넌트에 props로 전달
  - **Pinvi 도메인 wrapper (`PinviFeatureLayer`)와 팔레트 상수
    (`PINVI_MARKER_PALETTE` / `PINVI_CATEGORY_MARKERS` /
    `resolvePinviMarkerStyle`)는 라이브러리에 두지 않고 `apps/web/lib`에서
    직접 구현** — 라이브러리는 generic primitive에 한정
- **근거**:
  - 좌표 순서 일관 — `(lng, lat)` 전체 stack
  - 선언형 React — `useEffect`로 명령형 호출 불필요
  - 마커 / 클러스터 / Popup / Polygon / RouteLine generic primitive 라이브러리에 내장 (Pinvi 도메인 매핑은 `apps/web/lib`에서 어댑터)
  - VWorld는 국토교통부 공식 — 위탁자 명시 간소 (국내)
  - 카카오맵 SDK 오프라인 캐싱 약관 제약 회피 (PWA v2 후보 활성화)
  - 같은 진영 (Antigravity / 내부 자산) — wrapper 추가 없이 직접 의존 가능
- **결과 (긍정)**:
  - 좌표 어댑터 제거 → 코드 단순화
  - WebGL GPU 렌더링 (60fps fractional zoom)
  - 16색 + Maki 통합 더 자연스러움
  - 사용 / 보강 권한이 Pinvi 측에 있음 (내부 라이브러리)
- **결과 (부정)**:
  - Kakao Local 검색이 빠짐 — `/search` 구현은 `kor-travel-map`의 검색
    함수로 대체 (또는 라이브러리 추가)
  - Kakao 모빌리티 길찾기가 빠짐 — Sprint 6 일정 최적화는 OR-Tools 직선 거리 +
    라이브러리 PR로 대응
  - VWorld 일 호출 한도 + 도메인 화이트리스트는 새로 학습 필요
- **후속**:
  - `docs/integrations/maplibre-vworld.md` 신규 (본 PR)
  - `docs/integrations/kakao-map.md` 폐기 표시 (본 PR)
  - `docs/architecture/frontend.md` / `map-marker-design.md` / `user-location.md`
    / `api/features.md` / `api/common.md` / `spec/v8/{00,03,05}.md` /
    `sprints/SPRINT-{1,4}.md` / `runbooks/docker-app.md` /
    `compliance/{data-policy,pipa}.md` / `conventions/geospatial.md` /
    `integrations/{sentry,loki}.md` 모두 본 PR로 갱신
  - 라이브러리 부족 기능은 `docs/integrations/maplibre-vworld.md` §6에 카탈로그
    유지 → 발견 시 `maplibre-vworld-js` 저장소에 PR
