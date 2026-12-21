import { expect, it } from 'vitest';
import { WeatherMarkersInBoundsResponseSchema } from './weather-map';

it('화면 마커는 Weather의 내부 Feature 필드 없이 location_id로 표시한다', () => {
  const marker = {
    location_id: 'loc-1',
    name: '서울 중구',
    coord: { lon: 127, lat: 37.5 },
    temperature_c: 23.5,
    condition: 'cloudy',
    provider: 'python-kma-api',
  };
  const viewport = {
    items: [marker],
    zoom: 10,
    bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
  };
  expect(WeatherMarkersInBoundsResponseSchema.parse(viewport)).toEqual(viewport);
  expect(
    WeatherMarkersInBoundsResponseSchema.safeParse({
      ...viewport,
      items: [{ ...marker, location_id: undefined, feature_id: 'internal' }],
    }).success,
  ).toBe(false);
});
