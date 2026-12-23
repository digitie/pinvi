import { expect, it } from 'vitest';
import { stationFeature } from '@/lib/stationFeature';

const station = { featureId: 'f-1', lineKey: null, lngLat: [127, 37.5] as [number, number] };

it('옆 역의 이름에 "역"을 한 번만 붙이고, 좌표를 모르면 그리지 않는다', () => {
  expect(stationFeature({ ...station, name: '시청' })).toMatchObject({
    feature_id: 'f-1',
    name: '시청역',
    coord: { lon: 127, lat: 37.5 },
  });
  expect(stationFeature({ ...station, name: '서울역' })?.name).toBe('서울역');
  expect(stationFeature({ ...station, name: '시청', lngLat: null })).toBeNull();
});
