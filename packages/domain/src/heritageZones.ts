import type { HeritageZones } from '@pinvi/schemas';

/** 밝은 지도, 어두운 지도, 위성사진 어디에서나 보이게 흰 바탕선 위에 그린다. */
export const HERITAGE_ZONE_LINES = {
  designated: { title: '지정구역', color: '#D32F2F', width: 2.5 },
  buffer: { title: '보호구역', color: '#1F1F1F', width: 2, dash: [2, 3] },
  casing: { color: '#FFFFFF', extra: 2.5 },
} as const;

export type ZoneLines = {
  type: 'Feature';
  properties: Record<string, never>;
  geometry: { type: 'MultiLineString'; coordinates: [number, number][][] };
};

export type ZoneKind = 'designated' | 'buffer';
export type HeritageZoneLines = Record<ZoneKind, ZoneLines | null>;

/** 구역의 긴 쪽이 화면에서 이보다 작으면(px) 이름을 숨긴다. 작은 구역을 이름이 덮지 않게 한다. */
const LABEL_MIN_SIZE = 64;
/** 줌 0의 세계 폭(px). */
const WORLD_SIZE = 512;

/**
 * 이름을 적을 자리. 지정구역은 가장 남쪽의 아래, 보호구역은 가장 북쪽의 위다. 두 이름이 서로와 가운데의 장소 표식을 가리지 않는다.
 * `minZoom`보다 작게 보일 때는 숨긴다.
 */
export function zoneLabel(
  kind: ZoneKind,
  { geometry }: ZoneLines,
): { at: [number, number]; anchor: 'top' | 'bottom'; minZoom: number } {
  const points = geometry.coordinates.flat();
  const south = points.reduce((low, point) => (point[1] < low[1] ? point : low));
  const north = points.reduce((high, point) => (point[1] > high[1] ? point : high));
  const west = points.reduce((min, [lon]) => Math.min(min, lon), Infinity);
  const east = points.reduce((max, [lon]) => Math.max(max, lon), -Infinity);
  const width = (east - west) / 360;
  const height = (north[1] - south[1]) / 360 / Math.cos((south[1] * Math.PI) / 180);
  return {
    ...(kind === 'designated' ? { at: south, anchor: 'top' } : { at: north, anchor: 'bottom' }),
    minZoom: Math.log2(LABEL_MIN_SIZE / (WORLD_SIZE * Math.max(width, height))),
  };
}

export const ZONES_FAILED_TEXT = '구역을 지도에 표시하지 못했습니다.';

/** 지도에 그린 선의 뜻. 그리지 않았으면 쓰지 않는다. */
export function zoneLegend({ designated, buffer }: HeritageZoneLines): string {
  const lines = [designated && '빨간 선은 지정구역', buffer && '검은 점선은 보호구역'];
  return `${lines.filter(Boolean).join(', ')}입니다. 지도의 선은 참고용이며 법적 효력이 없습니다.`;
}

/** 구역의 면을 선으로 바꾼다. 안을 칠하지 않아 아래의 지도와 표시가 그대로 보인다. 없는 종류는 `null`이고, 그릴 것이 하나도 없으면 통째로 `null`이다. */
export function heritageZoneLines({ zones }: HeritageZones): HeritageZoneLines | null {
  const lines = (kind: ZoneKind): ZoneLines | null => {
    const coordinates = zones
      .filter(({ zone }) => zone === kind)
      .flatMap(({ geometry }) => geometry.coordinates.flat())
      .map((ring) => ring.map(([lon, lat]): [number, number] => [lon, lat]));
    return coordinates.length
      ? { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates } }
      : null;
  };
  const found = { designated: lines('designated'), buffer: lines('buffer') };
  return found.designated || found.buffer ? found : null;
}
