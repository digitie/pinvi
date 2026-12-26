import { expect, it } from 'vitest';
import { matchParkingLot, MobilityPageSchema } from './mobility';

const site = { provider_id: '1', name: '주차장', address: '서울 종로구', latitude: null, longitude: null };
const lot = {
  ...site,
  source: '15099883',
  capacity: 10,
  available_spaces: 0,
  availability_collected_at: '2026-12-20T02:00:00Z',
  free_minutes: null,
};
const page = { dataset: 'parking-live', collected_at: '2026-12-20T02:00:00Z', has_more: false, items: [lot] };
const place = { name: site.name, address_line: site.address };

it('만차와 결측을 구분하고 이름과 주소가 유일할 때만 연결한다', () => {
  const parsed = MobilityPageSchema.parse(page);
  expect(matchParkingLot(parsed, place, 0)?.available_spaces).toBe(0);
  expect(matchParkingLot(parsed, place, 0)?.free_minutes).toBeNull();
  expect(matchParkingLot(parsed, place, 10)).toBeNull();
  expect(matchParkingLot(parsed, { ...place, address_line: null }, 0)).toBeNull();
  expect(matchParkingLot({ ...parsed, has_more: true }, place, 0)).toBeNull();
  const duplicate = MobilityPageSchema.parse({ ...page, items: [lot, lot] });
  expect(matchParkingLot(duplicate, place, 0)).toBeNull();
});

it('충전기 상태를 보존하고 휴게소는 졸음쉼터 목록에서 거부한다', () => {
  const charger = { id: '01', kind: null, kw: 50, status: '3', updated: null };
  const ev = {
    ...site,
    operator: null,
    hours: null,
    total: 1,
    available: 0,
    max_kw: 50,
    chargers: [charger],
  };
  expect(MobilityPageSchema.parse({ ...page, dataset: 'ev', items: [ev] }).items).toEqual([ev]);
  expect(MobilityPageSchema.safeParse({ ...page, dataset: 'shelters', items: [lot] }).success).toBe(false);
});
