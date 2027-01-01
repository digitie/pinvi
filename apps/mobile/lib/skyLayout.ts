import {
  boxAround,
  placeCurveLabels,
  readSky,
  ringSpot,
  skyEnds,
  SKY_SIDES,
  type yearEnds,
  type SkyDay,
  type SkyPosition,
  type SkySpot,
} from '@pinvi/domain';
import type { Coord } from '@pinvi/schemas';
import { ringRadius, SKY_MARGIN, TUCK, type SkyState } from './sky';

export const PILL = { width: 92, height: 28 };
/** '월몰 다음 날 01:51' */
const LONG_PILL = 146;
export const SIDE_LABEL = { width: 22, height: 22 };
export const DATE_LABEL = { width: 72, height: 22 };
/** 지도 아래쪽 왼편의 단추와 오른편의 축척·출처가 차지하는 자리(지도의 아래 모서리 기준). */
export const MAP_BUTTONS = { width: 128, height: 76 + TUCK };
export const MAP_CREDIT = { width: 200, height: 52 + TUCK };

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));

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
  const at = (point: SkyPosition, radius = r): SkySpot => {
    const [x, y] = ringSpot(point, radius, bearing);
    return [center[0] + x, center[1] + y];
  };
  const now = readSky(body, day, date, minute, lat, lon);
  const here = at(now);
  const events = skyEnds(body, day).map((event) => {
    const point = at({ ...event, altitude: 0 });
    const [x, y] = point;
    const width = event.label.length > 9 ? LONG_PILL : PILL.width;
    return {
      ...event,
      point,
      width,
      x: clamp(x + (x > center[0] ? 14 : -14) - width / 2, box.width - width),
      y: clamp(y - 26 - PILL.height / 2, box.height - PILL.height),
    };
  });
  const pills = events.map(({ x, y, width }) => ({ x, y, width, height: PILL.height }));
  const sides = SKY_SIDES.map((name, i) => ({
    name,
    spot: at({ azimuth: i * 90, altitude: 0 }, r + 14),
  }))
    // 시각을 적은 자리와 겹치면 방위 글자를 뺀다.
    .filter(
      ({ spot: [x, y] }) =>
        !pills.some(
          (pill) =>
            x > pill.x - 14 &&
            x < pill.x + pill.width + 14 &&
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
        ...sides.map(({ spot }) => boxAround(spot, SIDE_LABEL)),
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
