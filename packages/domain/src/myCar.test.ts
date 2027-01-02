import { describe, expect, it } from 'vitest';
import type { CarVehicle, CarWarnings, MyCar } from '@pinvi/schemas';
import {
  carBatteryText,
  carChargingText,
  carDayCard,
  carFuelUrl,
  carListText,
  carNoRangeText,
  carReadInFull,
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
  unread: [],
  not_registered: false,
  ...over,
});
const mine = (...cars: CarVehicle[]): MyCar => ({
  state: 'active',
  problem: null,
  read_at: null,
  reading: false,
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
const card = (myCar: MyCar | null, on: ReturnType<typeof day>, ...others: (typeof on)[]) =>
  carDayCard(myCar, on, [on, ...others], NOW);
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
      carListText({ problem, read_at: readAt, reading: false, cars })?.text;
    expect(text(null, at, car())).toBeUndefined();
    expect(text('unavailable', at, car())).toBe(
      '새 값을 읽지 못했습니다. 마지막으로 읽은 값입니다.',
    );
    // 보일 값이 없으면 마지막 값이라고 하지 않고, 차마다 다르면 가른다.
    expect(text('unavailable', at, car({ range: null }))).toBe(
      '새 값을 읽지 못했습니다. 잠시 뒤 다시 읽어 주세요.',
    );
    expect(text('unavailable', at, car(), car({ range: null }))).toBe(
      '새 값을 읽지 못했습니다. 기준 시각이 있는 차의 값만 마지막으로 읽은 것입니다.',
    );
    expect(text('unavailable', null)).toBe(
      '현대자동차에서 차 정보를 읽지 못했습니다. 잠시 뒤 다시 읽어 주세요.',
    );
    expect(text('consent', null)).toContain('동의');
    expect(text('refused', at, car())).toContain('연결을 끊고 다시 연결');
    // 목록을 받은 적이 없으면 차가 없다고 하지 않는다.
    expect(text(null, null)).toContain('아직 읽지 못했습니다');
    expect(text(null, at)).toBe('블루링크에 등록한 차가 없습니다.');
  });
});

describe('다른 요청이 읽는 중', () => {
  it('읽는 중이라고 적고 다시 읽었다고 하지 않는다', () => {
    const at = '2027-01-02T08:12:00+09:00';
    const reading = { ...mine(car()), read_at: at, reading: true };
    expect(carListText(reading)?.text).toBe('새 값을 읽는 중입니다. 마지막으로 읽은 값입니다.');
    expect(carListText({ ...reading, cars: [] })?.text).toBe('새 값을 읽는 중입니다.');
    expect(carReadInFull(reading)).toBe(false);
    expect(card(reading, day('2027-01-02', SEOUL))?.lines[1]).toBe(
      '오늘 08:12 기준, 새 값을 읽는 중',
    );
  });
});

describe('읽지 못한 값', () => {
  const lost = (...unread: CarVehicle['unread']) => car({ unread });

  it('답하지 않은 값과 없다고 답한 값을 다르게 적는다', () => {
    expect(carNoRangeText(lost('range'))).toEqual({
      title: '주행 가능 거리를 읽지 못했습니다',
      text: '현대자동차가 답하지 않았습니다. 잠시 뒤 다시 읽어 주세요.',
    });
    expect(carNoRangeText(lost('battery')).text).toContain('값을 보내지 않았습니다');
    expect(carBatteryText(lost('battery'))).toBe('읽지 못했습니다');
    expect(carBatteryText(lost('range'))).toBe('확인 안 됨');
    expect(carBatteryText(car({ battery: { percent: 0, at: null } }))).toBe('0%');
    expect(carChargingText(lost('charging'))).toBe('읽지 못했습니다');
  });

  it('하나라도 못 읽었으면 알리고, 다시 읽었다고 하지 않는다', () => {
    const at = '2027-01-02T08:12:00+09:00';
    const partly = { ...mine(car(), lost('range')), read_at: at };
    expect(carListText(partly)).toEqual({
      text: '읽지 못한 값이 있습니다. 잠시 뒤 다시 읽어 주세요.',
      warning: true,
    });
    expect(carReadInFull(partly)).toBe(false);
    expect(carReadInFull(mine(car({ warnings: { ...off, incomplete: true } })))).toBe(false);
    expect(carReadInFull({ ...mine(car()), problem: 'unavailable' })).toBe(false);
    expect(carReadInFull({ ...mine(car()), state: 'expired' })).toBe(false);
    expect(carReadInFull(mine(car()))).toBe(true);
    // 콘솔에 등록하지 않은 차가 섞여 있어도 나머지를 다 읽었으면 읽은 것이다.
    const unlisted = car({ not_registered: true, unread: ['range', 'odometer'] });
    expect(carReadInFull(mine(car(), unlisted))).toBe(true);
    expect(carReadInFull(mine(lost('range'), unlisted))).toBe(false);
    expect(carReadInFull(mine(unlisted))).toBe(false);
  });

  it('콘솔에 등록하지 않은 차는 다시 읽으라고만 하지 않고 등록하라고 알린다', () => {
    const missing = car({ range: null, unread: ['range', 'odometer'], not_registered: true });
    expect(carNoRangeText(missing)).toEqual({
      title: '콘솔에 등록하지 않은 차입니다',
      text: '현대자동차 개발자 콘솔에 이 차를 등록한 뒤 다시 읽어 주세요.',
    });
    const notice = '현대자동차 개발자 콘솔에 등록하지 않은 차는 값을 읽을 수 없습니다.';
    expect(carListText(mine(car(), missing))?.text).toBe(notice);
    expect(carListText(mine(missing, lost('range')))?.text).toBe(
      `${notice} 다른 차에도 읽지 못한 값이 있습니다.`,
    );
    expect(carDayCard(mine(missing), day('2027-01-02'), [], NOW)?.title).toBe(
      '콘솔에 등록하지 않은 차입니다',
    );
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
    expect(card(mine(car()), far)).toEqual({
      tone: 'short',
      title: '도중에 충전해야 할 수 있습니다',
      lines: ['시험 차 주행 가능 168km, 오늘 08:12 기준', '이날 장소 사이 직선거리 325km'],
      action: { target: 'ev', label: '충전소 보기' },
    });
    expect(card(mine(car({ kind: 'gas' })), far)).toMatchObject({
      title: '도중에 주유해야 할 수 있습니다',
      action: { target: 'fuel', label: '주유소 보기' },
    });
    expect(card(mine(car({ kind: 'hydrogen' })), far)).toMatchObject({
      tone: 'short',
      action: null,
    });
  });

  it('넉넉하거나 비교할 수 없으면 주의하지 않는다', () => {
    const plenty = car({ range: { km: 1312, at: '2027-01-02T08:12:00+09:00' } });
    expect(card(mine(plenty), day('2027-01-03', SEOUL, BUSAN))).toEqual({
      tone: 'plain',
      title: '주행 가능 1,312km',
      lines: ['시험 차, 이날 장소 사이 직선거리 325km', '오늘 08:12 기준'],
      action: null,
    });
    // 거리가 꼭 같으면 모자란 것이 아니다.
    const same = { km: dayStraightKm(day(null, SEOUL, BUSAN))!, at: null };
    expect(card(mine(car({ range: same })), day('2027-01-02', SEOUL, BUSAN))?.tone).toBe('plain');
    expect(card(mine(car()), day('2027-01-02', SEOUL))?.lines[0]).toBe('시험 차');
    expect(card(mine(car({ range: null })), day('2027-01-02', SEOUL, BUSAN))).toEqual({
      tone: 'unknown',
      title: '주행 가능 거리 없음',
      lines: ['시험 차, 이날 장소 사이 직선거리 325km'],
      action: null,
    });
  });

  it('0km는 값이고, 읽지 못한 거리는 없다고 하지 않는다', () => {
    const today = day('2027-01-02', SEOUL, BUSAN);
    expect(card(mine(car({ range: { km: 0, at: null } })), today)).toMatchObject({
      tone: 'short',
      lines: ['시험 차 주행 가능 0km, 기준 시각 확인 안 됨', '이날 장소 사이 직선거리 325km'],
    });
    expect(card(mine(car({ range: null, unread: ['range'] })), today)?.title).toBe(
      '주행 가능 거리를 읽지 못했습니다',
    );
  });

  it('하이브리드와 PHEV는 기름차로 본다', () => {
    for (const kind of ['hybrid', 'phev'] as const)
      expect(card(mine(car({ kind })), day('2027-01-02', SEOUL, BUSAN))?.action?.target).toBe(
        'fuel',
      );
  });

  it('내일은 오늘 갈 거리를 더해 견준다', () => {
    const today = day('2027-01-02', SEOUL, BUSAN);
    const tomorrow = day('2027-01-03', BUSAN, SEOUL);
    const enough = mine(car({ range: { km: 400, at: null } }));
    expect(card(enough, today, tomorrow)?.tone).toBe('plain');
    expect(card(enough, tomorrow, today)).toMatchObject({
      tone: 'short',
      lines: [expect.any(String), '오늘과 내일 장소 사이 직선거리 650km'],
    });
    // 오늘 일정이 없으면 내일 것만 잰다.
    expect(card(enough, tomorrow, day('2027-01-01', SEOUL))?.lines[0]).toContain('이날 장소 사이');
  });

  it('위치를 모르는 장소가 있으면 몇 곳을 뺐는지 적는다', () => {
    expect(card(mine(car()), day('2027-01-02', SEOUL, {}, BUSAN, {}))?.lines[1]).toBe(
      '이날 장소 사이 직선거리 325km, 위치를 모르는 2곳은 뺐습니다',
    );
  });

  it('1km가 안 되는 거리를 0km로 적지 않는다', () => {
    const near = at(126.979, 37.567);
    expect(card(mine(car()), day('2027-01-02', SEOUL, near))?.lines[0]).toBe(
      '시험 차, 이날 장소 사이 직선거리 1km 미만',
    );
  });

  it('연결하지 않았거나 만료됐으면 보이지 않는다', () => {
    const today = day('2027-01-02', SEOUL, BUSAN);
    expect(card(null, today)).toBeNull();
    expect(card({ ...mine(car()), state: 'expired' }, today)).toBeNull();
    expect(card(mine(), today)).toBeNull();
    expect(card(mine(car({ is_primary: false })), today)).toBeNull();
  });

  it('충전소는 그날 마지막 장소의 시·도와 시·군·구에서 찾는다', () => {
    const region = (road: string) => dayRegion(day(null, SEOUL, at(127, 37, road)));
    expect(dayRegion(day(null, SEOUL, BUSAN))).toBe('부산광역시 연제구');
    for (const [road, expected] of [
      // 구 이름만으로는 다른 도시가 섞인다.
      ['대전 중구 예시로 1', '대전광역시 중구'],
      ['서울 중구 예시로 1', '서울특별시 중구'],
      // 옛 이름과 줄인 이름은 충전소 주소가 쓰는 이름으로 바꾼다.
      ['강원 강릉시 예시로 1', '강원특별자치도 강릉시'],
      ['강원도 고성군 예시로 1', '강원특별자치도 고성군'],
      ['전라북도 전주시 완산구 예시로 1', '전북특별자치도 전주시'],
      ['광주광역시 북구 예시로 1', '전남광주통합특별시 북구'],
      ['전남 여수시 예시로 1', '전남광주통합특별시 여수시'],
      ['경상북도 군위군 예시로 1', '대구광역시 군위군'],
      ['제주특별자치도 제주시 예시로 1', '제주특별자치도 제주시'],
      // 세종은 시·군·구가 없다.
      ['세종특별자치시 한누리대로 1', '세종특별자치시'],
      ['세종 조치원읍 예시로 1', '세종특별자치시'],
      ['세종특별자치시 세종시 예시로 1', '세종특별자치시'],
      ['경기도 예시로 1', '경기도'],
      ['Somewhere 1', ''],
    ] as const)
      expect(region(road)).toBe(expected);
  });

  it('마지막 장소의 주소를 모르면 앞 장소의 지역으로 넘겨짚지 않는다', () => {
    expect(dayRegion(day(null, SEOUL, {}))).toBe('');
    expect(dayRegion(day(null))).toBe('');
  });

  it('주유소는 마지막 장소의 좌표와 고른 기름 종류로 Fuel을 연다', () => {
    const origin = 'https://pinvi.example.com';
    const today = day(null, SEOUL, BUSAN);
    expect(carFuelUrl(origin, today, 'diesel')).toBe(
      'https://fuel.example.com/?latitude=35.1796&longitude=129.0756&product=D047',
    );
    expect(carFuelUrl(origin, today, null)).toBe(
      'https://fuel.example.com/?latitude=35.1796&longitude=129.0756',
    );
    expect(carFuelUrl(origin, day(null, SEOUL, {}), 'diesel')).toBeNull();
    // 이름이 pinvi로 시작하는 https 주소에만 짝이 되는 Fuel이 있다.
    for (const other of [
      'http://localhost:12805',
      'http://pinvi.example.com',
      'https://example.com',
      'https://admin.pinvi.example.com',
      '',
    ])
      expect(carFuelUrl(other, today, 'diesel')).toBeNull();
  });
});
