import { useCallback, useRef, useState, type RefObject } from 'react';
import { useWindowDimensions } from 'react-native';
import { MAP_ANIMATION_MS, MAP_SETTLE_MS } from '../components/mapControl';
import type { VWorldMapHandle } from '../components/VWorldMap.types';
import type { MapCamera } from './cameraBbox';
import { watchOpened } from './opened';
import { movedOnScreen } from './tripMapCamera';
import { useBack } from './useBack';

export type MapView = Pick<MapCamera, 'center' | 'zoom'>;
/** 앱이 지도를 옮기기 직전에 보던 자리. `state`는 그때 함께 되돌릴 화면 상태다(검색 결과 등). */
type MapSpot<T> = { view: MapView | null; state?: T };
type Leave<T> = {
  /** 옮겨 갈 자리. 이미 보고 있으면 남기지 않는다. */
  to?: MapView | null;
  state?: T;
  /** 이 이동으로 상세가 닫힌다. 상세를 열기 전 자리를 남긴다. */
  closesDetail?: boolean;
};
const LIMIT = 20;
/** 이보다 적게 움직이면(dp) 같은 자리로 본다. 위치는 가만히 있어도 조금씩 달라진다. */
const SAME_VIEW = 8;

/**
 * 직전 위치 기록. 어떤 이동을 남길지는 `leave`를 부르는 곳이 정한다 — 내 위치, 전체 보기, 묶음 확대,
 * 검색 결과처럼 눌러서 옮긴 것만 남기고, 손으로 옮긴 것과 처음 자리 잡기는 남기지 않는다.
 * `back`은 한 번에 한 자리씩 돌아간다. 휴대폰의 뒤로 가기와 "이전 위치로" 단추가 함께 쓴다.
 *
 * 상세는 여는 곳에서 `openDetail`, 닫는 곳에서 `closeDetail`을 부른다. 닫으면 지도도 처음 누르기 전
 * 자리로 돌아간다. 그 사이 손으로 옮겼거나 다른 장소로 바꿨어도 같다.
 */
export function useMapTrail<T = never>(
  mapRef: RefObject<Pick<VWorldMapHandle, 'flyTo'> | null>,
  cameraRef: RefObject<MapView | null>,
  restore?: (state: T) => void,
) {
  const size = useWindowDimensions();
  const [spots, setSpots] = useState<MapSpot<T>[]>([]);
  const movedAt = useRef(0);
  // 지금 옮겨 가는 자리. 움직이는 중에 연 상세는 도착할 자리로 돌아간다.
  const flight = useRef<{ to: MapView; until: number } | null>(null);
  const detail = useRef<{ view: MapView | null; depth: number } | null>(null);

  // 이미 그 자리를 보고 있는가. 지도가 움직인 것 같지 않으면 되돌릴 것도 없다.
  // 가리는 것을 피한 여백은 옮겨 갈 자리의 중심에 이미 들어 있다(`fitCameraToPoints`).
  const sameView = (now: MapView, to: MapView) => movedOnScreen(now, to, size) < SAME_VIEW;
  function fly(view: MapView) {
    flight.current = { to: view, until: Date.now() + MAP_ANIMATION_MS + MAP_SETTLE_MS };
    mapRef.current?.flyTo({ ...view, durationMs: MAP_ANIMATION_MS });
  }
  function leave({ to, state, closesDetail = false }: Leave<T> = {}) {
    const opened = closesDetail ? detail.current : null;
    if (opened) {
      detail.current = null;
      setSpots((all) => all.slice(0, opened.depth));
    }
    const view = opened ? opened.view : cameraRef.current;
    if (state === undefined && (!view || (to && sameView(view, to)))) return;
    const moving = !opened && Date.now() - movedAt.current < MAP_ANIMATION_MS + MAP_SETTLE_MS;
    movedAt.current = Date.now();
    if (to) flight.current = { to, until: movedAt.current + MAP_ANIMATION_MS + MAP_SETTLE_MS };
    setSpots((previous) => {
      // 앞의 이동이 끝나기 전에 또 옮기면 지나가던 자리가 아니라 처음 보던 자리로 돌아간다.
      const last = moving ? previous.at(-1) : undefined;
      if (last && state === undefined) return previous;
      return [...previous, { view: last ? last.view : view, state }].slice(-LIMIT);
    });
  }
  /** 내 위치를 찾기 시작할 때 부른다. 돌려준 함수는 도착한 자리로 지도를 옮긴다. */
  function awaitLocation() {
    const map = mapRef.current;
    const changed = watchOpened();
    return (to: MapView) => {
      // 그 사이 화면을 떠났거나 다른 창, 상세, 카드를 열었으면 보던 것을 그대로 둔다.
      if (!mapRef.current || (map && mapRef.current !== map) || changed()) return;
      leave({ to });
      fly(to);
    };
  }
  function goTo(at: number) {
    const spot = spots[at];
    if (!spot) return;
    movedAt.current = 0;
    setSpots(spots.slice(0, at));
    if (spot.view) fly(spot.view);
    if (spot.state !== undefined) restore?.(spot.state);
  }
  const back = () => goTo(spots.length - 1);
  /** 화면 상태를 함께 남긴 자리까지 한 번에 돌아간다. 그 뒤에 남긴 자리는 버린다. */
  const undo = () => goTo(spots.map((spot) => spot.state !== undefined).lastIndexOf(true));
  /** `already`는 상세가 이미 열려 있는가. 그러면 처음 누르기 전 자리를 지킨다. */
  function openDetail(already: boolean) {
    if (already && detail.current) return;
    const heading = flight.current;
    detail.current = {
      view: heading && Date.now() < heading.until ? heading.to : cameraRef.current,
      depth: spots.length,
    };
  }
  /** 상세가 없는 채로 옮긴다. 저절로 닫힌 상세의 자리를 쓰지 않는다. */
  function forgetDetail() {
    detail.current = null;
  }
  function closeDetail() {
    const opened = detail.current;
    detail.current = null;
    if (!opened) return;
    // 상세를 보는 동안 남긴 자리는 상세와 함께 버린다.
    if (spots.length > opened.depth) setSpots(spots.slice(0, opened.depth));
    const now = cameraRef.current;
    if (opened.view && now && !sameView(now, opened.view)) fly(opened.view);
  }
  useBack(spots.length > 0, back);
  const clear = useCallback(() => {
    detail.current = null;
    setSpots((previous) => (previous.length ? [] : previous));
  }, []);
  return {
    active: spots.length > 0,
    leave,
    back,
    undo,
    clear,
    awaitLocation,
    openDetail,
    closeDetail,
    forgetDetail,
  };
}
