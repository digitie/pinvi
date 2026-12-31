'use client';

import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * 앱이 지도를 옮기기 직전에 보던 자리. 지도 위치를 되돌리는 규칙은 모두 이 파일에 둔다.
 *
 * - 앱이 옮길 때만 `leave`로 남긴다. 손으로 옮긴 것, 처음 자리 잡기, 재맞춤, 따라가기의 이어진 이동은 남기지 않는다.
 * - 팝업이나 상세를 열며 옮긴 자리에는 `owner`가 있다. 그것을 닫을 때(`close`) 위치도 함께 돌아가므로 뒤로 가기는 한 번이다.
 * - 주인이 없는 자리는 뒤로 가기 한 번이고 "이전 위치로" 칩이 같은 일을 한다.
 * - 주인을 연 채 다른 장소로 바꾸면(`replaces`) 처음 자리를 이어받는다.
 * - 주인을 연 뒤 손으로 지도를 옮겼으면 닫아도 지도를 당기지 않고, 주인 없는 자리로 남긴다.
 */
export type MapSpot = {
  id: number;
  center: [number, number];
  zoom: number;
  owner: string | null;
  /** 주인이 열린 뒤 손으로 지도를 옮겼다. */
  handMoved: boolean;
  /** 돌아갈 때 함께 되살릴 화면(고르던 검색 결과). */
  undo?: () => void;
};

type Leave = {
  owner?: string;
  replaces?: string | null;
  /** 옮겨 갈 자리. 이미 거기에 있으면 남기지 않는다. */
  to?: { center: readonly [number, number]; zoom?: number };
  undo?: () => void;
};

const LIMIT = 20;
/** 이만큼도 움직이지 않으면 옮긴 것으로 보지 않는다. */
const SAME_PX = 8;

function alreadyAt(map: MapLibreMap, { center, zoom }: NonNullable<Leave['to']>) {
  if (zoom != null && Math.abs(map.getZoom() - zoom) > 0.05) return false;
  const from = map.project(map.getCenter());
  const to = map.project([center[0], center[1]]);
  return Math.hypot(from.x - to.x, from.y - to.y) < SAME_PX;
}

/** `onReturn`은 되돌리기 직전에 부른다. 따라가기와 자동 맞춤이 지도를 다시 당기지 않게 한다. */
export function useMapTrail(getMap: () => MapLibreMap | null, onReturn: () => void) {
  const [spots, setSpots] = useState<readonly MapSpot[]>([]);
  // 한 동작 안에서 이어 부르는 leave·close가 서로의 결과를 보게 따로 든다.
  const list = useRef<readonly MapSpot[]>([]);
  const next = useRef(0);
  const byHand = useRef(false);
  const beforeReturn = useRef(onReturn);
  useEffect(() => {
    beforeReturn.current = onReturn;
  }, [onReturn]);

  const commit = useCallback((spots: readonly MapSpot[]) => {
    list.current = spots;
    setSpots(spots);
  }, []);

  const leave = useCallback(
    ({ owner, replaces, to, undo }: Leave = {}) => {
      const map = getMap();
      if (!map) return;
      const top = list.current.at(-1);
      if (owner && replaces && top?.owner === replaces) {
        commit([...list.current.slice(0, -1), { ...top, owner, undo, handMoved: false }]);
        return;
      }
      if (owner && top?.owner === owner) return;
      if (to && alreadyAt(map, to)) return;
      // 앞의 이동이 끝나기 전에 또 옮기면 지나가던 자리가 아니라 처음 보던 자리로 돌아간다.
      if (top && map.isMoving() && !byHand.current) return;
      const { lng, lat } = map.getCenter();
      const spot: MapSpot = {
        id: ++next.current,
        center: [lng, lat],
        zoom: map.getZoom(),
        owner: owner ?? null,
        handMoved: false,
        undo,
      };
      commit([...list.current, spot].slice(-LIMIT));
    },
    [commit, getMap],
  );

  const back = useCallback(() => {
    const spot = list.current.at(-1);
    if (!spot) return;
    commit(list.current.slice(0, -1));
    beforeReturn.current();
    byHand.current = false;
    getMap()?.easeTo({ center: spot.center, zoom: spot.zoom });
    spot.undo?.();
  }, [commit, getMap]);

  /** 주인이 다른 것으로 바뀌었다. 남은 자리는 주인 없는 한 단계가 된다. */
  const release = useCallback(
    (owner: string) => {
      if (!list.current.some((spot) => spot.owner === owner)) return;
      commit(list.current.map((spot) => (spot.owner === owner ? { ...spot, owner: null } : spot)));
    },
    [commit],
  );

  /** 주인을 닫는다. 열면서 옮긴 지도도 함께 되돌린다. */
  const close = useCallback(
    (owner: string) => {
      const top = list.current.at(-1);
      if (top?.owner === owner && !top.handMoved) back();
      else release(owner);
    },
    [back, release],
  );

  /** 손으로 옮긴 것을 가리려고 지도에 붙인다. */
  const bind = useCallback(
    (map: MapLibreMap) => {
      const onStart = (event: { originalEvent?: unknown }) => {
        byHand.current = event.originalEvent != null;
        if (!byHand.current || !list.current.some((spot) => spot.owner && !spot.handMoved)) return;
        commit(list.current.map((spot) => (spot.owner ? { ...spot, handMoved: true } : spot)));
      };
      map.on('movestart', onStart);
      return () => void map.off('movestart', onStart);
    },
    [commit],
  );

  return useMemo(
    () => ({ spots, leave, back, close, release, bind }),
    [spots, leave, back, close, release, bind],
  );
}

export type MapTrail = ReturnType<typeof useMapTrail>;

function SpotLayer({ onBack }: { onBack: () => void }) {
  useBackDismiss({ open: true, onDismiss: onBack });
  return null;
}

/** 돌아갈 자리마다 뒤로 가기 하나. 그 뒤에 연 팝업이나 상세가 먼저 닫힌다. 화면마다 한 번 둔다. */
export function MapTrailLayers({ trail }: { trail: MapTrail }) {
  return trail.spots.map(
    ({ id, owner }) => owner == null && <SpotLayer key={id} onBack={trail.back} />,
  );
}

/** "이전 위치로" 칩. 팝업이나 상세가 위치를 맡고 있으면 그것을 닫는 것이 되돌리기라 감춘다. */
export function MapTrailChip({
  trail,
  hidden = false,
  className = '',
}: {
  trail: MapTrail;
  /** 좁은 화면에서 상세 시트가 열려 있다. */
  hidden?: boolean;
  className?: string;
}) {
  const top = trail.spots.at(-1);
  if (hidden || !top || top.owner != null) return null;
  return (
    <button
      type="button"
      onClick={trail.back}
      data-map-overlay=""
      data-testid="map-trail-back"
      className={`focus-ring pointer-events-auto inline-flex min-h-12 w-fit shrink-0 items-center gap-2 rounded-full bg-canvas px-4 text-sm font-semibold text-ink shadow-card hover:bg-surface-soft ${className}`}
    >
      <Undo2 className="size-4" aria-hidden="true" />
      이전 위치로
    </button>
  );
}
