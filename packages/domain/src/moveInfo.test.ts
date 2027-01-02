import { expect, it } from 'vitest';
import {
  busHours,
  carsLabel,
  departureView,
  facilityRows,
  lotOrder,
  lotSpaces,
  lotsTitle,
  monthRows,
  routeBoard,
  seenAt,
  shortestLabel,
  stopNote,
  vesselNote,
} from './moveInfo';

const NOW = Date.parse('2026-12-20T14:30:00+09:00');
const ago = (minutes: number, extra = {}) => ({
  observed_at: new Date(NOW - minutes * 60_000).toISOString(),
  collected_at: null,
  is_stale: false,
  ...extra,
});

it('15분까지는 기준 시각, 그 뒤는 몇 분 전 값, 1시간이 지나면 보이지 않는다', () => {
  expect(seenAt(ago(15), NOW)).toEqual({ stale: false, label: '14:15 기준' });
  expect(seenAt(ago(16), NOW)).toEqual({ stale: true, label: '16분 전 값' });
  expect(seenAt(ago(60), NOW)).toEqual({ stale: true, label: '60분 전 값' });
  expect(seenAt(ago(61), NOW)).toBeNull();
  expect(seenAt(ago(-30), NOW)).toBeNull();
  expect(seenAt(ago(0, { observed_at: null }), NOW)).toBeNull();
  expect(seenAt(ago(3, { is_stale: true }), NOW)).toEqual({ stale: true, label: '3분 전 값' });
});

const gate = (terminal: 'T1' | 'T2', name: string, wait: number | null, extra = {}) => ({
  ...ago(3),
  terminal,
  gate_id: name,
  name,
  wait_minutes: wait,
  wait_over_limit: false,
  operating_hours: null,
  smart_pass_only: false,
  ...extra,
});
const empty = { airport_code: 'ICN', congestion: null, process_time: null, departure_gates: [] };

it('인천은 터미널마다 가장 짧은 출국장을 고르고 스마트패스 전용과 모르는 곳은 뺀다', () => {
  const view = departureView(
    {
      ...empty,
      departure_gates: [
        gate('T1', '2번 출국장', 12),
        gate('T1', '3번 출국장', 5, { smart_pass_only: true }),
        gate('T1', '4번 출국장', null),
        gate('T2', '1번 출국장', null, { wait_over_limit: true }),
        gate('T2', '2번 출국장', 1, ago(90)),
      ],
    },
    NOW,
  );
  expect(view?.kind === 'gates' && view.shortest.map(({ name }) => name)).toEqual([
    '2번 출국장',
    '1번 출국장',
  ]);
  expect(view?.kind === 'gates' && view.gates).toHaveLength(4);
  expect(departureView(empty, NOW)).toBeNull();
});

it('쉬는 공항의 걸리는 시간은 칸을 만들지 않는다', () => {
  const process = { ...ago(3), operating: false, total_seconds: 1500, sections: [] };
  expect(departureView({ ...empty, process_time: process }, NOW)).toBeNull();
  expect(
    departureView({ ...empty, process_time: { ...process, operating: true } }, NOW),
  ).toMatchObject({ cells: [{ label: '체크인부터 탑승까지', value: '약 25분' }] });
});

it('차량 0대와 모르는 것을 구별하고 있는 출처만 적는다', () => {
  expect([null, 0, 40].map(carsLabel)).toEqual([
    null,
    '차량은 싣지 않아요',
    '차량 40대까지 싣는 배',
  ]);
  const boat = { vehicle_capacity: null, booking_url: null } as Parameters<
    typeof vesselNote
  >[0][number];
  expect(vesselNote([boat])).toBeNull();
  expect(vesselNote([{ ...boat, booking_url: 'https://example.com' }])).toBe(
    '출처: 경상북도(예약처)',
  );
});

it('항로는 다닌 기록으로 나누고 들르는 항구가 없는 항로와 세지 않은 달은 뺀다', () => {
  const stop = { port_name: '섬', stops_forward: true, stops_reverse: false };
  const month = (planned: number | null) => ({
    month: '202612',
    planned_sailings: planned,
    operated_sailings: 0,
    weather_cancellations: null,
  });
  const route = (code: string, recently: boolean | null, stops = [stop]) => ({
    licensed_route_code: code,
    licensed_route_name: null,
    recently_operated: recently,
    monthly: [month(null), month(3)],
    services: [{ name: null, stops }],
  });
  const board = routeBoard([route('A', true), route('B', null), route('C', true, [])]);
  expect(board.known.map((row) => row.licensed_route_code)).toEqual(['A']);
  expect(board.unknown.map((row) => row.licensed_route_code)).toEqual(['B']);
  expect(stopNote(stop)).toBe('갈 때만');
  expect(stopNote({ ...stop, stops_reverse: null })).toBeNull();
  expect(monthRows(board.known[0]!)).toEqual([
    { month: '2026년 12월', planned: '3', operated: '0', weather: '모름' },
  ]);
});

it('주소가 같은 시·군의 주차장을 앞에 두고, 견줄 주소가 없으면 순서를 두지 않는다', () => {
  const lot = (name: string, address: string | null) => ({
    provider_id: name,
    name,
    address,
    capacity: null,
    large_spaces: null,
    small_spaces: null,
  });
  const lots = [lot('가', '전북 남원시 1'), lot('나', null), lot('다', '전남 구례군 2')];
  const order = (address: string | null) => {
    const { near, lots: rows } = lotOrder(lots, address);
    return [near, rows.map((row) => row.name).join('')];
  };
  expect(order('전남 구례군 산동면')).toEqual([true, '다가나']);
  expect(order('경남 산청군')).toEqual([false, '가나다']);
  expect(order(null)).toEqual([false, '가나다']);
});

it('빈 값은 글을 만들지 않는다', () => {
  const lot = { provider_id: '1', name: '주차장', address: null };
  expect(lotSpaces({ ...lot, capacity: null, large_spaces: null, small_spaces: null })).toBe('');
  expect(lotSpaces({ ...lot, capacity: 120, large_spaces: 0, small_spaces: 120 })).toBe(
    '모두 120면 · 대형 0, 소형 120',
  );
  const park = { park_id: 'x', reference_date: null, items: [] };
  expect(lotsTitle({ ...park, park_name: '솔빛' })).toBe('솔빛국립공원 주차장 0곳');
  expect(lotsTitle({ ...park, park_name: '솔빛국립공원' })).toBe('솔빛국립공원 주차장 0곳');
  expect(shortestLabel('3번 출국장 서쪽')).toBe('3번 출국장 서쪽이 가장 짧아요');
  expect(shortestLabel('3번 출국장 A')).toBe('3번 출국장 A가 가장 짧아요');
  expect(busHours({ first_time: null, last_time: '24:10' } as Parameters<typeof busHours>[0])).toBe(
    '막차 24:10',
  );
  const facility = {
    provider_id: '1',
    reference_date: null,
    name: '',
    route_name: '',
    facility_type: null,
    facility_capacity: null,
    ticket_office: null,
    berth_type: null,
  };
  expect(facilityRows([facility])).toEqual([]);
});
