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

/** 이름을 적을 자리. 구역의 가장 남쪽이라 글자가 선 아래에 놓이고, 가운데의 장소 표식과 겹치지 않는다. */
export function zoneLabelAt({ geometry }: ZoneLines): [number, number] {
  return geometry.coordinates.flat().reduce((low, point) => (point[1] < low[1] ? point : low));
}

/** 구역의 면을 선으로 바꾼다. 안을 칠하지 않아 아래의 지도와 표시가 그대로 보인다. 없는 종류는 `null`이다. */
export function heritageZoneLines({
  zones,
}: HeritageZones): Record<'designated' | 'buffer', ZoneLines | null> {
  const lines = (kind: 'designated' | 'buffer'): ZoneLines | null => {
    const coordinates = zones
      .filter(({ zone }) => zone === kind)
      .flatMap(({ geometry }) => geometry.coordinates.flat())
      .map((ring) => ring.map(([lon, lat]): [number, number] => [lon, lat]));
    return coordinates.length
      ? { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates } }
      : null;
  };
  return { designated: lines('designated'), buffer: lines('buffer') };
}
