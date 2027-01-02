import type { HeritageZoneLines } from '@pinvi/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapLibreMap } from '../components/map/vworldPrimitives';
import { fitZones, zoneView } from '../lib/zoneFit';

const square = (lon: number, lat: number, half: number): HeritageZoneLines => ({
  buffer: null,
  designated: {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'MultiLineString',
      coordinates: [
        [
          [lon - half, lat - half],
          [lon + half, lat - half],
          [lon + half, lat + half],
          [lon - half, lat + half],
          [lon - half, lat - half],
        ],
      ],
    },
  },
});
const SIZE = { width: 1000, height: 800 };
const AREA = { left: 450, top: 120, right: 900, bottom: 740 };
const HERE = { center: [127, 37.5] as [number, number], zoom: 11 };

/** 그 자리에서 본 점의 화면 위치. 기울임 없는 웹 메르카토르를 따로 계산한다. */
function seenAt([lon, lat]: [number, number], view: typeof HERE, bearing = 0) {
  const world = 512 * 2 ** view.zoom;
  const y = (value: number) => Math.asinh(Math.tan((value * Math.PI) / 180)) / (2 * Math.PI);
  const east = ((lon - view.center[0]) / 360) * world;
  const south = (y(view.center[1]) - y(lat)) * world;
  const turn = (bearing * Math.PI) / 180;
  return [
    SIZE.width / 2 + east * Math.cos(turn) + south * Math.sin(turn),
    SIZE.height / 2 - east * Math.sin(turn) + south * Math.cos(turn),
  ] as const;
}

describe('zoneView', () => {
  it.each([0, 40, 180])('지도를 %i도 돌려도 구역이 빈 자리에 모두 들어온다', (bearing) => {
    const zone = square(127.02, 37.52, 0.002);
    const to = zoneView(zone, AREA, SIZE, HERE, bearing)!;
    const spots = zone.designated!.geometry.coordinates[0]!.map((at) => seenAt(at, to, bearing));
    const xs = spots.map(([x]) => x);
    const ys = spots.map(([, y]) => y);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(AREA.left - 0.5);
    expect(Math.max(...xs)).toBeLessThanOrEqual(AREA.right + 0.5);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(AREA.top - 0.5);
    expect(Math.max(...ys)).toBeLessThanOrEqual(AREA.bottom + 0.5);
    // 빈 자리의 가운데에 꽉 차게 놓는다.
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(675, 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(450, 0);
  });

  it('아주 작은 구역은 확대 18까지만 키운다', () => {
    expect(zoneView(square(127, 37.5, 0.00001), AREA, SIZE, HERE)?.zoom).toBe(18);
  });

  it('이미 모두, 충분히 크게 보이면 옮기지 않는다', () => {
    const zone = square(127, 37.5, 0.002);
    const best = zoneView(zone, AREA, SIZE, HERE)!;
    expect(zoneView(zone, AREA, SIZE, best)).toBeNull();
    // 반보다 조금 크게 보이는 것까지 둔다.
    expect(zoneView(zone, AREA, SIZE, { ...best, zoom: best.zoom - 0.9 })).toBeNull();
    expect(zoneView(zone, AREA, SIZE, { ...best, zoom: best.zoom - 1.2 })).not.toBeNull();
    // 크지만 상세 밑에 걸친 것은 옮긴다.
    expect(zoneView(zone, AREA, SIZE, { ...best, center: [127, 37.5] })).not.toBeNull();
  });

  it('놓을 자리가 거의 없으면 옮기지 않는다', () => {
    const zone = square(127, 37.5, 0.002);
    expect(zoneView(zone, { ...AREA, bottom: 150 }, SIZE, HERE)).toBeNull();
  });
});

describe('fitZones', () => {
  const box = (left: number, top: number, right: number, bottom: number) =>
    ({ left, top, right, bottom, width: right - left, height: bottom - top }) as DOMRect;
  const place = (html: string, rects: Record<string, DOMRect>) => {
    document.body.innerHTML = `<div data-map-fit-boundary><div id="map"></div>${html}</div>`;
    for (const [selector, rect] of Object.entries(rects))
      document.querySelector(selector)!.getBoundingClientRect = () => rect;
  };
  const easeTo = vi.fn();
  const map = () =>
    ({
      getContainer: () => document.querySelector('#map'),
      getCenter: () => ({ lng: 127, lat: 37.5 }),
      getZoom: () => 11,
      getBearing: () => 0,
      isMoving: () => false,
      easeTo,
    }) as unknown as MapLibreMap;
  const moved = vi.fn();
  const zone = square(127, 37.5, 0.002);
  /** 옮긴 지도에서 구역이 차지하는 세로 자리. */
  const rows = (size: { width: number; height: number }) => {
    const to = easeTo.mock.calls[0]![0] as typeof HERE;
    const ys = zone.designated!.geometry.coordinates[0]!.map(
      (at) => seenAt(at, to)[1] - SIZE.height / 2 + size.height / 2,
    );
    return [Math.min(...ys), Math.max(...ys)] as const;
  };
  beforeEach(() => {
    easeTo.mockReset();
    moved.mockReset();
    vi.stubGlobal('innerHeight', 844);
  });

  it('휴대폰에서는 검색 줄 아래, 올라온 상세와 축척 위에 놓는다', () => {
    place(
      '<i data-map-overlay></i><i data-map-fit-bottom></i><i class="maplibregl-ctrl-scale"></i>',
      {
        '#map': box(0, 0, 390, 780),
        '[data-map-overlay]': box(12, 12, 378, 110),
        '[data-map-fit-bottom]': box(0, 464, 390, 844),
        '.maplibregl-ctrl-scale': box(40, 440, 140, 456),
      },
    );
    fitZones(map(), zone, moved);
    const [top, bottom] = rows({ width: 390, height: 780 });
    expect(top).toBeGreaterThanOrEqual(110);
    expect(bottom).toBeLessThanOrEqual(440 - 20);
    expect(moved).toHaveBeenCalledOnce();
  });

  it('상세를 전체 높이로 올려 두었으면 내렸을 때 보일 자리에 맞춘다', () => {
    place('<i data-docked="false" data-expanded="true"></i>', { '#map': box(0, 0, 390, 780) });
    fitZones(map(), zone, moved);
    expect(rows({ width: 390, height: 780 })[1]).toBeLessThanOrEqual(464);
  });

  it('검색 줄과 상세 사이가 좁으면 옮기지 않는다', () => {
    place('<i data-map-overlay></i><i data-map-fit-bottom></i>', {
      '#map': box(0, 0, 844, 390),
      '[data-map-overlay]': box(12, 72, 832, 119),
      '[data-map-fit-bottom]': box(100, 215, 740, 390),
    });
    fitZones(map(), zone, moved);
    expect(easeTo).not.toHaveBeenCalled();
  });

  it('지도가 보이지 않으면 아무것도 하지 않는다', () => {
    place('', { '#map': box(0, 0, 0, 0) });
    fitZones(map(), zone, moved);
    expect(easeTo).not.toHaveBeenCalled();
    expect(moved).not.toHaveBeenCalled();
  });
});
