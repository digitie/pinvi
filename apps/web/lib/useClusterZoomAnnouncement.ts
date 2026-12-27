import { useClusterZoom } from '@kor-travel/ui/cluster-zoom';
import { useCallback } from 'react';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { markerZoomOffset } from '@/lib/mapMarkerZoom';

const MARKERS = {
  // 서버에서 센 원본 수 대신 화면에서 합쳐진 거품 하나를 한 묶음으로 센다.
  isCluster: (marker: HTMLElement) =>
    marker.dataset.isCluster === 'true' || marker.classList.contains('pinvi-server-cluster-bubble'),
};
/** MapLibre의 타일 한 장(px). */
const TILE = 512;

/** 왼쪽 패널과 아래 시트를 비켜 옮긴 뒤의 지도 가운데. 공용 훅은 지도가 여기에 멈췄는지 본다. */
export function shiftedCenter(
  [lng, lat]: [number, number],
  zoom: number,
  offset: [number, number],
  bearing: number,
): [number, number] {
  const world = TILE * 2 ** zoom;
  const turn = (bearing * Math.PI) / 180;
  const [x, y] = offset;
  const east = x * Math.cos(turn) - y * Math.sin(turn);
  const south = x * Math.sin(turn) + y * Math.cos(turn);
  const mercator =
    Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) + (south * 2 * Math.PI) / world;
  return [lng - (east * 360) / world, (Math.atan(Math.exp(mercator)) * 360) / Math.PI - 90];
}

/** 탐색·여행 지도에서 묶음을 확대한 뒤 보이는 것을 알린다. 누른 묶음은 사라지므로 초점을 지도로 옮긴다. */
export function useClusterZoomAnnouncement() {
  const { begin, status, token, settle, cancel, clear } = useClusterZoom('pinvi', MARKERS);
  const beginZoom = useCallback(
    (map: MapLibreMap, center: [number, number], zoom: number, local = false) => {
      map.getCanvas().focus({ preventScroll: true });
      const inset = markerZoomOffset(map.getContainer());
      const { offset } = inset;
      const goal = offset ? shiftedCenter(center, zoom, offset, map.getBearing()) : center;
      begin(map, { center: goal, zoom }, { local });
      // 안내의 도착 판정과 실제 카메라 이동에는 같은 시점에 잰 여백을 쓴다.
      return { center, zoom, ...inset };
    },
    [begin],
  );
  return { announcement: status, beginZoom, requestToken: token, settle, cancel, clear };
}
