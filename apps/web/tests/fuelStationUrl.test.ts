import type { FuelStationItem, FuelStationPriceDistributionResponse } from '@pinvi/schemas';
import { expect, it, vi } from 'vitest';
import { fuelStationUrl, stationShareLink } from '@/lib/fuelStationUrl';

const origin = 'https://pinvi.example.com';
const coord = { lon: 127.123, lat: 36.765 };

// Transport 위젯의 sharing.test.ts와 웹의 fuel-station-share.test.ts가 같은 예시를 검사한다.
it.each(['B027', 'D047', 'B034', 'K015'])('%s 공유에는 공개 키와 목적지 좌표, 유종만 넣는다', (product) => {
  const source = origin + '?origin=37,128&price=1500&token=private';
  const url = new URL(fuelStationUrl(source, '128', coord, product)!);
  expect(url.pathname + url.search).toBe(
    `/?latitude=36.765&longitude=127.123&product=${product}&station=128`,
  );
  expect(url.hash).toBe('');
});

it('HTTPS의 pinvi 호스트만 같은 도메인의 fuel로 바꾼다', () => {
  const url = new URL(fuelStationUrl(origin, '128', coord, 'B027')!);
  expect(url.origin).toBe('https://fuel.example.com');
  for (const host of ['http://pinvi.example.com', 'https://other.example.com', 'http://localhost']) {
    expect(fuelStationUrl(host, '128', coord, 'B027')).toBeNull();
  }
});

it.each(['0', '0128', 'A0012468', '9007199254740992'])('공개 키 %s를 거절한다', (key) => {
  expect(fuelStationUrl(origin, key, coord, 'B027')).toBeNull();
});

it('가장 큰 안전 정수까지 공유하고 알 수 없는 유종은 거절한다', () => {
  const key = String(Number.MAX_SAFE_INTEGER);
  expect(new URL(fuelStationUrl(origin, key, coord, 'B027')!).searchParams.get('station')).toBe(key);
  expect(fuelStationUrl(origin, '128', coord, 'C004')).toBeNull();
});

it.each([
  [31.999, 127.123],
  [39.501, 127.123],
  [36.765, 123.999],
  [36.765, 132.001],
  [NaN, 127.123],
  [36.765, NaN],
  [Infinity, 127.123],
  [36.765, -Infinity],
])('수신 범위 밖이거나 유한하지 않은 좌표 %s, %s는 공유하지 않는다', (lat, lon) => {
  expect(fuelStationUrl(origin, '128', { lat, lon }, 'B027')).toBeNull();
});

it.each([
  [32, 124],
  [39.5, 132],
])('경계 좌표 %s, %s도 정확하게 공유한다', (lat, lon) => {
  const url = new URL(fuelStationUrl(origin, '128', { lat, lon }, 'B027')!);
  expect(url.search).toBe(`?latitude=${lat}&longitude=${lon}&product=B027&station=128`);
});

it('선택한 주유소와 응답의 원천 키가 일치할 때만 공개 키로 연결한다', () => {
  const item: FuelStationItem = {
    feature_id: 'fuel-1',
    category: '주유소',
    marker_icon: 'fuel',
    marker_color: 'green',
    coord,
    layer: 'fuel_station',
    name: '선택한 주유소',
    address: {},
    natural_key: ' A0012468 ',
    prices: [],
  };
  const response: FuelStationPriceDistributionResponse = {
    station_id: 'A0012468',
    public_station_key: '128',
    station: { name: item.name },
    stale: false,
    distribution: { product_code: 'D047', update_pending: false, minimum_sample: 3, grade_rule: [] },
  };
  vi.stubGlobal('location', { ...window.location, origin });
  try {
    expect(stationShareLink(item, response)).toBe(
      'https://fuel.example.com/?latitude=36.765&longitude=127.123&product=D047&station=128',
    );
    expect(stationShareLink(item, { ...response, station_id: 'A0012469' })).toBeNull();
    expect(stationShareLink(item, { ...response, public_station_key: null })).toBeNull();
    expect(stationShareLink({ ...item, coord: null }, response)).toBeNull();
    expect(stationShareLink({ ...item, coord: { ...coord, lat: 40 } }, response)).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});
