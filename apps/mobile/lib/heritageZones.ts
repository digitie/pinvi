import { create } from 'zustand';
import type { heritageZoneLines } from '@pinvi/domain';

/** 상세와 지도는 서로 다른 나무에 있다. 상세를 연 동안 그릴 선을 여기에 두고 지도가 읽는다. */
export const useHeritageZones = create<{
  owner: symbol | null;
  lines: ReturnType<typeof heritageZoneLines> | null;
}>(() => ({ owner: null, lines: null }));
