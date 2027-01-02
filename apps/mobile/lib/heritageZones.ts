import { create } from 'zustand';
import type { HeritageZoneLines } from '@pinvi/domain';

/** 상세가 연 구역. `lines`가 없으면 읽지 못했거나 그릴 것이 없는 것이다. */
type Shown = { owner: symbol; lines: HeritageZoneLines | null; retry: () => void };
/** 지금 떠 있는 지도. `fit`은 상세 창에 가리지 않는 위쪽에 구역이 모두 들어오게 지도를 옮긴다. */
type ZoneMap = { fit: (lines: HeritageZoneLines) => void };

/** 상세와 지도는 서로 다른 나무에 있다. 상세를 연 동안 그릴 선을 여기에 두고 지도가 읽는다. */
export const useHeritageZones = create<{ shown: Shown | null; map: ZoneMap | null }>(() => ({
  shown: null,
  map: null,
}));
