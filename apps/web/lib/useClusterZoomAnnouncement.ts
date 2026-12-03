import { useCallback, useRef, useState } from 'react';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';

/** 확대 뒤 알림 문구. */
export function clusterZoomAnnouncement(shownCount: number): string {
  return `확대됨 — ${shownCount}곳 표시`;
}

/**
 * 묶음 거품 확대의 키보드·화면 읽기 처리(#860) — 탐색 지도·여행 지도 공용.
 *
 * - `beginZoom(map)`: 거품을 누른 순간 부른다. 누른 거품은 확대하면 사라져 포커스가 `body`로 떨어지므로 지도 캔버스(MapLibre가
 *   `tabindex=0`으로 키보드 조작을 받는 요소)로 옮긴다. 그리고 다음 새 데이터에서 알리도록 표시한다.
 * - `settle(shownCount)`: 화면 범위 조회가 새 데이터를 그릴 때 부른다(캐시 포함). 확대를 기다리는 중이면 "확대됨 — N곳 표시"를
 *   한 번 알린다.
 * - `beginZoom(map, countAfterMove)`처럼 셈을 주면(장소 층이 없는 여행 지도 등 — 조회가 없다) 카메라 이동이 끝날 때 그 셈으로
 *   알린다.
 */
export function useClusterZoomAnnouncement() {
  const [announcement, setAnnouncement] = useState({ message: '', seq: 0 });
  const pendingRef = useRef(false);

  const announce = useCallback((count: number) => {
    pendingRef.current = false;
    setAnnouncement((prev) => ({ message: clusterZoomAnnouncement(count), seq: prev.seq + 1 }));
  }, []);

  const beginZoom = useCallback(
    (map: MapLibreMap, countAfterMove?: () => number) => {
      pendingRef.current = true;
      map.getCanvas().focus({ preventScroll: true });
      if (countAfterMove) {
        map.once('moveend', () => {
          if (pendingRef.current) announce(countAfterMove());
        });
      }
    },
    [announce],
  );

  const settle = useCallback(
    (shownCount: number) => {
      if (pendingRef.current) announce(shownCount);
    },
    [announce],
  );

  return { announcement, beginZoom, settle };
}
