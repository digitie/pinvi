import { clusterCountLabel } from '@kor-travel/ui/map-markers';
import { useCallback, useRef, useState } from 'react';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';

/** 확대 뒤 알림 문구 — 보이는 장소가 있으면 "확대됨 — N곳 표시", 없으면(날씨 묶음 확대 등) "확대됨". */
export function clusterZoomAnnouncement(shownCount: number): string {
  return shownCount > 0 ? `확대됨 — ${clusterCountLabel(shownCount)} 표시` : '확대됨';
}

/**
 * 묶음 거품 확대의 키보드·화면 읽기 처리(#860) — 탐색 지도·여행 지도 공용.
 *
 * - `beginZoom(map)`: 거품을 누른 순간 부른다. 누른 거품은 확대하면 사라져 포커스가 `body`로 떨어지므로 지도 캔버스(MapLibre가
 *   `tabindex=0`으로 키보드 조작을 받는 요소)로 옮기고, **새 세대**를 연다.
 * - `requestToken()`: 화면 범위 조회를 **시작할 때** 받아 둔다. `settle(count, token)`·`cancel(token)`은 그 조회가 확대 뒤에
 *   시작한 것(같은 세대)일 때만 듣는다 — 누르기 전에 떠난 조회가 비행 중에 도착해 확대 전 화면의 N을 알리는 일이 없다(#860 리뷰).
 * - `settle(count, token)`: 새 데이터를 그릴 때 부른다(캐시 포함). 기다리는 확대가 있으면 한 번 알린다.
 * - `cancel(token)`: 조회가 실패하면 부른다 — 기다림을 지워, 나중의 보통 이동이 "확대됨"을 알리지 않게 한다.
 * - `beginZoom(map, countAfterMove)`: 조회가 없는 지도(장소 층 없는 여행 지도)는 이동이 끝날 때 그 셈으로 알린다. 빠르게 두 번
 *   누르면 앞의 `moveend` 구독은 떼어 한 번만 알린다.
 */
export function useClusterZoomAnnouncement() {
  const [announcement, setAnnouncement] = useState({ message: '', seq: 0 });
  const generationRef = useRef(0);
  /** 알림을 기다리는 확대의 세대(없으면 null). */
  const pendingRef = useRef<number | null>(null);
  const moveEndRef = useRef<{ map: MapLibreMap; handler: () => void } | null>(null);

  const announce = useCallback((count: number) => {
    pendingRef.current = null;
    setAnnouncement((prev) => ({ message: clusterZoomAnnouncement(count), seq: prev.seq + 1 }));
  }, []);

  const beginZoom = useCallback(
    (map: MapLibreMap, countAfterMove?: () => number) => {
      generationRef.current += 1;
      const generation = generationRef.current;
      pendingRef.current = generation;
      map.getCanvas().focus({ preventScroll: true });
      const previous = moveEndRef.current;
      if (previous) previous.map.off('moveend', previous.handler);
      moveEndRef.current = null;
      if (countAfterMove) {
        const handler = () => {
          moveEndRef.current = null;
          if (pendingRef.current === generation) announce(countAfterMove());
        };
        map.once('moveend', handler);
        moveEndRef.current = { map, handler };
      }
    },
    [announce],
  );

  const requestToken = useCallback(() => generationRef.current, []);

  const settle = useCallback(
    (shownCount: number, token: number) => {
      if (pendingRef.current !== null && pendingRef.current === token) announce(shownCount);
    },
    [announce],
  );

  const cancel = useCallback((token: number) => {
    if (pendingRef.current === token) pendingRef.current = null;
  }, []);

  return { announcement, beginZoom, requestToken, settle, cancel };
}
