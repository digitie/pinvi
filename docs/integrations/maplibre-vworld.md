# maplibre-vworld-react 지도 클라이언트

Pinvi 지도는 **내부 라이브러리 `maplibre-vworld-react`**를 사용한다. Web은
`vworld-map-web` + `vworld-map-core`(ADR-046), Mobile은 `vworld-map-rn` +
`vworld-map-core`(ADR-044)를 소비한다. ADR-015의 Kakao Maps SDK 폐기와 VWorld +
MapLibre GL JS 채택 결정은 유지하되, 기존 Web 의존성 `maplibre-vworld-js` /
`maplibre-vworld`는 ADR-046으로 대체됐다.

> **상태**: 원본은 GitHub digitie/maplibre-vworld-react 별도 저장소이며 Linux 격리 clone에서 검증한다.
> Pinvi는 npm 발행 없이 공유 `apps/web/vendor/*.tgz` vendored tarball을 `file:`로
> 핀한다. 본 문서는 (a) Pinvi에서 어떻게 사용할지, (b) 어떤 기능이 부족해서
> 라이브러리에 보강해야 할지 정리.

## 1. 라이브러리 식별자

| 항목          | 값                                                   |
| ------------- | ---------------------------------------------------- |
| 저장소        | `maplibre-vworld-react`                              |
| Web 패키지    | `vworld-map-web`                                     |
| 공통 패키지   | `vworld-map-core`                                    |
| Mobile 패키지 | `vworld-map-rn`                                      |
| 의존 (peer)   | `react`, `react-dom`, `maplibre-gl`, `zod@^4.4.3`    |
| 라이선스      | GPL-3.0-only                                         |
| 빌드 산출     | 각 package tarball을 Pinvi `apps/web/vendor/`에 보관 |

설치 (Pinvi `apps/web/package.json`):

```json
{
  "dependencies": {
    "vworld-map-core": "file:vendor/vworld-map-core-1.0.1.tgz",
    "vworld-map-web": "file:vendor/vworld-map-web-1.0.4.tgz",
    "maplibre-gl": "6.17.0",
    "zod": "4.6.7"
  }
}
```

### 1.1 vendored tarball 갱신 절차

2026-11-11 통합 기준은 immutable GitHub source9a7a348b02d61969b394c681b024d5851eef836b의 core1.0.1/web1.0.3/RN1.0.1이다. 2026-11-17부터 source는 79b70997de8dd4a6bcc9630233f14f273cb27991이고 web 1.0.4·RN 1.0.2다(core 1.0.1 bytes 불변). 원본 담당이 Linux 격리 clone에서 build/type/lint/tests 후 pack한다. GPL LICENSE/NOTICE·실제src·tsconfig를 동봉하고 원장의 SHA512를 확인한다. 기존 golden core1.0.0 bytes는 덮어쓰거나 같은 정식 버전으로 재발행하지 않는다. 같은 버전 후보 재pack은 미릴리스 통합 단계에만 허용하며 최종 freeze 때 단일 파일로 정산한다.

소비자는 전달받은 동일3종 tgz를 apps/web/vendor에 복사한다. 웹의 spec은 file:vendor/..., 모바일은 file:../web/vendor/...이다. root core direct spec과 $vworld-map-core override도 동일 물리 파일로 맞춰 미공개 core의 registry pull을 막는다. 각 원장은 실제 file 참조·버전·SHA512를 기록한다. 다른 공통 패키지 entry는 해당 tarball까지 함께 갱신할 때만 변경한다.

manifest와 원장 갱신 뒤 frontend cwd에서 명시 설치하여 같은 버전 후보의 이전 integrity가 lock에 남지 않게 한다. 다음은 웹 명령이다.

```bash
npx --yes npm@12.0.1 install vworld-map-core@file:apps/web/vendor/vworld-map-core-1.0.1.tgz
cd apps/web
npx --yes npm@12.0.1 install vworld-map-web@file:vendor/vworld-map-web-1.0.4.tgz
cd ../..
node scripts/check-lockfile-integrity.mjs
npx --yes npm@12.0.1 ci --no-audit --no-fund
```

root override를 적용한 core는 루트에서 고유 파일을 명시한다. 같은 대상을 workspace CLI에도 명시하면 npm12가 root file 경로를 중복해석하는 ENOENT가 생길 수 있다. lock을 삭제하거나 force/legacy-peer-deps를 사용하지 않는다. 공통 guard로 manifest·실제tgz·lock·canonical 원장을 대조하고 빈 빌드 디렉터리에서 다시 검증한다. 모바일도 RN/core/web의 public package와 원장을 함께 맞춘다. Android/iOS export·Expo web SSR·N150 브라우저 검사와 네이티브 실기기 검증은 결과를 구분해 보고한다.

peer dependency(`maplibre-gl`, `@maplibre/maplibre-react-native` 등)의 요구 범위가
바뀌었으면 Pinvi `apps/web`·`apps/mobile`의 `package.json`도 함께 올리고, `npm run
typecheck`로 breaking change(예: named/default export 전환)를 잡는다. 지도는 시각적
핵심 기능이므로 로컬 게이트 통과 후 **N150 e2e(`test:e2e:map` 포함)까지 통과한 뒤 머지**한다.

web tarball만 바뀌어도 위 명시 file 설치로 lock을 갱신한다. integrity를 손으로 바꾸거나 다른 패키지의 해시를 덮어쓰지 않는다. 최종 후보는 빈 빌드 디렉터리에서 재검증한다.

갱신 이력:

- 2026-11-17 — `vworld-map-web` 1.0.3 → 1.0.4(upstream #33, main `38efb4b5`). `vworld://` 타일 handler가
  `URL.protocol` setter로 스킴을 바꿔 Firefox·Safari에서 `vworld://`를 그대로 fetch하던 결함(PC 바탕지도 누락)을 문자열
  치환으로 고쳤다. tarball은 main push Marker CI artifact `marker-ci-38efb4b5…`의 pack(sha256 `aa6a24de…`, PR 실행과 byte
  동일)이고, 같은 실행의 core 1.0.1 pack은 vendored core와 byte 동일하다. Pinvi 임시 override
  `apps/web/lib/vworldTileProtocol.ts`(#749)는 지웠고 `tests/vworldTileScheme.test.ts`가 vendored 판의 스킴 처리를 지킨다.
  같은 날 `vworld-map-rn` 1.0.1 → 1.0.2(upstream #34, main `79b70997`)도 vendor했다. web과 대조해 `fitBounds`의 `paddingPx`
  전달(숫자 또는 면별), `Marker` `anchor`·`offset`, `PlaceMarker`·`Popup` bottom 앵커, 선택 `mapStyle`을 고쳤다. 모두 추가만이라
  `VWorldMap.native.tsx`의 사용은 그대로다. 세 tgz는 `79b70997` main push Marker CI artifact의 pack이다.
- 2026-11-02 — `vworld-map-web`만 upstream `main` `fb75475`로 갱신(core 불변). 포함:
  #29 첫 묶음 마커 누락 수정(`ClusterLayer`가 일회성 `load`를 다시 기다리다 첫 마커를 놓쳤다 —
  prod trip 지도에서 사용자가 지도를 한 번 움직이기 전까지 POI 핀이 0개였다), #28 VWorld 제공영역
  밖 타일 XML 응답을 정상 fallback으로 처리, #27 클릭 가능한 마커의 키보드 포커스·Enter/Space.
  같은 PR에서 maplibre worker 정적 서빙(`scripts/copy-maplibre-worker.mjs` + `setWorkerUrl`)도
  고쳤다 — webpack 빌드가 maplibre 6의 worker URL을 `file://`로 굳혀 콘솔에 "Worker failed to
  load"가 남았다(지금은 raster+HTML 마커만 써서 화면 영향은 없지만 GeoJSON/벡터 source는 그
  상태에서 그려지지 않는다).

## 2. 정책 (Kakao 대비 변경점)

| 항목             | Kakao Maps SDK (이전)                     | `vworld-map-web` (v2)                                                                                                  |
| ---------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 엔진             | Kakao Maps JavaScript SDK                 | MapLibre GL JS (WebGL GPU)                                                                                             |
| 데이터           | Kakao 지도 타일                           | VWorld WMTS (국토부)                                                                                                   |
| 캐싱             | 약관상 오프라인 캐싱 금지                 | 표준 HTTP 캐싱 가능 (VWorld TOS 별도 확인)                                                                             |
| SDK 키           | `NEXT_PUBLIC_KAKAO_MAP_APP_KEY`           | Web: `NEXT_PUBLIC_VWORLD_API_KEY`, Mobile: server-issued token                                                         |
| 도메인 제한      | Kakao 콘솔 origin 화이트리스트            | Web은 VWorld 개발자 센터 도메인 등록, Mobile은 Pinvi API 발급/프록시 정책                                              |
| 선언형 API       | 명령형 `map.panTo()` 등 혼용              | **순수 선언형 (props만)**                                                                                              |
| 좌표 순서        | `kakao.maps.LatLng(lat, lng)` 어댑터 필요 | `[lng, lat]` (GeoJSON 순서) — Pinvi 표준과 일치                                                                        |
| 마커             | `MapMarker` (이미지 src)                  | React Portal 컴포넌트 직접 주입                                                                                        |
| 클러스터링       | supercluster 별도 구현                    | `ClusterLayer` 내장 (KDBush)                                                                                           |
| Polygon/Route    | 별도 구현                                 | `PolygonArea`, `RouteLine` 내장                                                                                        |
| 16색 팔레트 매핑 | Pinvi가 직접 구현                         | Pinvi가 직접 구현 (이전 `PINVI_MARKER_PALETTE` / `PinviFeatureLayer` 라이브러리에서 제거됨 — generic primitive만 제공) |
| Local 검색       | Kakao Local API (server)                  | **없음** — Pinvi `/search` 라이브러리 경유                                                                             |
| 경로 안내        | Kakao 모빌리티 길찾기                     | **없음** — Sprint 6 OR-Tools 직선 거리 또는 라이브러리 경유                                                            |

핵심 이득:

- 좌표 순서 일관 (`(lng, lat)` 전체 stack)
- 선언형 — `useEffect`로 명령형 호출 불필요
- Maki 아이콘 + 클러스터링 + Polygon/RouteLine generic primitive 제공 — Pinvi 도메인(16색 팔레트, Place/Price/Weather 매핑)은 `apps/web/lib`에서 어댑터로 구성
- VWorld는 국토부 공식 — provider 위탁자 명시 간소화 (국내)
- 오프라인 캐싱 제한 없음 (PWA v2 후보 활성화)

## 3. VWorld API 키 / 도메인

### 3.1 발급

- VWorld 개발자 센터 (`www.vworld.kr`)에서 API Key 발급
- **허용 도메인** 등록 필수 — 누락 시 403 / CORS 에러
- Pinvi 환경별:
  - 로컬: `http://localhost:12805`, `http://127.0.0.1:12805`
  - Docker smoke: `http://127.0.0.1:12805`
  - 운영: `https://pinvi.example.com`

### 3.2 환경변수 / 앱 설정

| 설정                                      | 위치                         | 비고                                                                        |
| ----------------------------------------- | ---------------------------- | --------------------------------------------------------------------------- |
| `NEXT_PUBLIC_VWORLD_API_KEY`              | `apps/web` (빌드 타임 embed) | 브라우저 노출 가능 (도메인 화이트리스트로 보호)                             |
| `PINVI_VWORLD_API_KEY`                    | `apps/api` (선택)            | 모바일 token/proxy 발급 또는 백엔드 VWorld 조회가 필요할 때만 서버에서 사용 |
| `PINVI_VWORLD_PROXY_PATH`                 | `apps/web`                   | 사내망 / 보안 정책으로 직접 호출 막힐 때 reverse proxy 경로 (옵션)          |
| `EXPO_PUBLIC_PINVI_API_URL`               | `apps/mobile`                | 모바일 앱이 Pinvi API를 찾기 위한 public base URL                           |
| `app.json` `extra.pinvi.vworld.tokenPath` | `apps/mobile`                | VWorld key가 아니라 Pinvi API의 server-issued token endpoint                |

키 정규화: `<VWorldMap apiKey={...}>`은 입력의 공백/개행 자동 제거 + URL-encode.
복사·붙여넣기 사고 회피.

모바일(ADR-043)은 `EXPO_PUBLIC_VWORLD_API_KEY`를 사용하지 않는다. native 앱은 웹 origin
화이트리스트 보호를 그대로 적용하기 어렵기 때문에, 앱 설정에는 서버 발급 endpoint
(`GET /mobile/vworld/token`)만 두고 Pinvi API가 키를 발급한다. 모바일 지도 엔진은
ADR-044로 `vworld-map-rn`(vendored tarball)으로 확정됐다.

> **모바일 키 런타임 정책 (ADR-045)**: 현 단계(Dev Client + 내부 테스트)는 인증된
> 클라이언트에 raw `PINVI_VWORLD_API_KEY`를 발급하는 **인터림 운영 제한**이다. 응답의
> `ttl_seconds`는 클라이언트 refetch 힌트일 뿐 서버 강제 만료가 아니다. 발급은 인증 게이트 +
> 구조화 감사 로그(`mobile.vworld_token_issued`, 키 원본은 미로깅)로 추적한다. **공개
> 배포(앱스토어/플레이스토어) 전 하드 게이트**로 (A) Pinvi 서명 opaque 단기 token 또는
> (B) tile proxy로 대체한다 — ADR-045(`docs/architecture/mobile-vworld-key-runtime-policy.md`).

### 3.3 키 redact

`vworld-map-web`이 `redactVWorldUrl(url)` 헬퍼를 export. URL에서 키 segment를 `***`로
마스킹. `string | undefined` 모두 입력 가능 (overload — undefined 입력 시
undefined 반환). Sentry / Loki / structlog에 자동 적용:

```ts
import { redactVWorldUrl } from 'vworld-map-web';

const redacted = redactVWorldUrl(error.url);
// "https://api.vworld.kr/req/wmts/.../tile.png?key=***"

// undefined 안전 — 별도 가드 불필요
const maybe = redactVWorldUrl(maybeUndefinedUrl); // string | undefined

Sentry.captureException(error, { tags: { url: redacted } });
```

> 이전 `redactVWorldTileUrl` 별칭은 제거됨 — `redactVWorldUrl`로 통합.

## 4. Pinvi 사용 패턴

### 4.1 Next.js App Router 통합

```tsx
// apps/web/components/map/vworldPrimitives.tsx
'use client';
import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { VWorldMapViewProps } from 'vworld-map-web';

const VWorldMap = dynamic(() => import('vworld-map-web').then((m) => m.VWorldMapView), {
  ssr: false,
  loading: () => <MapLoadingSkeleton />,
}) as ComponentType<VWorldMapViewProps>;

const PlaceMarker = dynamic(() => import('vworld-map-web').then((m) => m.PlaceMarker), {
  ssr: false,
});
```

```tsx
// apps/web/components/map/MapView.tsx
import type { MapLibreEvent } from '@/components/map/vworldPrimitives';

export function MapView({ initialCenter, pois }: Props) {
  // `center` 는 필수 prop — 기본값(서울) 없음. 미정 시 caller에서 결정.
  return (
    <VWorldMap
      apiKey={process.env.NEXT_PUBLIC_VWORLD_API_KEY!}
      layerType="Base"
      center={initialCenter}
      zoom={14}
      onClick={(e) => handleMapClick(e.lngLat)} // raw MapMouseEvent
      onError={(e) => trackMapError(e)} // raw MapLibre error
      onMoveEnd={(e: MapLibreEvent) => setBounds(e.target.getBounds())}
      animateCameraChanges
    >
      {pois.map((poi) => (
        <PlaceMarker
          key={poi.id}
          lngLat={[poi.feature_snapshot.coord.longitude, poi.feature_snapshot.coord.latitude]}
          title={poi.feature_snapshot.name}
          color={MARKER_PALETTE[poi.feature_snapshot.marker_color].hex}
        />
      ))}
    </VWorldMap>
  );
}
```

> **변경 요약** (이전 API → 새 API)
>
> - `onMapClick` → `onClick`, `onMapLoad` → `onLoad`, `onMapError` → `onError`, `onMapContextMenu` → `onContextMenu`
> - `onViewportChange` 제거 → 필요한 시점별로 `onMoveEnd` / `onZoomEnd` / `onIdle` (각각 raw `MapLibreEvent`) 분리
> - `showNavigationControl` / `showGeolocateControl` / `showScaleControl` → `navigation` / `geolocate` / `scale`
> - `tileErrorThreshold` prop 제거 — 타일 에러 카운트는 Pinvi가 직접 (`onError` 누적) 관리
> - `center` 가 필수 prop (기본값 서울 좌표 제거됨)
> - 콜백에 전달되는 인자가 wrapper 타입(`VWorldMapErrorInfo` / `VWorldMapContextMenuInfo` / `VWorldViewportInfo`)이 아니라 **raw MapLibre 이벤트** 그대로

### 4.2 viewport 변경 → feature fetch

`onMoveEnd` / `onZoomEnd` / `onIdle` 는 모두 raw `MapLibreEvent` 를 전달.
viewport 정보는 `e.target.getBounds()` / `getZoom()` 등으로 직접 추출.

```tsx
<VWorldMap
  onMoveEnd={(e) => {
    const bounds = e.target.getBounds();   // maplibregl.LngLatBounds
    setBounds({
      sw: bounds.getSouthWest().toArray(), // [lng, lat]
      ne: bounds.getNorthEast().toArray(),
    });
  }}
  onZoomEnd={(e) => setZoom(e.target.getZoom())}
>
```

`setBounds`가 TanStack Query 키 invalidate → `/features/in-bounds` 호출.
debounce 250ms + AbortController 는 Pinvi 측에서 (라이브러리는 raw 이벤트만).

### 4.3 클러스터링

```tsx
import { ClusterLayer } from 'vworld-map-web';

<VWorldMap ...>
  <ClusterLayer
    points={features.map((f) => ({
      id: f.feature_id,
      lngLat: [f.coord.longitude, f.coord.latitude],
      kind: f.kind,
    }))}
    radius={50}
    maxZoom={16}
    renderMarker={(point) => (
      <PlaceMarker
        lngLat={point.lngLat}
        color={MARKER_PALETTE[point.marker_color].hex}
        icon={point.maki_icon}
      />
    )}
  />
</VWorldMap>
```

라이브러리가 viewport culling + KDBush. 10만 건 즉시 병합. (이전 이름
`MarkerClusterer` → `ClusterLayer` 로 변경됨.)

### 4.4 Polygon (area feature)

```tsx
import { PolygonArea } from 'vworld-map-web';

<VWorldMap ...>
  <PolygonArea
    id="national-park-bukhansan"
    data={areaFeature.geom}              // GeoJSON Polygon
    fillColor="rgba(67, 160, 71, 0.4)"   // P-05 초록 with alpha
    outlineColor="#43A047"
    onClick={() => selectArea(feature)}
  />
</VWorldMap>
```

### 4.5 RouteLine (route feature)

```tsx
import { RouteLine } from 'vworld-map-web';

<VWorldMap ...>
  <RouteLine
    id={`route-${trail.feature_id}`}
    coordinates={trail.geom.coordinates}  // [lng, lat][] — GeoJSON LineString coords
    color="#00897B"                       // P-06 청록
    width={4}                              // prev `lineWidth`
    dashArray={[4, 4]}                     // prev `lineDasharray`
    onClick={() => selectTrail(trail)}
  />
</VWorldMap>
```

> `data` prop은 제거됨 — `coordinates: [lng, lat][]` 만 받음. GeoJSON
> LineString 그대로 넣고 싶다면 `.coordinates` 만 추출.

### 4.6 transformRequest 프록시

사내망 / Cloudflare Tunnel 경유 시:

```tsx
<VWorldMap
  apiKey={API_KEY}
  transformRequest={(url, resourceType) => {
    if (url.includes('api.vworld.kr')) {
      return {
        url: url.replace('https://api.vworld.kr', '/api/vworld-proxy'),
      };
    }
    return { url };
  }}
/>
```

운영 환경에서 VWorld 도메인 화이트리스트 등록 어려울 때 활용. 백엔드에 reverse
proxy endpoint (`/api/vworld-proxy`) 추가 필요 (Sprint 4 결정).

## 5. 16색 팔레트 + Maki 매핑

`docs/design/marker-palette.md`의 P-01~P-16과 라이브러리 마커 컴포넌트 연결.
라이브러리는 generic primitive만 export — Pinvi 팔레트(`PINVI_MARKER_PALETTE`
/ `PINVI_CATEGORY_MARKERS` / `resolvePinviMarkerStyle`)와 도메인 wrapper
(`PinviFeatureLayer`)는 **`apps/web/lib`에서 직접 구현**한다.

```ts
// apps/web/lib/markerAdapter.ts
import { MARKER_PALETTE } from '@pinvi/design-tokens';
import { MakiMarker, PriceMarker, WeatherMarker } from 'vworld-map-web';

export function renderPoiMarker(poi: Poi) {
  const palette = MARKER_PALETTE[poi.custom_marker_color ?? poi.feature_snapshot.marker_color];
  const lngLat: [number, number] = [
    poi.feature_snapshot.coord.longitude,
    poi.feature_snapshot.coord.latitude,
  ];

  switch (poi.feature_snapshot.kind) {
    case 'price':
      return <PriceMarker lngLat={lngLat} price={poi.feature_snapshot.price_value} color={palette.hex} />;
    case 'weather':
      return <WeatherMarker lngLat={lngLat} icon={poi.feature_snapshot.weather_icon} color={palette.hex} />;
    case 'place':
    case 'event':
    default:
      return (
        <MakiMarker
          lngLat={lngLat}
          icon={poi.custom_marker_icon ?? poi.feature_snapshot.marker_icon ?? 'marker'}
          color={palette.hex}
          size="medium"
        />
      );
  }
}
```

> `MakiMarker` props 변경 — 이전 `iconName` / `fallbackIcon` 두 prop이
> `icon: string` 하나로 통합. fallback이 필요하면 caller에서 `??` 로 결정.

## 6. 라이브러리 측 보강 필요 항목 (Pinvi가 요청할 PR)

> **카탈로그는 라이브러리 저장소가 source of truth**: 현재는 `maplibre-vworld-react`
> 저장소의 package source와 consumer catalog가 기준이다. 아래 `maplibre-vworld-js`
> PR #37/#46 메모는 ADR-015 시점의 역사적 sync 결과로 보존한다.
> 가 §1 (라이브러리 PR 대상 10항목) + §2 (소비자 전용 - 라이브러리 거부 항목)을
> 박는다. 본 §6 / §6.1~§6.11은 Pinvi가 실제 사용하며 마주친 부족 기능의
> snapshot 메모로만 유지. 분류 / 상태의 단일 진실은 라이브러리 doc.
>
> **v0.1.0 게이트** (Sprint 4 종료 시): 라이브러리 카탈로그 §1의 "PR 필요" 항목이
> 모두 머지된 후에만 v0.1.0 tag (`docs/sprints/SPRINT-4.md` §5).
> 2026-06-05 기준 `maplibre-vworld-js` PR #37(구현) + PR #46(카탈로그 정합화,
> merge `f1dd74b9`)가 머지되어 라이브러리 선행 PR 조건은 완료다.
>
> **Pinvi 전용 항목**: 라이브러리 카탈로그 §2 참고. 본 저장소가 직접 구현
> (`apps/web/lib/markerPalette.ts` 등). 라이브러리에 박지 않는다.

다음 표는 Pinvi가 사용하는 공통 기능 snapshot이다. 사용 중 추가 부족 기능이
발견되면 `maplibre-vworld-react` 저장소에 PR 또는 이슈로 제출한다(ADR-005 mirror:
Pinvi에 wrapper 만들지 않고 라이브러리에 보강).

### 6.1 viewport 이벤트

| 기능                                          | 사용처                                             | 현재 상태                                                 |
| --------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------- |
| `onMoveEnd` / `onZoomEnd` / `onIdle` callback | viewport feature fetch trigger / cluster_unit 결정 | ✅ 제공 (raw `MapLibreEvent`)                             |
| viewport state subscription                   | TanStack Query invalidation                        | ✅ `useMapSelector(selector)` 로 zoom/bounds 등 구독 가능 |

debounce는 Pinvi 측에서 (250ms + AbortController).

### 6.2 사용자 위치

| 기능                                       | 사용처                           | 현재 상태                                             |
| ------------------------------------------ | -------------------------------- | ----------------------------------------------------- |
| `<UserLocationMarker lngLat accuracy_m />` | `useUserLocation` hook 결과 표시 | ✅ 제공 (`PulsingMarker` 합성)                        |
| `flyToUserLocation` prop pattern           | "내 위치로 이동" 버튼            | ✅ 선언형 `center` prop 변경 또는 `flyToOptions` 사용 |

### 6.3 우클릭 메뉴

| 기능                                     | 사용처                                 | 현재 상태                           |
| ---------------------------------------- | -------------------------------------- | ----------------------------------- |
| `onContextMenu(e)` 지도 우클릭           | 우클릭 메뉴 (계획 추가/주변/날씨/요청) | ✅ 제공 (raw `MapMouseEvent`)       |
| `<MakiMarker onContextMenu>` 마커 우클릭 | 마커 색/아이콘 변경 메뉴               | ✅ `MarkerProps.onContextMenu` 상속 |

### 6.4 Place / Price / Weather 마커 props 확장

| 컴포넌트        | 현재 처리                                                 | 비고                                        |
| --------------- | --------------------------------------------------------- | ------------------------------------------- |
| `PlaceMarker`   | ✅ `title`, `description`, `category`, `photoUrl`, `link` | marker card / popup                         |
| `PriceMarker`   | ✅ `price`, `PriceItem[]`, `currency`, LOD                | 유종/단위 label은 Pinvi 데이터 매핑         |
| `WeatherMarker` | ✅ `temperature`, `condition`, `hourlyForecast`           | KMA condition/강수확률은 Pinvi에서 매핑     |
| `EventMarker`   | ✅ 라이브러리 예제                                        | API 컴포넌트가 아니라 consumer wrapper 예제 |
| `NoticeMarker`  | ✅ 라이브러리 예제                                        | API 컴포넌트가 아니라 consumer wrapper 예제 |

### 6.5 Tooltip / Popup

| 기능                                | 비고                                                    |
| ----------------------------------- | ------------------------------------------------------- |
| 마커 hover tooltip                  | ✅ `Marker`의 `title` / `description` / `imageUrl` prop |
| 마커 click popup                    | `Popup` 컴포넌트 제공 (이전 `MapPopup` 에서 이름 변경)  |
| 양방향 연동 — 패널 ↔ 마커 selection | ✅ `selected` / `highlighted` prop으로 강조             |

### 6.6 카메라 / 애니메이션 제어

| 기능                                                       | 비고               |
| ---------------------------------------------------------- | ------------------ |
| `cameraTarget` prop — `{center, zoom, bearing, pitch}`     | ✅ 선언형 flyTo    |
| `cameraTransition` prop — `instant` / `smooth` / `flyOver` | ✅ 애니메이션 종류 |
| `bbox` prop — `fitBounds` 등가                             | ✅ viewport reset  |

### 6.7 거리 / 측정

| 기능                         | 비고                                        |
| ---------------------------- | ------------------------------------------- |
| `<MeasureLine points={...}>` | ✅ 사용자 측정 도구                         |
| `haversine(a, b)` utility    | ✅ 라이브러리 export — 클라이언트 직선 거리 |

### 6.8 좌표 / 검증

| 기능                | 비고                                                                                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LngLatSchema` zod  | 이미 export — Pinvi `packages/schemas`에서 import                                                                                                                                                                           |
| 한국 좌표 범위 검증 | `makeBoundedLngLatSchema([124, 132], [33, 43])` factory 로 직접 생성 (이전 `KoreaLngLatSchema` / `KoreaBoundsSchema` / `KOREA_LNG_RANGE` / `KOREA_LAT_RANGE` 상수는 라이브러리에서 제거됨 — Pinvi 측에서 1회 생성해 재사용) |
| `BBoxSchema`        | viewport bounds 검증                                                                                                                                                                                                        |
| Point 스키마 확장   | `PointSchema` (이전 `BasePointDataSchema`) / `extendPointSchema` (이전 `createPointDataSchema`) — Pinvi POI 스키마 정의에 활용                                                                                              |

### 6.9 SSR / hydration

| 기능                         | 비고                                                            |
| ---------------------------- | --------------------------------------------------------------- |
| `loadingSkeleton` ✓          | 이미 있음                                                       |
| `fallback` ✓                 | 이미 있음                                                       |
| Server Component import 차단 | 빌드 시 에러 (현재 dynamic import로 회피 — `'use client'` 강제) |

### 6.10 PWA / 오프라인

v2 후보. VWorld TOS 확인 후 라이브러리에 PWA 가이드 추가:

- Service Worker `NetworkOnly` 강제 (캐싱 정책)
- IndexedDB 타일 캐시 (TOS 허용 시)
- 오프라인 fallback layer

### 6.11 Pinvi 도메인에 특화된 hook / 컴포넌트

라이브러리는 generic primitive(`VWorldMapView` / `MakiMarker` / `ClusterLayer` /
`Popup` / `PolygonArea` / `RouteLine`)만 export. **Pinvi 도메인 wrapper
(`PinviFeatureLayer`)와 팔레트 상수(`PINVI_MARKER_PALETTE` /
`PINVI_CATEGORY_MARKERS` / `resolvePinviMarkerStyle`)는 라이브러리에서
제거되었으므로 `apps/web/lib`에서 직접 구현**한다.

라이브러리가 제공하는 hook:

| Hook                       | 반환                            | 용도                                                                  |
| -------------------------- | ------------------------------- | --------------------------------------------------------------------- |
| `useMap()`                 | `MapLibreMap \| null` 직접 반환 | 명령형 fallback (대부분 props로 충분, 마지막 수단)                    |
| `useMapLoaded()`           | `boolean`                       | style/타일 로드 완료 시점 — 마커 mount 조건                           |
| `useMapSelector(selector)` | selector 결과                   | zoom/bounds 등 derived state subscription (useSyncExternalStore 기반) |
| `useEvent(handler)`        | stable callback                 | 리렌더 안 타는 이벤트 핸들러                                          |

이전 `useMapContext()` 는 제거, `useMap()` 시그니처가 `{ map, semanticZoomThreshold }`
객체가 아닌 `MapLibreMap | null` 직접 반환으로 바뀜.

저레벨 store 접근이 필요한 경우 `MapStore` / `MapStoreSnapshot` / `MapStoreContext`
export 도 사용 가능 (DevTools, custom selector 등).

```ts
// apps/web/lib/featureLayer.ts — Pinvi가 직접 구현 (라이브러리는 generic primitive만 제공)
import { useFeaturesInBounds } from '@pinvi/api-client';
import { useMapSelector } from 'vworld-map-web';

export function useFeatureMarkers(kinds: FeatureKind[]) {
  const bounds = useMapSelector((s) => s.bounds);
  const zoom = useMapSelector((s) => s.zoom);
  const { data } = useFeaturesInBounds({ bounds, zoom, kinds });
  return (
    data?.items.map((item) => ({
      id: item.feature_id,
      lngLat: [item.coord.longitude, item.coord.latitude],
      marker_color: item.marker_color,
      maki_icon: item.marker_icon,
      kind: item.kind,
    })) ?? []
  );
}
```

## 7. CORS / 403 대응

VWorld 403 / CORS 시 점검:

1. **VWorld 개발자 센터 도메인 등록**: 정확한 origin
   (`http://localhost:12805`, `https://pinvi.example.com` 등)
2. **transformRequest 프록시**: 사내망 / 추가 정책 필요 시
3. **CSP에 VWorld 도메인 허용**: `connect-src 'self' https://api.vworld.kr`

## 8. 보안

### 8.1 키 노출 정책

- `NEXT_PUBLIC_VWORLD_API_KEY`는 브라우저 노출 가능 (origin 화이트리스트로 보호)
- 로그 / Sentry / Loki에는 `redactVWorldUrl()` 자동 적용 (정규식 `key=[\w-]+`)
- `app.api_call_log`에는 키 제외 (URL은 redacted)

### 8.2 도메인 제한 회피 금지

- 라이브러리가 임의 host 요청 가능하므로 키 도용 위험
- VWorld 콘솔에서 운영(`https://pinvi.example.com`) / staging / 로컬 외
  origin 추가 금지
- 운영 도메인 변경 시 반드시 콘솔 업데이트

## 9. 일 호출 한도 / Rate limit

VWorld 무료 티어:

- 일 N건 (콘솔에서 확인 — 정확한 수치는 시점별 변경)
- 초과 시 403 + admin alert

Pinvi 클라이언트 정책:

- viewport debounce 250ms + AbortController 취소
- 동일 bounding box + zoom 1분 캐시 (TanStack Query)
- 좌표 정밀도 6자리 (~10cm)로 캐시 키 안정성

## 10. v1 → v2 변경 매핑

| v1 자산                                             | v2 처리                                                                 |
| --------------------------------------------------- | ----------------------------------------------------------------------- |
| `react-kakao-maps-sdk` 의존                         | 제거 → `vworld-map-web` 추가                                            |
| `KAKAO_REST_API_KEY` 백엔드 사용                    | 제거 (Local 검색은 라이브러리 경유)                                     |
| `NEXT_PUBLIC_KAKAO_MAP_APP_KEY`                     | `NEXT_PUBLIC_VWORLD_API_KEY`                                            |
| `apps/web/lib/coordAdapter.ts` (Kakao lat-lng 변환) | 제거 (VWorld는 `(lng, lat)`)                                            |
| `apps/web/lib/kakao.ts` SDK 로드                    | 제거                                                                    |
| `apps/web/scripts/sync-maki-icons.mjs`              | 유지 — 라이브러리는 Maki 외부 의존 — Pinvi self-host                    |
| 백엔드 `apps/api/app/services/kakao_local.py`       | **`/search` 구현 변경** — 라이브러리 (`kor-travel-map`의 `search`) 경유 |
| `docs/integrations/kakao-map.md`                    | 폐기 → 본 문서                                                          |

## 11. 작업 체크리스트 (AI agent)

지도 관련 PR 시:

- [x] `vworld-map-web` / `vworld-map-core` vendored tarball pin 확인 / 갱신 (T-201:
      Web package `apps/web/vendor/vworld-map-web-1.0.0.tgz`, shared core
      `apps/mobile/vendor/vworld-map-core-1.0.0.tgz`)
- [x] `apps/web/components/map/*` 컴포넌트 라이브러리 사용 (T-074:
      `MapView` shell)
- [ ] Kakao SDK / `KAKAO_*` 환경변수 잔존 X (`rg "kakao" apps/web` 검사)
- [ ] `(lng, lat)` 좌표 순서 일관 (어댑터 불필요)
- [ ] `NEXT_PUBLIC_VWORLD_API_KEY` `.env.example`에 등록
- [ ] CSP에 `https://api.vworld.kr` 허용
- [ ] VWorld 콘솔 도메인 등록 확인 (개발 / staging / 운영)
- [ ] Sentry / Loki에 `redactVWorldUrl` 자동 적용
- [ ] 라이브러리에 부족한 기능 발견 시 — Pinvi에 wrapper 만들지 않고
      `maplibre-vworld-react` 저장소에 issue + PR (ADR-005 mirror)
- [ ] 본 문서 §6 보강 필요 항목 표 갱신

### 11.1 T-063 consumer sync 결과

- [x] `maplibre-vworld-js` PR #37 — T-033~T-037 소비자 공통 기능 구현 완료.
- [x] `maplibre-vworld-js` PR #46 — `docs/consumer-feature-catalog.md` source of
      truth 정합화, `build-and-test` green, merge `f1dd74b9`.
- [x] Pinvi §6 snapshot을 라이브러리 카탈로그의 현재 상태와 동기화.
- [x] Pinvi frontend PR-C에서 `apps/web/package.json`에 `maplibre-vworld`
      GitHub archive tarball URL을 pin하고 lockfile을 갱신.
- [x] Pinvi frontend PR-C에서 `apps/web/components/map/*` 실제 import / e2e 검증.
      T-074에서 `/trips/map-shell`을 추가하고 Windows Playwright smoke로
      `/features/in-bounds` / kor-travel-map API `12701` 미호출을 확인했다.

> T-074 메모: `maplibre-vworld` dist의 development JSX runtime은 Next dev 브라우저
> chunk에서 `require("react")`를 호출한다. Pinvi는 production build가 정상인 것을
> 확인했고, dev/e2e에서는 `MapView`의 좁은 React require shim으로 보완했다. 라이브러리
> 패키징 후속 PR이 머지되면 shim 제거 후보.

### 11.2 T-201 Web `vworld-map-web` 전환 결과

- [x] `apps/web/package.json`에서 `maplibre-vworld` / `maplibre-vworld-js` 의존성을 제거.
- [x] `apps/web/vendor/vworld-map-web-1.0.0.tgz`를 Web package `file:` 의존으로 추가하고,
      `vworld-map-core`는 기존 `apps/mobile/vendor/vworld-map-core-1.0.0.tgz` file spec을 공유.
- [x] `apps/web/components/map/vworldPrimitives.tsx`가 `vworld-map-web`의
      `VWorldMapView` / `ClusterLayer` / `MakiMarker` / `Popup` /
      `UserLocationMarker` / `MapContextMenu`를 lazy import한다.
- [x] `maplibre-vworld/style.css`와 T-074의 dev React `require` shim을 제거하고,
      MapLibre 기본 CSS(`maplibre-gl/dist/maplibre-gl.css`)만 import한다.

## 12. AI 에이전트 (Codex / Antigravity) 대응

라이브러리 본체는 `maplibre-vworld-react` 별 저장소가 소유한다. Pinvi에서
라이브러리 사용 / 보강 작업 시 다음 진입 문서 참조:

- 본 문서 (Pinvi 사용 패턴 + 보강 요청 카탈로그)
- `maplibre-vworld-react` 저장소의 agent guide / package README
- `packages/vworld-map-web` source (`VWorldMapView.web`, marker/layer primitive)
- `packages/vworld-map-core` source (좌표/스키마/공통 helper)

## 13. 관련 문서

- `docs/architecture/frontend.md` — Frontend 스택
- `docs/architecture/map-marker-design.md` — 16색 + maki 마커
- `docs/architecture/user-location.md` — 사용자 위치 + 마커
- `docs/api/features.md` — viewport / nearby endpoint
- `docs/design/marker-palette.md` — P-01~P-16
- `docs/decisions.md` ADR-015 (Kakao 폐기), ADR-046 (Web `vworld-map-web` 전환)

### 2026-11-06 #623 선택 마커 수정 동기화

- upstream [PR31](https://github.com/digitie/maplibre-vworld-react/pull/31)의 실제 병합9c46c57181d433c91f7e8837c4e4396204e9b583에서 강제 build/pack한 web1.0.2를 사용한다. root 위치 대신 내부 SVG/portal만 확대해 선택해도 좌표가 이동하지 않는다.
- web tarball SHA256: aaee266dddca63e1b68bb3cd2eeb0583b74153fa13511ab09cc30d0c3bc5fe02. 정확 리뷰/CI후보16f6e3e와 병합본 tree998f7ee2cbe39083d82ebf0f4a44bb904468f647 및 전체 tarball 바이트가 동일하다.
- 공유 core1.0.0은 기존 파일과 새 병합본 tarball SHA256 0b4c444667a1e25ec2dc2637cc4ef3dab183e4fd436ad2505b60c2f1fc3d3554가 같아 그대로 유지한다.
- upstream의 별도 Firefox PR30은 아직 OPEN이며 이번 동기화에는 포함하지 않았다.
