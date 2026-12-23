import { describe, expect, it } from 'vitest';
import { amenityPlace, amenityPlaces, amenitySummary, shownAmenities } from '@/lib/stationAmenities';
import type { RailStationAmenity, RailStationAmenityItem } from '@pinvi/schemas';

const amenity = (
  items: RailStationAmenityItem[],
  extra: Partial<RailStationAmenity> = {},
): RailStationAmenity => ({ code: 'toilet', name: '화장실', status: 'listed', items, ...extra });

describe('시설 하나의 위치', () => {
  it.each<[RailStationAmenityItem, string, string]>([
    [
      {
        ground: '지하',
        floor: '1',
        end_ground: '지상',
        end_floor: '1',
        exit_number: '1',
        capacity: '11',
      },
      '지하 1층 ↔ 지상 1층',
      '1번 출구 · 11인승',
    ],
    // 숫자가 아닌 층·출구는 원문 그대로다.
    [{ ground: '지상', floor: 'M1', exit_number: '1,2' }, '지상 M1', '1,2'],
    [{ gate: '내부', location: '대합실', exit_number: '-' }, '개찰구 안', '대합실'],
    [
      { facility_name: '우리은행', floor: '1', operating_hours: '05:30~24:00', fee: '무료' },
      '우리은행',
      '1층 · 05:30~24:00 · 요금 무료',
    ],
    [{ location: '4번 승강장', quantity: '3' }, '4번 승강장', '3개'],
    [{ phone_number: '02-000-0000' }, '위치 자료 없음', '02-000-0000'],
  ])('%j', (item, title, detail) => {
    expect(amenityPlace(item)).toEqual({ title, detail });
  });
});

it('같은 설명의 시설도 key가 다르다', () => {
  const keys = amenityPlaces([{ floor: '1' }, { floor: '1' }, { floor: '2' }]).map((p) => p.key);
  expect(new Set(keys).size).toBe(3);
});

describe('접힌 줄', () => {
  it.each<[RailStationAmenityItem[], string]>([
    [[], '자료 없음'],
    [[{ ground: '지하', floor: '1' }], '지하 1층'],
    [[{ ground: '지하', floor: '1', end_floor: '2' }], '1곳'],
    [[{ gate: '외부' }], '개찰구 밖 1곳'],
    // 안팎을 모르는 화장실이 섞이면 곳 수만 센다.
    [[{ gate: '외부' }, {}], '2곳'],
  ])('%j', (items, text) => {
    expect(amenitySummary(amenity(items))).toBe(text);
  });
});

it('기준일은 이 역의 자료 가운데 가장 이른 날이다', () => {
  const shown = shownAmenities([
    amenity([{}], { reference_date: '2026-06-30' }),
    amenity([{}], { code: 'atm', reference_date: '2025-12-31' }),
    amenity([], { code: 'locker', reference_date: '2020-01-01' }),
  ]);
  expect(shown?.referenceDate).toBe('2025-12-31');
});
