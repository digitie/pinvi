import { clampMinute, type SkyBody, type SkyDay, skyDay } from '@pinvi/domain';
import type { Coord } from '@pinvi/schemas';
import { createStore } from 'zustand';

/** 해·달 화면을 열 때의 지도 배율. */
export const SKY_ZOOM = 14;
/** 아래 창의 둥근 모서리 밑으로 지도가 이어지는 길이. */
export const TUCK = 24;
/** 그림의 동그라미 밖에 글자를 둘 자리. */
export const SKY_MARGIN = 44;

export type SkyState = {
  body: SkyBody;
  date: string;
  minute: number;
  /** 시각 막대로 마지막에 고른 분 */
  barMinute: number | null;
  /** 한 해 동안 해가 지나는 띠 */
  band: boolean;
  /** 지도가 시계 방향으로 돌아간 각도 */
  bearing: number;
  /** 지도에서 그림을 그릴 수 있는 크기 */
  size: { width: number; height: number };
  /** 그 위아래로 상태 막대와 아래 창에 가리는 높이 */
  inset: number;
  zoom: number;
  /** 보는 방향을 켰을 때의 내 위치. 모르면 null. */
  me: Coord | null;
};
/** 시각을 끌 때 지도와 아래 창 전체가 아니라 그 값을 쓰는 그림만 다시 그린다. */
export function createSky(
  { lat, lon }: Coord,
  initial: Pick<SkyState, 'body' | 'date' | 'minute' | 'size'>,
) {
  const store = createStore<SkyState>(() => ({
    ...initial,
    barMinute: null,
    band: false,
    bearing: 0,
    inset: TUCK,
    zoom: SKY_ZOOM,
    me: null,
  }));
  let last: { key: string; day: SkyDay } | undefined;
  return {
    ...store,
    /** 그날의 뜨고 지는 때와 길. 그림과 아래 창이 같은 계산을 나눠 쓴다. */
    dayOf(body: SkyBody, date: string) {
      const key = body + date;
      if (last?.key !== key) last = { key, day: skyDay(body, date, lat, lon) };
      return last.day;
    },
    moveBar(to: number) {
      const minute = clampMinute(to);
      store.setState({ minute, barMinute: minute });
    },
  };
}
export type SkyStore = ReturnType<typeof createSky>;

/** 지도 크기에 맞춘 지평선의 반지름. 아래 창이 커져도 그림이 알아볼 만큼은 남긴다. */
export function ringRadius({ width, height }: SkyState['size']) {
  return Math.round(Math.max(60, Math.min(width / 2 - 30, height / 2 - SKY_MARGIN, 250)));
}

/** 장소에서 내 위치까지의 화면 거리. 그림의 동그라미 밖이거나 위치를 모르면 null. */
export function myPlaceInRing(
  { me, zoom, bearing, size }: Pick<SkyState, 'me' | 'zoom' | 'bearing' | 'size'>,
  { lat, lon }: Coord,
): [number, number] | null {
  if (!me) return null;
  const world = 512 * 2 ** zoom;
  const north = (value: number) =>
    Math.log(Math.tan(Math.PI / 4 + (value * Math.PI) / 360)) / (2 * Math.PI);
  const x = ((me.lon - lon) / 360) * world;
  const y = (north(lat) - north(me.lat)) * world;
  const turn = (bearing * Math.PI) / 180;
  if (Math.hypot(x, y) > ringRadius(size)) return null;
  return [x * Math.cos(turn) + y * Math.sin(turn), y * Math.cos(turn) - x * Math.sin(turn)];
}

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
