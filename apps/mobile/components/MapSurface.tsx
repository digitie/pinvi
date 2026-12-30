import { useMapStyle } from '../lib/useMapStyle';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DisclosureRow, RowGroup } from './DisclosureRow';
import { MapDetailSheet } from './MapDetailSheet';
import { DETAIL_ZOOM, groupMapPins, overlappingPins } from './mapPinGroups';
import { MAP_ANIMATION_MS } from './mapControl';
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
      a.groupCount === b.groupCount &&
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
export function MapSurface({
  onCameraChanged,
  onFeaturePress,
  hasPlacePicker,
  ...props
}: Props & { hasPlacePicker?: boolean }) {
  const [zoom, setZoom] = useState(props.initialZoom ?? DETAIL_ZOOM);
  const [choiceIds, setChoiceIds] = useState<Set<string> | null>(null);
  const { markers, groups } = useMemo(
    () => groupMapPins(props.markers, zoom),
    [props.markers, zoom],
  );
  const { mapRef } = props;
  function select(pin: PlatformMarkerItem) {
    const group = groups.get(pin.id);
    if (!group) {
      onFeaturePress?.(pin);
      return;
    }
    const map = typeof mapRef === 'object' ? mapRef?.current : null;
    if (!map) {
      setChoiceIds(new Set(group.map((m) => m.id)));
      return;
    }
    const sameLocation = group.every((m) => samePoint(m.coordinate, pin.coordinate));
    map.flyTo({
      center: pin.coordinate,
      durationMs: MAP_ANIMATION_MS,
      zoom: sameLocation ? DETAIL_ZOOM : Math.min(DETAIL_ZOOM, zoom + 1.5),
    });
  }

  function tap(value: unknown) {
    const id = (value as { id?: unknown } | null)?.id;
    if (typeof id !== 'string') return;
    const pin = markers.find((m) => m.id === id);
    // 필터 변경 또는 확대 전에 네이티브에서 들어온 탭은 무시한다.
    if (!pin) return;
    if (pin.groupCount !== undefined || pin.id === 'me' || pin.id === 'search-result') {
      select(pin);
      return;
    }
    const nearby = overlappingPins(markers, pin, zoom);
    // 탐색 지도의 같은 좌표 장소 선택기는 기존 상세 선택 흐름을 사용한다.
    const delegated =
      hasPlacePicker &&
      nearby.every((m) => m.id.startsWith('feature:') && samePoint(m.coordinate, pin.coordinate));
    if (nearby.length > 1 && !delegated) {
      setChoiceIds(new Set(nearby.map((m) => m.id)));
      return;
    }
    select(pin);
  }
  const events = useRef<{
    onCameraChanged?: Props['onCameraChanged'];
    tap?: (value: unknown) => void;
  }>({});
  useLayoutEffect(() => {
    events.current = { onCameraChanged, tap };
    return () => {
      events.current = {};
    };
  });
  const camera = useCallback<NonNullable<Props['onCameraChanged']>>((value) => {
    if (!events.current.tap) return;
    // 카메라가 움직이는 동안에는 1/4 줌 단위로만 묶음을 다시 계산한다.
    setZoom(Math.floor(value.zoom * 4) / 4);
    events.current.onCameraChanged?.(value);
  }, []);
  const press = useCallback((value: unknown) => events.current.tap?.(value), []);
  const choices = choiceIds
    ? [...props.markers, ...markers.filter((m) => groups.has(m.id))].filter((m) =>
        choiceIds.has(m.id),
      )
    : [];
  return (
    <>
      <StableMap {...props} markers={markers} onCameraChanged={camera} onFeaturePress={press} />
      {choices.length > 0 && (
        <MapDetailSheet title="장소 선택" onClose={() => setChoiceIds(null)}>
          <RowGroup>
            {choices.map((pin, index) => (
              <DisclosureRow
                key={pin.id}
                label={pin.ariaLabel ?? pin.label ?? pin.title ?? '장소 ' + (index + 1)}
                onPress={() => {
                  setChoiceIds(null);
                  select(pin);
                }}
              />
            ))}
          </RowGroup>
        </MapDetailSheet>
      )}
    </>
  );
}
