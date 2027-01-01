import type { TripViewDay } from '@pinvi/schemas';
import { expect, it } from 'vitest';
import { skyPlaceOfDay } from './skyPlace';

const poi = (title: string | null, lat: number | null) => ({
  title,
  planned_arrival_at: null,
  feature: lat === null ? {} : { coord: { lat, lon: 128.9 } },
});
const day = (more: object) =>
  ({
    effective_date: '2027-01-16',
    rise_set: { status: 'success' },
    rise_set_reference: '경포대',
    pois: [poi('주문진', 37.9), poi('경포대', 37.8)],
    ...more,
  }) as unknown as TripViewDay;

it('이름과 좌표가 같은 장소를 고른다', () => {
  expect(skyPlaceOfDay(day({}))).toMatchObject({ name: '경포대', lat: 37.8, date: '2027-01-16' });
  // 이름이 맞는 장소의 좌표가 없으면 좌표가 있는 첫 장소의 이름과 좌표를 함께 쓴다.
  expect(skyPlaceOfDay(day({ pois: [poi('경포대', null), poi('주문진', 37.9)] }))).toMatchObject({
    name: '주문진',
    lat: 37.9,
  });
});

it('시각이나 좌표가 없으면 열 곳이 없다', () => {
  expect(skyPlaceOfDay(day({ rise_set: null }))).toBeNull();
  expect(skyPlaceOfDay(day({ rise_set_reference: null }))).toBeNull();
  expect(skyPlaceOfDay(day({ pois: [poi('경포대', null)] }))).toBeNull();
});
