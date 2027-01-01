import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { destinationOf, type MapPosition, moveMap, viewOf } from '@/lib/mapDestination';

/**
 * 앱이 지도를 옮기기 직전에 보던 자리. 지도 위치를 되돌리는 규칙은 모두 이 파일에 둔다(2027-01-01 소유자 결정).
 *
 * - 장소를 누르면 팝업이나 상세(`owner`)가 그때의 자리를 맡는다. 닫을 때 지도도 한 번에 함께 돌아간다. 그 사이 손으로
 *   옮겼어도 같다. 열어 둔 채 다른 장소로 바꿔도 하나로 보아 첫 장소를 누르기 전으로 간다. 팝업에서 연 상세는 그 위의
 *   한 단계다.
 * - 해·달 화면(`sky`)은 팝업이나 상세 위에 여는 한 단계다. 닫으면 지도도 열기 전으로 돌아간다.
 * - 그 밖에 앱이 옮긴 것(묶음 확대, 내 위치)은 주인 없는 자리다. 뒤로 가기 한 번이고 "이전 위치로" 칩이 같은 일을 한다.
 * - 지도가 날아가는 중이면 지나가던 자리 대신 도착할 자리를 남긴다(`viewOf`).
 * - 손으로 옮긴 것, 처음 자리 잡기, 재맞춤, 따라가기의 이어진 이동은 남기지 않는다.
 */
type Owner = 'popup' | 'detail' | 'sky';
export type MapSpot = MapPosition & {
  id: number;
  owner: Owner | null;
  /** 돌아갈 때 함께 되살릴 화면(고르던 검색 결과). */
  undo?: () => void;
};
type Destination = Parameters<typeof destinationOf>[1];

const LIMIT = 20;
/** 이만큼도 움직이지 않으면 옮긴 것으로 보지 않는다. */
const SAME_PX = 8;

function near(map: MapLibreMap, a: MapPosition, b: MapPosition) {
  if (Math.abs(a.zoom - b.zoom) > 0.05) return false;
  const from = map.project(a.center);
  const to = map.project(b.center);
  return Math.hypot(from.x - to.x, from.y - to.y) < SAME_PX;
}

/** `onReturn`은 되돌리기 직전에 부른다. 따라가기와 자동 맞춤이 지도를 다시 당기지 않게 한다. */
export function useMapTrail(getMap: () => MapLibreMap | null, onReturn: () => void) {
  const [spots, setSpots] = useState<readonly MapSpot[]>([]);
  // 한 동작 안에서 이어 부르는 것들이 서로의 결과를 보게 따로 든다.
  const list = useRef<readonly MapSpot[]>([]);
  const next = useRef(0);
  const beforeReturn = useRef(onReturn);
  useEffect(() => {
    beforeReturn.current = onReturn;
  }, [onReturn]);

  const commit = useCallback((spots: readonly MapSpot[]) => {
    if (spots === list.current) return;
    list.current = spots;
    setSpots(spots);
  }, []);

  const push = useCallback(
    (map: MapLibreMap, owner: Owner | null, undo?: () => void) => {
      const spot = { ...viewOf(map), id: ++next.current, owner, undo };
      commit([...list.current, spot].slice(-LIMIT));
    },
    [commit],
  );

  /** 앱이 옮기기 직전. `to`는 옮길 때 쓸 값이고, 이미 거기에 있으면 남기지 않는다. */
  const leave = useCallback(
    ({ to, undo }: { to?: Destination; undo?: () => void } = {}) => {
      const map = getMap();
      if (!map || (to && near(map, viewOf(map), destinationOf(map, to)))) return;
      push(map, null, undo);
    },
    [getMap, push],
  );

  /** 장소를 고르며 바로 지도를 옮기기 직전. 이미 연 장소가 있으면 그것이 맡은 첫 자리를 이어받는다. */
  const enter = useCallback(
    (owner: Owner, undo?: () => void) => {
      const map = getMap();
      if (!map) return;
      const first = list.current.findIndex((spot) => spot.owner);
      const kept = list.current[first];
      if (kept) commit([...list.current.slice(0, first), { ...kept, owner }]);
      else push(map, owner, undo);
    },
    [commit, getMap, push],
  );

  /** 해·달 화면이 지도를 옮기기 직전 */
  const hold = useCallback(() => {
    const map = getMap();
    if (map && list.current.at(-1)?.owner !== 'sky') push(map, 'sky');
  }, [getMap, push]);

  const returnTo = useCallback(
    (index: number) => {
      const spot = list.current[index];
      if (!spot) return;
      commit(list.current.slice(0, index));
      beforeReturn.current();
      const map = getMap();
      if (map && !near(map, viewOf(map), spot)) {
        moveMap(map, 'easeTo', { center: spot.center, zoom: spot.zoom });
      }
      spot.undo?.();
    },
    [commit, getMap],
  );
  const back = useCallback(() => returnTo(list.current.length - 1), [returnTo]);
  /** 해·달 화면을 닫았다. 연 채로 다른 장소를 골랐으면 그 장소가 앞의 자리를 이어받았으므로 움직이지 않는다. */
  const release = useCallback(
    () => returnTo(list.current.map((spot) => spot.owner).lastIndexOf('sky')),
    [returnTo],
  );
  /** 맨 위의 팝업이나 상세를 닫았다. 지도도 그것을 열기 전으로 돌아간다. */
  const close = useCallback(
    () => returnTo(list.current.map((spot) => spot.owner != null).lastIndexOf(true)),
    [returnTo],
  );

  /** 열려 있는 팝업·상세에 자리를 맞춘다. `close` 없이 사라진 것은 지금 보는 곳이 새 자리다. */
  const sync = useCallback(
    (open: Record<Exclude<Owner, 'sky'>, boolean>) => {
      const map = getMap();
      if (!map) return;
      const owned = (owner: Owner) => list.current.some((spot) => spot.owner === owner);
      const gone = (owner: Exclude<Owner, 'sky'>) => {
        const index = list.current.findIndex((spot) => spot.owner === owner);
        const spot = list.current[index];
        if (open[owner] || !spot) return;
        const below = list.current.slice(0, index);
        const above = list.current.slice(index + 1);
        // 팝업만 사라지고 상세가 남으면 상세가 첫 자리를 이어받는다. 상세만 사라지면 그 위에 남긴 자리도 버린다.
        if (owner === 'popup' && open.detail)
          commit([
            ...below,
            { ...spot, owner: 'detail' },
            ...above.filter((other) => other.owner !== 'detail'),
          ]);
        else if (owner === 'detail' && open.popup)
          commit(owned('popup') ? below : [...below, { ...spot, owner: 'popup' }, ...above]);
        else if (!above[0] || near(map, spot, above[0])) commit([...below, ...above]);
        else commit([...below, { ...spot, owner: null }, ...above]);
      };
      gone('detail');
      gone('popup');
      for (const owner of ['popup', 'detail'] as const) {
        if (open[owner] && !owned(owner)) push(map, owner);
      }
    },
    [commit, getMap, push],
  );

  return useMemo(
    () => ({ spots, leave, enter, hold, release, back, close, sync }),
    [spots, leave, enter, hold, release, back, close, sync],
  );
}

export type MapTrail = ReturnType<typeof useMapTrail>;

/** 열려 있는 팝업과 상세를 알린다. 고른 장소로 옮기는 effect보다 먼저 자리를 남기도록 layout effect다. */
export function useTrailOwners({ sync }: MapTrail, popup: boolean, detail: boolean) {
  useLayoutEffect(() => sync({ popup, detail }), [sync, popup, detail]);
}
