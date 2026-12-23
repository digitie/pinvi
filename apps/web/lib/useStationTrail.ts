import { useState } from 'react';
import type { RailStationStop } from '@pinvi/schemas';

export interface TrailStation {
  featureId: string;
  name: string;
  lngLat: [number, number] | null;
}

/**
 * 역 상세에서 옆 역으로 옮겨 간 길. 뒤로 가기는 앞에 보던 역으로 하나씩 돌아가고, 닫기는 상세를 닫는다. 지도에서 다른 것을
 * 고르거나 상세를 닫아 `rootKey`가 바뀌면 지운다.
 */
export function useStationTrail(rootKey: string | null) {
  const [trail, setTrail] = useState<{ rootKey: string | null; stations: TrailStation[] }>({
    rootKey,
    stations: [],
  });
  if (trail.rootKey !== rootKey) setTrail({ rootKey, stations: [] });
  const stations = trail.rootKey === rootKey ? trail.stations : [];
  return {
    stations,
    current: stations.at(-1) ?? null,
    open: ({ station_name: name, place }: RailStationStop) => {
      if (!place) return;
      const { feature_id: featureId, coord } = place;
      const station = {
        featureId,
        name,
        lngLat: coord && ([coord.lon, coord.lat] as [number, number]),
      };
      setTrail((value) => ({ ...value, stations: [...value.stations, station] }));
    },
    back: () => setTrail((value) => ({ ...value, stations: value.stations.slice(0, -1) })),
    /** 처음 연 장소로 돌아간다. */
    reset: () => setTrail((value) => ({ ...value, stations: [] })),
  };
}

export type StationTrail = ReturnType<typeof useStationTrail>;
