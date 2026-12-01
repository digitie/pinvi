# Web 지도 클라이언트의 `vworld-map-web` 전환 — 설계 문서

> 이 문서는 **ADR-046**의 세부 설계다. 결정과 상태는 [ADR-046](../decisions.md#adr-046-web-지도-클라이언트도-maplibre-vworld-react의-vworld-map-web으로-전환)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-046과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-046 결정 N`·`ADR-046 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: Web 지도 클라이언트도 `maplibre-vworld-react`의 `vworld-map-web`으로 전환

- **상태**: accepted
- **날짜**: 2026-06-18
- **결정자**: 사용자 + Codex

### 컨텍스트

ADR-015는 Kakao Maps SDK를 폐기하고 VWorld + MapLibre GL JS 기반 내부 라이브러리를 웹
지도 클라이언트로 채택했다. 이후 별 저장소 `digitie/maplibre-vworld-react`가 공통 core와
웹/모바일 패키지를 함께 소유하는 구조가 됐고, 모바일은 ADR-044에서 이미 `vworld-map-rn` +
`vworld-map-core` vendored tarball 소비로 확정됐다.

사용자는 웹 지도뷰도 "maplibre vworld react"로 변경하고 기존 `maplibre-vworld-js`
의존성을 삭제하라고 지시했다. 현재 `maplibre-vworld-react`는 npm에 발행하지 않는 방침이므로,
웹도 모바일과 같은 self-contained tarball pin 방식이 필요하다.

### 결정

- `apps/web` 지도 클라이언트 의존성은 `maplibre-vworld` / `maplibre-vworld-js`가 아니라
  `maplibre-vworld-react`의 웹 패키지 **`vworld-map-web`**과 공통 패키지
  **`vworld-map-core`**로 둔다.
- `vworld-map-web`은 `apps/web/vendor/vworld-map-web-1.0.0.tgz`를 `file:` 의존으로
  핀한다. `vworld-map-core`는 Mobile이 이미 사용하는
  `apps/mobile/vendor/vworld-map-core-1.0.0.tgz` file spec을 Web도 공유해 npm workspace
  hoist가 같은 package instance를 보도록 한다. CI(`npm ci`)가 외부 release asset이나
  git archive에 의존하지 않도록 한다.
- `maplibre-gl`은 `vworld-map-web`의 peer/runtime 기반이므로 `apps/web` 의존성에 계속 둔다.
- Pinvi 앱 코드는 `apps/web/components/map/vworldPrimitives.tsx`를 단일 import facade로
  유지한다. 단, 이는 Pinvi 도메인 wrapper가 아니라 SSR/dynamic import와 타입 re-export를 모으는
  웹 앱 내부 경계다.
- VWorld 웹 키 정책은 ADR-015의 `NEXT_PUBLIC_VWORLD_API_KEY` + VWorld origin whitelist 모델을
  유지한다. 모바일 키 런타임 정책은 ADR-043/045를 따른다.
- 부족 기능이나 공통 primitive 변경은 `maplibre-vworld-react` 저장소에 이슈/PR로 처리하고,
  Pinvi에는 provider/feature 도메인 wrapper를 만들지 않는다(ADR-005 mirror).

### 근거

- 웹과 모바일이 같은 `maplibre-vworld-react` 계열(`vworld-map-core`)을 공유하면 좌표, 마커,
  클러스터, URL redaction 같은 공통 primitive drift가 줄어든다.
- vendored tarball은 npm 미발행 방침을 유지하면서 lockfile integrity와 repo self-contained
  빌드를 제공한다.
- 기존 `maplibre-vworld` dist의 Next dev `require("react")` 보정 shim은 새 `vworld-map-web`
  패키지 소비에서는 필요하지 않다.

### 결과

- `apps/web/package.json`에서 `maplibre-vworld` 의존성을 제거하고
  `vworld-map-core` / `vworld-map-web` `file:` 의존성을 추가한다.
- `apps/web/next.config.mjs`의 `transpilePackages`는 `vworld-map-core`,
  `vworld-map-web`을 포함한다.
- 웹 지도 컴포넌트는 `vworld-map-web`의 `VWorldMapView`, `ClusterLayer`, `MakiMarker`,
  `Popup`, `UserLocationMarker`, `MapContextMenu`를 사용한다.
- 기존 `maplibre-vworld/style.css`와 dev React `require` shim은 제거한다.

### 후속

- `maplibre-vworld-react` 패키지 갱신 시 `apps/web/vendor/` tarball과 `package-lock.json`을
  함께 갱신하고, source commit / checksum provenance를 통합 문서나 작업 일지에 기록한다.
- v0.1.0 release notes에는 웹 지도 의존성이 `vworld-map-web`으로 바뀐 사실을 반영한다.

### 참조

- ADR-015, ADR-044, ADR-045
- `docs/integrations/maplibre-vworld.md`
- `docs/tasks.md` T-201
