import { HeritageZonesSchema } from '@pinvi/schemas';
import { describe, expect, it } from 'vitest';
import { heritageZoneLines, zoneLabelAt } from './heritageZones';

const square = (at: number) => [
  [at, 37],
  [at + 1, 37],
  [at + 1, 38],
  [at, 37],
];
const zone = (kind: string, ...polygons: number[][][][]) => ({
  title: '경복궁',
  zone: kind,
  geometry: { type: 'MultiPolygon', coordinates: polygons },
});

describe('heritageZoneLines', () => {
  it('종류마다 바깥 선과 안쪽 구멍의 선을 모두 모은다', () => {
    const zones = HeritageZonesSchema.parse({
      zones: [
        zone('designated', [square(126), square(127)]),
        zone('designated', [square(128)]),
        zone('buffer', [square(129)]),
      ],
    });
    const { designated, buffer } = heritageZoneLines(zones);
    expect(designated?.geometry.coordinates.map((ring) => ring[0])).toEqual([
      [126, 37],
      [127, 37],
      [128, 37],
    ]);
    expect(buffer?.geometry.coordinates).toHaveLength(1);
    expect(zoneLabelAt(buffer!)).toEqual([129, 37]);
  });

  it('없는 종류는 그리지 않는다', () => {
    expect(heritageZoneLines({ zones: [] })).toEqual({ designated: null, buffer: null });
  });
});
