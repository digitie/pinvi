import { describe, expect, it } from 'vitest';
import { skyDay, yearEnds } from '@pinvi/domain';
import { DATE_LABEL, MAP_BUTTONS, MAP_CREDIT, PILL, SIDE_LABEL, skyLayout } from '../lib/skyLayout';

const PLACES = [
  { lat: 37.69, lon: 129.03 },
  { lat: 33.24, lon: 126.56 },
];
const DATES = ['2027-01-01', '2027-03-20', '2027-06-21', '2027-08-15', '2027-10-10', '2027-12-22'];
const SIZES = [
  { width: 411, height: 285, inset: 52 },
  { width: 412, height: 320, inset: 24 },
  { width: 360, height: 280, inset: 24 },
  { width: 800, height: 560, inset: 24 },
];

type Box = { x: number; y: number; width: number; height: number };
const around = (
  [x, y]: [number, number],
  { width, height }: { width: number; height: number },
) => ({
  x: x - width / 2,
  y: y - height / 2,
  width,
  height,
});
const hit = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const near = ([x, y]: [number, number], box: Box) =>
  Math.hypot(
    Math.max(box.x - x, 0, x - box.x - box.width),
    Math.max(box.y - y, 0, y - box.y - box.height),
  );

describe('한 해 범위의 날짜 글자', () => {
  it('하루의 어느 시각, 어느 철, 어느 방위에서도 해·방향선·다른 글자를 가리지 않는다', () => {
    let all = 0;
    let missing = 0;
    const upright: string[] = [];
    const faults: string[] = [];
    for (const place of PLACES)
      for (const date of DATES) {
        const day = skyDay('sun', date, place.lat, place.lon);
        const ends = yearEnds('2027', place.lat, place.lon);
        for (const size of SIZES)
          for (const bearing of [0, 65, 180, 290])
            for (let minute = 0; minute < 1440; minute += 20) {
              const state = {
                body: 'sun' as const,
                date,
                minute,
                bearing,
                size,
                inset: size.inset,
              };
              const { now, here, center, events, sides, dates, box } = skyLayout(
                state,
                day,
                ends,
                place,
              );
              all += 2;
              missing += 2 - dates.length;
              if (dates.length < 2 && !bearing && size.width > 400)
                upright.push(date + ' ' + minute);
              const boxes = dates.map(({ spot }) => around(spot, DATE_LABEL));
              const others = [
                ...events.map(({ x, y, width }) => ({ x, y, width, height: PILL.height })),
                ...sides.map(({ spot }) => around(spot, SIDE_LABEL)),
              ];
              const [left, bottom] = [
                center[0] - size.width / 2,
                center[1] + size.height / 2 + size.inset,
              ];
              others.push(
                { x: left, y: bottom - MAP_BUTTONS.height, ...MAP_BUTTONS },
                {
                  x: left + size.width - MAP_CREDIT.width,
                  y: bottom - MAP_CREDIT.height,
                  ...MAP_CREDIT,
                },
              );
              const lines = [...events.map(({ point }) => point), ...(now.up ? [here] : [])];
              const wrong = boxes.some(
                (label, i) =>
                  others.some((other) => hit(label, other)) ||
                  boxes.some((other, j) => i !== j && hit(label, other)) ||
                  (now.up && near(here, label) < 15) ||
                  lines.some((end) =>
                    Array.from({ length: 101 }, (_, n): [number, number] => [
                      center[0] + ((end[0] - center[0]) * n) / 100,
                      center[1] + ((end[1] - center[1]) * n) / 100,
                    ]).some((point) => near(point, label) < 5),
                  ) ||
                  label.x < 0 ||
                  label.x + label.width > box.width,
              );
              if (wrong) faults.push([date, size.width, bearing, minute].join(' '));
            }
      }
    // 자리가 없으면 적지 않는다. 흔한 크기에서 지도를 돌리지 않았으면 늘 둘 다 적고, 작은 화면에서 지도를 돌렸을 때 주로 빠진다.
    expect(upright).toEqual([]);
    expect(missing / all).toBeLessThan(0.05);
    expect(faults).toEqual([]);
  });
});
