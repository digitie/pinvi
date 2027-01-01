import type { SkyBody } from '@pinvi/domain';
import { createStore } from 'zustand';

export type SkyState = {
  body: SkyBody;
  date: string;
  minute: number;
  /** 한 해 동안 해가 지나는 띠 */
  band: boolean;
  /** 지도가 시계 방향으로 돌아간 각도 */
  bearing: number;
  /** 지도에서 그림을 그릴 수 있는 크기 */
  size: { width: number; height: number };
};
/** 시각을 끌 때 지도와 아래 창 전체가 아니라 그 값을 쓰는 그림만 다시 그린다. */
export const createSky = (initial: Pick<SkyState, 'body' | 'date' | 'minute' | 'size'>) =>
  createStore<SkyState>(() => ({
    ...initial,
    band: false,
    bearing: 0,
  }));
export type SkyStore = ReturnType<typeof createSky>;

/** 해·달 화면의 주소. */
export function skyHref({
  lat,
  lon,
  name,
  date,
  arrival,
  tripId,
}: {
  lat: number;
  lon: number;
  name: string;
  date?: string | null;
  arrival?: string | null;
  tripId?: string | null;
}) {
  const query = Object.entries({ lat, lon, name, date, arrival, trip: tripId })
    .filter(([, value]) => value != null && value !== '')
    .map(([key, value]) => key + '=' + encodeURIComponent(String(value)))
    .join('&');
  return `/sky?${query}` as const;
}
