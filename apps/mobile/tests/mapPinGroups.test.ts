import { expect, it } from 'vitest';
import { groupMapPins, overlappingPins } from '../components/mapPinGroups';
import type { PlatformMarkerItem } from '../components/VWorldMap.types';

const pin = (id: string, lon: number, lat = 37): PlatformMarkerItem => ({
  id,
  coordinate: [lon, lat],
});

it('격자 경계 양쪽의 이웃만 묶고 가로로 이어진 먼 핀은 남긴다', () => {
  const step = 360 / (512 * 2 ** 10);
  const a = pin('poi:a', (3800 * 48 - 1) * step);
  const b = pin('feature:b', a.coordinate[0] + 40 * step);
  const c = pin('transport:c', a.coordinate[0] + 80 * step);
  const { markers, groups } = groupMapPins([a, b, c], 10);
  expect(markers).toHaveLength(2);
  expect(markers[0]).toMatchObject({ groupCount: 2, ariaLabel: '2곳 확대' });
  expect(groups.get(markers[0]!.id)).toEqual([a, b]);
  expect(markers[1]).toBe(c);
  expect(groupMapPins([a, b, c], 11).markers).toEqual([a, b, c]);
});

it('선택한 핀·내 위치·검색 결과·서버 묶음은 합산하지 않는다', () => {
  const keep = [
    { ...pin('poi:a', 127), selected: true },
    pin('me', 127),
    pin('search-result', 127),
    { ...pin('cluster:key', 127), groupCount: 8 },
  ];
  const { markers } = groupMapPins([...keep, pin('b', 127), pin('c', 127)], 7);
  expect(markers.slice(0, 4)).toEqual(keep);
  expect(markers[4]?.groupCount).toBe(2);
});

it('상세 배율에서는 같은 좌표도 개별 핀을 유지하고 겹친 후보만 찾는다', () => {
  const a = pin('a', 127);
  const b = pin('b', 127);
  const pins = [a, b, pin('far', 127, 37.01)];
  expect(groupMapPins(pins, 15).markers).toBe(pins);
  expect(overlappingPins(pins, a, 15)).toEqual([a, b]);
});
