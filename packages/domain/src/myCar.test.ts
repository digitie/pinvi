import { describe, expect, it } from 'vitest';
import type { CarVehicle, CarWarnings, MyCar } from '@pinvi/schemas';
import {
  carDayCard,
  carListText,
  carReadingTime,
  carWarningText,
  dayRegion,
  dayStraightKm,
  isCarCardDay,
  straightLineKm,
} from './myCar';

const NOW = Date.parse('2027-01-02T09:00:00+09:00');
const off: CarWarnings = {
  low_fuel: false,
  tire_pressure: false,
  lamp: false,
  smart_key_battery: false,
  washer_fluid: false,
  brake_oil: false,
  engine_oil: false,
  incomplete: false,
};
const car = (over: Partial<CarVehicle> = {}): CarVehicle => ({
  vehicle_id: '11111111-1111-4111-8111-111111111111',
  name: '시험 차',
  kind: 'ev',
  is_primary: true,
  fuel_type: null,
  range: { km: 168, at: '2027-01-02T08:12:00+09:00' },
  odometer: null,
  battery: null,
  charging: null,
  warnings: off,
  ...over,
});
const mine = (...cars: CarVehicle[]): MyCar => ({
  state: 'active',
  problem: null,
  read_at: null,
  cars,
});
const day = (date: string | null, ...features: unknown[]) =>
  ({
    date: null,
    effective_date: date,
    pois: features.map((feature) => ({ feature })),
  }) as unknown as Parameters<typeof carDayCard>[1];
const at = (lon: number, lat: number, road?: string) => ({
  coord: { lon, lat },
  address: road ? { road } : undefined,
});
const SEOUL = at(126.978, 37.5665, '서울특별시 중구 세종대로 110');
const BUSAN = at(129.0756, 35.1796, '부산광역시 연제구 중앙대로 1001');

describe('내 차 문구', () => {
  it('기준 시각은 오늘, 어제, 날짜로 적고 모르면 모른다고 적는다', () => {
    expect(carReadingTime('2027-01-01T23:12:00Z', NOW)).toBe('오늘 08:12 기준');
    expect(carReadingTime('2027-01-01T19:40:00+09:00', NOW)).toBe('어제 19:40 기준');
    expect(carReadingTime('2026-12-30T19:40:00+09:00', NOW)).toBe('2026년 12월 30일 19:40 기준');
    expect(carReadingTime('2027-01-01T00:10:00+09:00', NOW + 5 * 86_400_000)).toBe(
      '1월 1일 00:10 기준',
    );
    expect(carReadingTime(null, NOW)).toBe('기준 시각 확인 안 됨');
  });

  it('경고등은 모두 꺼졌다고 온 때만 없음이다', () => {
    expect(carWarningText(off)).toEqual({ text: '없음', tone: 'off' });
    expect(carWarningText({ ...off, lamp: null })).toEqual({ text: '확인 안 됨', tone: 'unknown' });
    expect(carWarningText({ ...off, lamp: null, low_fuel: true, engine_oil: true })).toEqual({
      text: '연료 부족, 엔진 오일, 일부 확인 안 됨',
      tone: 'on',
    });
    expect(carWarningText({ ...off, low_fuel: true }).text).toBe('연료 부족');
    // 이번에 답하지 않은 것이 있으면 앞에서 꺼졌더라도 없음이라고 하지 않는다.
    expect(carWarningText({ ...off, incomplete: true }).text).toBe('확인 안 됨');
    expect(carWarningText({ ...off, lamp: true, incomplete: true }).text).toBe(
      '등화 장치, 일부 확인 안 됨',
    );
  });

  it('읽지 못한 까닭은 값이 남아 있는지에 따라 적는다', () => {
    const at = '2027-01-02T08:12:00+09:00';
    const text = (problem: MyCar['problem'], readAt: string | null, ...cars: CarVehicle[]) =>
      carListText({ problem, read_at: readAt, cars })?.text;
    expect(text(null, at, car())).toBeUndefined();
    expect(text('unavailable', at, car())).toContain('마지막으로 읽은 값');
    expect(text('unavailable', null)).toBe(
      '현대자동차에서 차 정보를 읽지 못했습니다. 잠시 뒤 다시 읽어 주세요.',
    );
    expect(text('consent', null)).toContain('동의');
    // 목록을 받은 적이 없으면 차가 없다고 하지 않는다.
    expect(text(null, null)).toContain('아직 읽지 못했습니다');
    expect(text(null, at)).toBe('블루링크에 등록한 차가 없습니다.');
  });
});

describe('여행 일정의 차 카드', () => {
  it('직선거리는 장소를 차례로 이어 더하고 좌표 없는 장소는 건너뛴다', () => {
    expect(straightLineKm(SEOUL.coord, BUSAN.coord)).toBeCloseTo(325, 0);
    expect(dayStraightKm(day(null, SEOUL, {}, BUSAN, SEOUL))).toBeCloseTo(650, 0);
    expect(dayStraightKm(day(null, SEOUL, {}))).toBeNull();
  });

  it('당일과 전날에만 보인다', () => {
    const shown = (date: string | null) => isCarCardDay(day(date), NOW);
    expect(['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', null].map(shown)).toEqual([
      false,
      true,
      true,
      false,
      false,
    ]);
    // 한국 날짜로 센다 — UTC로는 아직 1일이다.
    expect(isCarCardDay(day('2027-01-03'), Date.parse('2027-01-02T00:30:00+09:00'))).toBe(true);
  });

  it('직선거리가 주행 가능 거리보다 길면 주의하고 차에 맞는 단추를 준다', () => {
    const far = day('2027-01-02', SEOUL, BUSAN);
    expect(carDayCard(mine(car()), far, NOW)).toEqual({
      tone: 'short',
      title: '도중에 충전해야 할 수 있습니다',
      lines: ['시험 차 주행 가능 168km, 오늘 08:12 기준', '이날 장소 사이 직선거리 325km'],
      action: { target: 'ev', label: '충전소 보기' },
    });
    expect(carDayCard(mine(car({ kind: 'gas' })), far, NOW)).toMatchObject({
      title: '도중에 주유해야 할 수 있습니다',
      action: { target: 'fuel', label: '주유소 보기' },
    });
    expect(carDayCard(mine(car({ kind: 'hydrogen' })), far, NOW)).toMatchObject({
      tone: 'short',
      action: null,
    });
  });

  it('넉넉하거나 비교할 수 없으면 주의하지 않는다', () => {
    const plenty = car({ range: { km: 1312, at: '2027-01-02T08:12:00+09:00' } });
    expect(carDayCard(mine(plenty), day('2027-01-03', SEOUL, BUSAN), NOW)).toEqual({
      tone: 'plain',
      title: '주행 가능 1,312km',
      lines: ['시험 차, 이날 장소 사이 직선거리 325km', '오늘 08:12 기준'],
      action: null,
    });
    expect(carDayCard(mine(car()), day('2027-01-02', SEOUL), NOW)?.lines[0]).toBe('시험 차');
    expect(carDayCard(mine(car({ range: null })), day('2027-01-02', SEOUL, BUSAN), NOW)).toEqual({
      tone: 'unknown',
      title: '주행 가능 거리 없음',
      lines: ['시험 차, 이날 장소 사이 직선거리 325km'],
      action: null,
    });
  });

  it('연결하지 않았거나 만료됐으면 보이지 않는다', () => {
    const today = day('2027-01-02', SEOUL, BUSAN);
    expect(carDayCard(null, today, NOW)).toBeNull();
    expect(carDayCard({ ...mine(car()), state: 'expired' }, today, NOW)).toBeNull();
    expect(carDayCard(mine(), today, NOW)).toBeNull();
    expect(carDayCard(mine(car({ is_primary: false })), today, NOW)).toBeNull();
  });

  it('충전소는 그날 마지막 장소의 시·군·구에서 찾는다', () => {
    expect(dayRegion(day(null, SEOUL, BUSAN))).toBe('연제구');
    expect(dayRegion(day(null, SEOUL, at(128.9, 37.7, '강원특별자치도 강릉시 율곡로 1')))).toBe(
      '강릉시',
    );
    expect(dayRegion(day(null, SEOUL, {}))).toBe('중구');
    expect(dayRegion(day(null, {}))).toBe('');
  });
});
