import { useMapStyle } from '../lib/useMapStyle';
import { memo, useCallback, useLayoutEffect, useRef } from 'react';
import { samePoint } from '../lib/cameraBbox';
import { VWorldMapView } from './VWorldMap';
import type { PlatformMarkerItem, PlatformVWorldMapProps } from './VWorldMap.types';

function sameFuel(a: PlatformMarkerItem['fuel'], b: PlatformMarkerItem['fuel']) {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.brand?.code === b.brand?.code &&
    a.brand?.name === b.brand?.name &&
    a.brand?.logo === b.brand?.logo &&
    a.priceLines.length === b.priceLines.length &&
    a.priceLines.every((line, index) => line === b.priceLines[index])
  );
}

// 두 화면은 누른 마커의 id만 사용한다. 표시 속성과 순서가 같으면 네이티브 핀을 유지한다.
function sameMarker(a: PlatformMarkerItem, b: PlatformMarkerItem) {
  return (
    a === b ||
    (a.id === b.id &&
      samePoint(a.coordinate, b.coordinate) &&
      a.title === b.title &&
      a.label === b.label &&
      a.color === b.color &&
      a.selected === b.selected &&
      a.highlighted === b.highlighted &&
      a.zIndex === b.zIndex &&
      a.ariaLabel === b.ariaLabel &&
      a.ordinal === b.ordinal &&
      a.labelColor === b.labelColor &&
      a.compact === b.compact &&
      a.icon === b.icon &&
      sameFuel(a.fuel, b.fuel) &&
      a.weather?.condition === b.weather?.condition &&
      a.weather?.night === b.weather?.night)
  );
}

type Props = Pick<
  PlatformVWorldMapProps,
  'apiKey' | 'initialCenter' | 'initialZoom' | 'onCameraChanged' | 'onFeaturePress'
> & {
  mapRef: PlatformVWorldMapProps['ref'];
  markers: PlatformMarkerItem[];
};

const StableMap = memo(
  function StableMap({ mapRef, ...props }: Props) {
    const { mapType } = useMapStyle();
    return <VWorldMapView {...props} ref={mapRef} mapType={mapType} style={{ flex: 1 }} />;
  },
  (a, b) =>
    a.mapRef === b.mapRef &&
    a.apiKey === b.apiKey &&
    a.initialZoom === b.initialZoom &&
    samePoint(a.initialCenter, b.initialCenter) &&
    a.onCameraChanged === b.onCameraChanged &&
    a.onFeaturePress === b.onFeaturePress &&
    (a.markers === b.markers ||
      (a.markers.length === b.markers.length &&
        a.markers.every((marker, i) => sameMarker(marker, b.markers[i]!)))),
);

// 지도 재렌더 없이도 최신 선택 상태와 클러스터를 참조한다.
export function MapSurface({ onCameraChanged, onFeaturePress, ...props }: Props) {
  const events = useRef({ onCameraChanged, onFeaturePress });
  useLayoutEffect(() => {
    events.current = { onCameraChanged, onFeaturePress };
    return () => {
      events.current = { onCameraChanged: undefined, onFeaturePress: undefined };
    };
  }, [onCameraChanged, onFeaturePress]);
  const camera = useCallback<NonNullable<Props['onCameraChanged']>>(
    (value) => events.current.onCameraChanged?.(value),
    [],
  );
  const press = useCallback((value: unknown) => events.current.onFeaturePress?.(value), []);
  return <StableMap {...props} onCameraChanged={camera} onFeaturePress={press} />;
}
