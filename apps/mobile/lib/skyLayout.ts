import {
  placeCurveLabels,
  readSky,
  SKY_COLORS,
  SKY_EVENT_NAME,
  skyDay,
  visibleArcs,
  type SkyBox,
  type SkyDay,
  type SkyPosition,
  type SkySpot,
} from '@pinvi/domain';
import type { Coord } from '@pinvi/schemas';
import { ringRadius, SKY_MARGIN, TUCK, type SkyState } from './sky';

export const PILL = { width: 92, height: 28 };
export const SIDE_LABEL = { width: 22, height: 22 };
export const DATE_LABEL = { width: 72, height: 22 };
/** 지도 아래쪽 왼편의 단추와 오른편의 축척·출처가 차지하는 자리(지도의 아래 모서리 기준). */
export const MAP_BUTTONS = { width: 128, height: 76 + TUCK };
export const MAP_CREDIT = { width: 200, height: 52 + TUCK };
const RAD = Math.PI / 180;

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));
const boxAt = ([x, y]: SkySpot, { width, height }: { width: number; height: number }): SkyBox => ({
  x: x - width / 2,
  y: y - height / 2,
  width,
  height,
});

/** 하지와 동지의 하루. 장소와 해가 같으면 한 번만 계산해 넘긴다. */
export const yearEnds = (year: string, lat: number, lon: number) =>
  [
    { label: '6월 21일', day: skyDay('sun', year + '-06-21', lat, lon) },
    { label: '12월 22일', day: skyDay('sun', year + '-12-22', lat, lon) },
  ].map(({ label, day }) => ({ label, arc: visibleArcs(day)[0] ?? [] }));

/** 하늘 그림에 놓을 것의 자리. 그림 상자의 왼쪽 위가 0, 0이다. */
export function skyLayout(
  state: Pick<SkyState, 'body' | 'date' | 'minute' | 'bearing' | 'size' | 'inset'>,
  day: SkyDay,
  ends: ReturnType<typeof yearEnds> | null,
  { lat, lon }: Coord,
) {
  const { body, date, minute, bearing, size, inset } = state;
  const r = ringRadius(size);
  const box = { width: Math.min(size.width, 2 * (r + PILL.width)), height: 2 * (r + SKY_MARGIN) };
  const center: SkySpot = [box.width / 2, box.height / 2];
  const at = ({ azimuth, altitude }: SkyPosition, radius = r): SkySpot => {
    const turn = (azimuth - bearing) * RAD;
    const away = radius * Math.cos(altitude * RAD);
    return [center[0] + away * Math.sin(turn), center[1] - away * Math.cos(turn)];
  };
  const now = readSky(body, day, date, minute, lat, lon);
  const here = at(now);
  const colors = SKY_COLORS[body];
  const events = [
    day.rise && { ...day.rise, name: SKY_EVENT_NAME[body].rise, color: colors.rise },
    day.set && { ...day.set, name: SKY_EVENT_NAME[body].set, color: colors.set },
  ]
    .filter((event) => !!event)
    .map((event) => {
      const point = at({ ...event, altitude: 0 });
      const [x, y] = point;
      return {
        ...event,
        point,
        x: clamp(x + (x > center[0] ? 14 : -14) - PILL.width / 2, box.width - PILL.width),
        y: clamp(y - 26 - PILL.height / 2, box.height - PILL.height),
      };
    });
  const pills = events.map(({ x, y }) => ({ x, y, ...PILL }));
  const sides = (['북', '동', '남', '서'] as const)
    .map((name, i) => ({ name, spot: at({ azimuth: i * 90, altitude: 0 }, r + 14) }))
    // 시각을 적은 자리와 겹치면 방위 글자를 뺀다.
    .filter(
      ({ spot: [x, y] }) =>
        !pills.some(
          (pill) =>
            x > pill.x - 14 &&
            x < pill.x + PILL.width + 14 &&
            y > pill.y - 12 &&
            y < pill.y + PILL.height + 12,
        ),
    );
  const curves = (ends ?? []).map(({ arc }) => arc.map((point) => at(point)));
  // 그림 상자는 지도의 가운데에 있다.
  const [left, bottom] = [center[0] - size.width / 2, center[1] + size.height / 2 + inset];
  const spots = placeCurveLabels(
    curves,
    DATE_LABEL,
    { x: 0, y: 0, ...box },
    {
      boxes: [
        ...pills,
        ...sides.map(({ spot }) => boxAt(spot, SIDE_LABEL)),
        // 장소 표시
        { x: center[0] - 18, y: center[1] - 44, width: 36, height: 54 },
        { x: left, y: bottom - MAP_BUTTONS.height, ...MAP_BUTTONS },
        {
          x: left + size.width - MAP_CREDIT.width,
          y: bottom - MAP_CREDIT.height,
          ...MAP_CREDIT,
        },
      ],
      lines: [
        ...events.map(({ point }) => ({ from: center, to: point, half: 5 })),
        ...(now.up ? [{ from: center, to: here, half: 5 }] : []),
      ],
      discs: now.up ? [{ at: here, r: 15 }] : [],
    },
  );
  const dates = (ends ?? []).flatMap(({ label }, i) => {
    const spot = spots[i];
    return spot ? [{ label, spot }] : [];
  });
  return { r, box, center, at, now, here, events, sides, curves, dates };
}
