import { useState } from 'react';
import type { RailStationStop } from '@pinvi/schemas';

export interface TrailStation {
  featureId: string;
  /** 이 역에서 보는 노선. 처음에는 따라온 노선이고, 직접 고르면 바뀐다. */
  lineKey: string | null;
  name: string;
  lngLat: [number, number] | null;
}

interface Trail {
  rootKey: string | null;
  /** 처음 연 장소에서 직접 고른 노선. */
  rootLineKey: string | null;
  stations: TrailStation[];
}

/**
 * 초점을 상세로 옮긴다. 누른 버튼은 새 역을 그리며 사라지므로, 먼저 옮겨야 상세를 닫을 때 처음 연 곳으로 초점이 돌아간다.
 */
function focusPanel() {
  document.activeElement
    ?.closest<HTMLElement>('[data-slot="detail-sheet"]')
    ?.focus({ preventScroll: true });
}

/**
 * 역 상세에서 옆 역으로 옮겨 간 길. 뒤로 가기는 앞에 보던 역으로 하나씩 돌아가고, 닫기는 상세를 닫는다. 따라가던 노선은
 * 옮긴 역에서도 이어지고, 돌아가면 그 역에서 보던 노선이 나온다. 지도에서 다른 것을 고르거나 상세를 닫아 `rootKey`가
 * 바뀌면 지운다.
 */
export function useStationTrail(rootKey: string | null) {
  const [stored, setTrail] = useState<Trail>({ rootKey, rootLineKey: null, stations: [] });
  const trail = stored.rootKey === rootKey ? stored : { rootKey, rootLineKey: null, stations: [] };
  if (trail !== stored) setTrail(trail);
  const { stations } = trail;
  const current = stations.at(-1) ?? null;
  return {
    stations,
    current,
    /** 보던 노선. 없으면 역의 대표 노선을 연다. */
    lineKey: current ? current.lineKey : trail.rootLineKey,
    chooseLine: (lineKey: string) =>
      setTrail((value) => {
        const last = value.stations.at(-1);
        return last
          ? { ...value, stations: [...value.stations.slice(0, -1), { ...last, lineKey }] }
          : { ...value, rootLineKey: lineKey };
      }),
    open: ({ station_name: name, identity_key: lineKey, place }: RailStationStop) => {
      if (!place) return;
      const { feature_id: featureId, coord } = place;
      const station = {
        featureId,
        lineKey: lineKey ?? null,
        name,
        lngLat: coord && ([coord.lon, coord.lat] as [number, number]),
      };
      focusPanel();
      setTrail((value) => ({ ...value, stations: [...value.stations, station] }));
    },
    back: () => {
      focusPanel();
      setTrail((value) => ({ ...value, stations: value.stations.slice(0, -1) }));
    },
    /** 처음 연 장소로 돌아간다. */
    reset: () => setTrail((value) => ({ ...value, stations: [] })),
  };
}

export type StationTrail = ReturnType<typeof useStationTrail>;
