import { useCallback, useRef, useState, type RefObject } from 'react';
import { MAP_ANIMATION_MS, MAP_SETTLE_MS } from '../components/mapControl';
import type { VWorldMapHandle } from '../components/VWorldMap.types';
import type { MapCamera } from './cameraBbox';
import { useBack } from './useBack';

export type MapView = Pick<MapCamera, 'center' | 'zoom'>;
/** 앱이 지도를 옮기기 직전에 보던 자리. `state`는 그때 함께 되돌릴 화면 상태다(검색 결과 등). */
type MapSpot<T> = { view: MapView | null; state?: T };
const LIMIT = 20;

/** 이미 그 자리를 보고 있는가. 눌러도 지도가 움직이지 않으면 되돌릴 것도 없다. */
function sameView(a: MapView, b: MapView) {
  return (
    Math.abs(a.center[0] - b.center[0]) < 1e-5 &&
    Math.abs(a.center[1] - b.center[1]) < 1e-5 &&
    Math.abs(a.zoom - b.zoom) < 0.01
  );
}

/**
 * 직전 위치 기록. 어떤 이동을 남길지는 `leave`를 부르는 곳이 정한다 — 내 위치, 전체 보기, 묶음 확대,
 * 검색 결과처럼 눌러서 옮긴 것만 남기고, 손으로 옮긴 것과 처음 자리 잡기는 남기지 않는다.
 * `back`은 한 번에 한 자리씩 돌아간다. 휴대폰의 뒤로 가기와 "이전 위치로" 단추가 함께 쓴다.
 */
export function useMapTrail<T = never>(
  mapRef: RefObject<Pick<VWorldMapHandle, 'flyTo'> | null>,
  restore?: (state: T) => void,
) {
  const [spots, setSpots] = useState<MapSpot<T>[]>([]);
  const camera = useRef<MapView | null>(null);
  const movedAt = useRef(0);

  function leave({ to, state }: { to?: MapView | null; state?: T } = {}) {
    const view = camera.current;
    if (state === undefined && (!view || (to && sameView(view, to)))) return;
    const moving = Date.now() - movedAt.current < MAP_ANIMATION_MS + MAP_SETTLE_MS;
    movedAt.current = Date.now();
    setSpots((previous) => {
      // 앞의 이동이 끝나기 전에 또 옮기면 지나가던 자리가 아니라 처음 보던 자리로 돌아간다.
      const last = moving ? previous.at(-1) : undefined;
      if (last && state === undefined) return previous;
      return [...previous, { view: last ? last.view : view, state }].slice(-LIMIT);
    });
  }
  function back() {
    const spot = spots.at(-1);
    if (!spot) return;
    movedAt.current = 0;
    setSpots(spots.slice(0, -1));
    if (spot.view) mapRef.current?.flyTo({ ...spot.view, durationMs: MAP_ANIMATION_MS });
    if (spot.state !== undefined) restore?.(spot.state);
  }
  useBack(spots.length > 0, back);
  const track = useCallback((next: MapView) => {
    camera.current = { center: next.center, zoom: next.zoom };
  }, []);
  const clear = useCallback(() => setSpots((previous) => (previous.length ? [] : previous)), []);
  return { active: spots.length > 0, leave, back, track, clear };
}
