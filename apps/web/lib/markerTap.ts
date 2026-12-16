import type { MapLibreMap } from '@/components/map/vworldPrimitives';

/** 마커를 연달아 누르는 동작이 지도 확대가 되면 두 번째 탭의 click까지 사라진다. */
export function bindMarkerTap(map: MapLibreMap) {
  const onMarker = (target: EventTarget | null) =>
    target instanceof Element &&
    target.closest('.trip-map-marker, .trip-map-feature-marker, .explore-map-marker');

  const end = ({ originalEvent }: { originalEvent: TouchEvent }) => {
    if (originalEvent.touches.length || !onMarker(originalEvent.target)) return;
    // 마커에서 끝난 탭만 두 번 탭 판정에서 제외한다. touchstart를 막으면 끌기도 막힌다.
    // MapLibre의 공개 핸들러를 재설정하고 기존에 꺼진 지도에서는 그대로 둔다.
    if (map.doubleClickZoom.isEnabled()) {
      map.doubleClickZoom.disable();
      map.doubleClickZoom.enable();
    }
  };
  const doubleClick = (event: { originalEvent: MouseEvent; preventDefault: () => void }) => {
    if (onMarker(event.originalEvent.target)) event.preventDefault();
  };
  map.on('touchend', end);
  map.on('dblclick', doubleClick);
  return () => {
    map.off('touchend', end);
    map.off('dblclick', doubleClick);
  };
}
