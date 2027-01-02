'use client';

/**
 * vworld-map-web 동적 import 공통 모듈.
 * SSR 비활성(ssr:false) — 지도 엔진은 브라우저에서만 로드.
 */

import 'maplibre-gl/dist/maplibre-gl.css';
import '@kor-travel/ui/map-engine.css';
import dynamic from 'next/dynamic';
import type { ComponentProps } from 'react';
import { useTravelerLayer } from '@/lib/useMapStyle';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';
import { MapStatusOverlay, mapStatusFallback, useMapBasemap } from '@kor-travel/ui/map-engine';
import type {
  ClusterLayerProps,
  MakiMarkerProps,
  MapContextMenuProps,
  MarkerProps,
  PinMarkerProps,
  PopupProps,
  RouteLineProps,
  UserLocationMarkerProps,
  VWorldMapErrorState,
  VWorldMapViewProps,
  WeatherMarkerProps,
} from 'vworld-map-web';

export type {
  ClusterPoint,
  ClusterPointFeature,
  MapLibreEvent,
  MapLibreMap,
  MapMouseEvent,
  WeatherCondition,
} from 'vworld-map-web';

/** 높이가 정해진 부모(데스크톱 여행 지도 열 등)는 `minHeightClassName`으로 고정 최소 높이를 푼다(#704). */
const DEFAULT_MAP_MIN_HEIGHT = 'min-h-[360px]';

/** 엔진 스타일 적재 마감(ms). 넘으면 `load-timeout` 안내로 바뀐다(타일 정지는 로딩 판의 지연 안내가 맡는다). */
export const MAP_LOAD_TIMEOUT_MS = 15_000;

/** 지도 로딩 판 — 공용 `MapStatusOverlay`(common ui map-engine, 20초 뒤 지연 안내). */
export function MapLoadingSkeleton({
  minHeightClassName = DEFAULT_MAP_MIN_HEIGHT,
}: { minHeightClassName?: string } = {}) {
  return (
    <div
      className={`relative h-full ${minHeightClassName} bg-surface-soft`}
      data-testid="vworld-map-loading"
    >
      <MapStatusOverlay state="loading" />
    </div>
  );
}

/**
 * 지도를 표시할 수 없을 때(키 없음·WebGL 미지원·시작 실패·스타일 실패·시간 초과) — 공용 `mapStatusFallback`.
 * 원본 오류·URL·키는 그리지 않는다. 감싼 칸은 초점을 받을 수 있어(다시 시도 뒤 초점 잇기) `tabIndex=-1`이다.
 */
export function MapFallback({
  state,
  minHeightClassName = DEFAULT_MAP_MIN_HEIGHT,
}: {
  state: VWorldMapErrorState;
  minHeightClassName?: string;
}) {
  return (
    <div
      role="region"
      aria-label="지도"
      tabIndex={-1}
      className={`relative h-full ${minHeightClassName} bg-surface-soft`}
      data-testid="vworld-map-fallback"
      data-fallback-reason={state.code}
    >
      {mapStatusFallback(state)}
    </div>
  );
}

/**
 * maplibre worker를 정적 파일에서 띄운다(`scripts/copy-maplibre-worker.mjs`가 `predev`/`prebuild`에서
 * `public/maplibre/`로 복사).
 *
 * maplibre 6 ESM은 worker URL을 `import.meta.url`에서 유도하는데, webpack 프로덕션 빌드가 그것을
 * 빌드 머신의 `file:///repo/...` 경로로 굳혀 worker URL이 빈 문자열이 된다("Worker failed to
 * load", 2026-11-02 prod e2e). raster 바탕지도와 HTML 마커는 worker 없이도 그려지지만 worker를
 * 쓰는 GeoJSON/벡터 source는 tile을 하나도 만들지 못한다(kor-travel-map admin 2026-09-18 실측).
 * 지도 인스턴스가 만들어지기 전에 한 번만 설정하면 되므로 지도 엔진을 불러오는 이 동적 import
 * 안에서 부른다 — 저장소에서 지도를 만드는 길은 `VWorldMap` 하나다.
 */
const MAPLIBRE_WORKER_URL = '/maplibre/maplibre-gl-worker.mjs';

const DynamicVWorldMap = dynamic<VWorldMapViewProps>(
  () =>
    Promise.all([import('maplibre-gl'), import('vworld-map-web')]).then(([maplibre, module]) => {
      // maplibre 기본값처럼 버전을 붙인다 — public 파일은 해시가 없어 프록시 캐시가 옛 worker를 줄 수 있다.
      maplibre.setWorkerUrl(`${MAPLIBRE_WORKER_URL}?v=${maplibre.getVersion()}`);
      return module.VWorldMapView;
    }),
  { ssr: false, loading: () => <MapLoadingSkeleton /> },
);

const DynamicClusterLayer = dynamic<ClusterLayerProps>(
  () => import('vworld-map-web').then((module) => module.ClusterLayer),
  { ssr: false },
);

const DynamicMakiMarker = dynamic<MakiMarkerProps>(
  () => import('vworld-map-web').then((module) => module.MakiMarker),
  { ssr: false },
);

const DynamicMarker = dynamic<MarkerProps>(
  () => import('vworld-map-web').then((module) => module.Marker),
  { ssr: false },
);

const DynamicAtZoom = dynamic(() => import('./AtZoom').then((module) => module.AtZoom), {
  ssr: false,
});

const DynamicHeritageZoneFit = dynamic(
  () => import('./HeritageZoneFit').then((module) => module.HeritageZoneFit),
  { ssr: false },
);

const DynamicPinMarker = dynamic<PinMarkerProps>(
  () => import('vworld-map-web').then((module) => module.PinMarker),
  { ssr: false },
);

const DynamicRouteLine = dynamic<RouteLineProps>(
  () => import('vworld-map-web').then((module) => module.RouteLine),
  { ssr: false },
);

const VWorldPopup = dynamic<PopupProps>(
  () => import('vworld-map-web').then((module) => module.Popup),
  { ssr: false },
);

/** 앱 컨트롤(z10)보다 선택 popup이 위에 오도록 애플리케이션 계층을 지정한다. */
export function Popup(props: PopupProps) {
  return (
    <VWorldPopup
      {...props}
      className={['pinvi-map-popup', props.className].filter(Boolean).join(' ')}
    />
  );
}

const DynamicUserLocationMarker = dynamic<UserLocationMarkerProps>(
  () => import('vworld-map-web').then((module) => module.UserLocationMarker),
  { ssr: false },
);

const DynamicWeatherMarker = dynamic<WeatherMarkerProps>(
  () => import('vworld-map-web').then((module) => module.WeatherMarker),
  { ssr: false },
);

const DynamicMapContextMenu = dynamic<MapContextMenuProps>(
  () => import('vworld-map-web').then((module) => module.MapContextMenu),
  { ssr: false },
);

/** 지도 하나. 실패·로딩 판과 스타일 적재 마감은 공용 기본값을 쓰고, 호출자가 준 값이 있으면 그것을 쓴다. */
export function VWorldMap({ traveler, ...props }: VWorldMapViewProps & { traveler?: boolean }) {
  return traveler ? <TravelerMap {...props} /> : <MapCanvas {...props} />;
}

function TravelerMap(props: VWorldMapViewProps) {
  const layerType = useTravelerLayer();
  const mobile = useMobileWebLayout();
  return (
    <MapCanvas
      {...props}
      layerType={layerType}
      navigation={mobile ? false : props.navigation}
      onLoad={(map) => {
        // 최초 적재 때만 닫고 이후 펼침 상태는 MapLibre가 관리한다.
        const attribution = map
          .getContainer()
          .querySelector('.maplibregl-ctrl-attrib.maplibregl-compact');
        attribution?.classList.remove('maplibregl-compact-show');
        attribution?.removeAttribute('open');
        props.onLoad?.(map);
      }}
    />
  );
}

function MapCanvas({
  errorFallback = defaultErrorFallback,
  loadTimeoutMs = MAP_LOAD_TIMEOUT_MS,
  loadingSkeleton = <MapLoadingSkeleton />,
  ...props
}: VWorldMapViewProps) {
  const { onBasemapStatus, notice } = useMapBasemap();
  return (
    <>
      <DynamicVWorldMap
        {...props}
        onBasemapStatus={props.onBasemapStatus ?? onBasemapStatus}
        errorFallback={errorFallback}
        loadTimeoutMs={loadTimeoutMs}
        loadingSkeleton={loadingSkeleton}
      />
      {props.onBasemapStatus ? null : notice}
    </>
  );
}

function defaultErrorFallback(state: VWorldMapErrorState) {
  return <MapFallback state={state} />;
}

export function ClusterLayer(props: ClusterLayerProps) {
  return <DynamicClusterLayer {...props} />;
}

export function MakiMarker(props: MakiMarkerProps) {
  return <DynamicMakiMarker {...props} />;
}

/** children을 그대로 그리는 기본 마커(원형 장소 마커처럼 모양을 앱이 정할 때). */
export function Marker(props: MarkerProps) {
  return <DynamicMarker {...props} />;
}

/** 국가유산 구역이 모두 보이게 지도를 옮긴다. 지도 안에서만 쓴다. */
export function HeritageZoneFit(props: ComponentProps<typeof DynamicHeritageZoneFit>) {
  return <DynamicHeritageZoneFit {...props} />;
}

/** 이만큼 확대했을 때만 그린다. 지도 안에서만 쓴다. */
export function AtZoom(props: ComponentProps<typeof DynamicAtZoom>) {
  return <DynamicAtZoom {...props} />;
}

export function RouteLine(props: RouteLineProps) {
  return <DynamicRouteLine {...props} />;
}

export function PinMarker(props: PinMarkerProps) {
  return <DynamicPinMarker {...props} />;
}

export function UserLocationMarker(props: UserLocationMarkerProps) {
  return <DynamicUserLocationMarker {...props} />;
}

export function WeatherMarker(props: WeatherMarkerProps) {
  return <DynamicWeatherMarker {...props} />;
}

export function MapContextMenu(props: MapContextMenuProps) {
  return <DynamicMapContextMenu {...props} />;
}
