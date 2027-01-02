import { HeritageZonesSchema } from '@pinvi/schemas';
import { describe, expect, it } from 'vitest';
import { heritageZoneLines, zoneLabel, zoneLegend } from './heritageZones';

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
    const lines = heritageZoneLines(zones)!;
    const { designated, buffer } = lines;
    expect(designated?.geometry.coordinates.map((ring) => ring[0])).toEqual([
      [126, 37],
      [127, 37],
      [128, 37],
    ]);
    expect(buffer?.geometry.coordinates).toHaveLength(1);
    expect(zoneLegend(lines)).toBe(
      '빨간 선은 지정구역, 검은 점선은 보호구역입니다. 지도의 선은 참고용이며 법적 효력이 없습니다.',
    );
  });

  it('없는 종류는 그리지 않고 말하지도 않는다', () => {
    expect(heritageZoneLines({ zones: [] })).toBeNull();
    const only = heritageZoneLines(
      HeritageZonesSchema.parse({ zones: [zone('buffer', [square(126)])] }),
    )!;
    expect(only.designated).toBeNull();
    expect(zoneLegend(only)).toMatch(/^검은 점선은 보호구역입니다/);
  });

  it('지정구역의 이름은 남쪽 아래, 보호구역의 이름은 북쪽 위에 적는다', () => {
    const lines = heritageZoneLines(
      HeritageZonesSchema.parse({
        zones: [zone('designated', [square(126)]), zone('buffer', [square(126)])],
      }),
    )!;
    expect(zoneLabel('designated', lines.designated!)).toMatchObject({
      at: [126, 37],
      anchor: 'top',
    });
    expect(zoneLabel('buffer', lines.buffer!)).toMatchObject({ at: [127, 38], anchor: 'bottom' });
  });

  it('긴 쪽이 64px보다 작게 보이는 확대에서는 이름을 숨긴다', () => {
    // 폭 0.001도(약 88m)는 줌 15에서 약 47px, 16에서 약 93px이다.
    const [lon, lat] = [127, 37.5];
    const ring = [
      [lon, lat],
      [lon + 0.001, lat],
      [lon + 0.001, lat + 0.0002],
      [lon, lat],
    ];
    const { designated } = heritageZoneLines(
      HeritageZonesSchema.parse({ zones: [zone('designated', [ring])] }),
    )!;
    const { minZoom } = zoneLabel('designated', designated!);
    expect(minZoom).toBeGreaterThan(15);
    expect(minZoom).toBeLessThan(16);
  });
});
