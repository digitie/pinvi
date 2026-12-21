import { useClusterZoomAnnouncement as useAnnouncement } from '@kor-travel/ui/map-marker-skip';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';

function rangeOf(map: MapLibreMap) {
  const b = map.getBounds();
  return JSON.stringify([map.getZoom(), b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
}

// 서버에서 센 원본 수 대신 화면에서 합쳐진 거품 하나를 한 묶음으로 센다.
function visibleMarkers(map: MapLibreMap) {
  const root = map.getContainer();
  const view = root.getBoundingClientRect();
  if (!view.width || !view.height) return null;
  let points = 0;
  let clusters = 0;
  for (const marker of root.querySelectorAll<HTMLElement>('.maplibregl-marker[role="button"]')) {
    const box = marker.getBoundingClientRect();
    if (!box.width || !box.height || box.right <= view.left || box.left >= view.right ||
        box.bottom <= view.top || box.top >= view.bottom ||
        marker.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) continue;
    if (marker.dataset.isCluster === 'true' || marker.classList.contains('pinvi-server-cluster-bubble')) clusters++;
    else points++;
  }
  return { points, clusters };
}

type Expansion = {
  map: MapLibreMap;
  task: ReturnType<ReturnType<typeof useAnnouncement>['begin']>;
  stop: () => void;
};
type Request = { expansion: Expansion; range: string };

/** 탐색·여행 지도에서 확대 이후의 확정 조회와 해당 이동만 연결한다. */
export function useClusterZoomAnnouncement() {
  const { begin, status } = useAnnouncement('pinvi');
  const current = useRef<Expansion | null>(null);
  const [arrival, arrive] = useState<Request | null>(null);
  const [result, settle] = useState<Request | null>(null);
  const clear = useCallback(() => {
    current.current?.stop();
    current.current = null;
  }, []);
  useLayoutEffect(() => clear, [clear]);

  const beginZoom = useCallback(
    (map: MapLibreMap, center: [number, number], zoom: number, local = false) => {
      clear();
      // 이전 비행이 중단되며 내보내는 moveend는 새 구독보다 먼저 처리한다.
      map.stop();
      map.getCanvas().focus({ preventScroll: true });
      const task = begin();
      const expansion: Expansion = {
        map, task,
        stop() {
          map.off('moveend', moved);
          map.off('movestart', clear);
          task.cancel();
        },
      };
      function moved() {
        if (current.current !== expansion) return;
        const { lng, lat } = map.getCenter();
        if (Math.abs(lng - center[0]) > 1e-5 || Math.abs(lat - center[1]) > 1e-5 ||
            Math.abs(map.getZoom() - zoom) > 1e-6) return clear();
        const range = rangeOf(map);
        task.moved(range);
        arrive({ expansion, range });
        map.on('movestart', clear);
        if (local) settle({ expansion, range });
      }
      current.current = expansion;
      map.once('moveend', moved);
    },
    [begin, clear],
  );

  const requestToken = useCallback((map: MapLibreMap) => {
    const expansion = current.current;
    return expansion?.map === map ? { expansion, range: rangeOf(map) } : null;
  }, []);
  const cancel = useCallback((token: Request | null) => {
    if (token && token.expansion === current.current && token.range === rangeOf(token.expansion.map)) clear();
  }, [clear]);

  // 조회가 끝나도 React의 표식 층과 화면 병합이 반영되기 전에는 읽지 않는다.
  useLayoutEffect(() => {
    if (!result || !arrival || arrival.expansion !== result.expansion || arrival.range !== result.range || current.current !== result.expansion) return;
    const { expansion, range } = result;
    const { map, task } = expansion;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (current.current !== expansion || map.isMoving() || range !== rangeOf(map)) return;
        task.displayed(range, visibleMarkers(map));
        clear();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [arrival, clear, result]);

  return { announcement: status, beginZoom, requestToken, settle, cancel, clear };
}
