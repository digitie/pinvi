import { describe, expect, it } from 'vitest';
import type { AirportFlight, AirportParkingWeekdayRow } from '@pinvi/schemas';
import {
  FLIGHT_PAST_GRACE_MS,
  flightBoard,
  flightChanged,
  flightCounterpart,
  kstClock,
  kstDate,
  kstDayOffset,
  kstWeekdayHour,
  lotOccupancyPercent,
  patternCells,
  pointsText,
  typicalNowSummary,
} from '@/lib/airportInsights';
import {
  groupTitle,
  lineOption,
  lineTitle,
  timetableLines,
  timetableNotice,
  hasDeparted,
  minutesUntil,
  waitLabel,
  collectedLabel,
} from '@/lib/stationTimetable';

const NOW = Date.parse('2026-12-02T01:00:00Z'); // 10:00 KST 수요일
const DAY_MS = 86_400_000;

function f(direction: string, scheduled: string, estimated: string | null = null): AirportFlight {
  return {
    direction,
    flight_number: 'KE1',
    codeshare_flight_numbers: [],
    airline: null,
    scheduled_at: scheduled,
    estimated_at: estimated,
    origin_airport: '제주',
    destination_airport: '부산',
    status: null,
    line_type: null,
  };
}

describe('운항 계산', () => {
  it('한국 시각 HH:MM', () => {
    expect(kstClock('2026-12-01T23:30:00Z')).toBe('08:30');
    expect(kstClock('nope')).toBe('');
  });

  it('지난 편은 변경 시각 + 30분 유예로 접는다, 방향 미확인 편은 두 목록 어디에도 없다', () => {
    const items = [
      f('departure', new Date(NOW - FLIGHT_PAST_GRACE_MS - 60_000).toISOString()),
      // 예정은 한참 전이지만 지연돼 아직 앞으로의 편이다.
      f('departure', '2026-12-01T22:00:00Z', new Date(NOW + 5 * 60_000).toISOString()),
      f('departure', new Date(NOW + 60_000).toISOString()),
      f('unknown', new Date(NOW + 60_000).toISOString()),
    ];
    const board = flightBoard(items, 'departure', NOW);
    expect(board.past).toHaveLength(1);
    expect(board.upcoming).toHaveLength(2);
    expect(flightBoard(items, 'arrival', NOW).upcoming).toHaveLength(0);
  });

  it('한국 날짜와 날짜 차이 — 자정을 넘는 시각', () => {
    expect(kstDate(Date.parse('2026-12-02T14:59:00Z'))).toBe('2026-12-02');
    expect(kstDate(Date.parse('2026-12-02T15:00:00Z'))).toBe('2026-12-03');
    expect(kstDayOffset('2026-12-02T15:20:00Z', '2026-12-02')).toBe(1);
    expect(kstDayOffset('2026-12-01T14:00:00Z', '2026-12-02')).toBe(-1);
    expect(kstDayOffset('2026-12-02T01:00:00Z', '2026-12-02')).toBe(0);
  });

  it('지연이 자정을 넘어 시각 문자열이 같아 보여도 전체 시각으로 변경을 잡는다', () => {
    // 23:30 → 다음 날 23:30(24시간 지연) — 시각 문자열만 비교하면 놓친다.
    expect(flightChanged(f('departure', '2026-12-02T14:30:00Z', '2026-12-03T14:30:00Z'))).toBe(
      true,
    );
  });

  it('변경 여부와 상대 공항', () => {
    expect(flightChanged(f('departure', '2026-12-02T01:00:00Z', '2026-12-02T01:00:30Z'))).toBe(
      false,
    );
    expect(flightChanged(f('departure', '2026-12-02T01:00:00Z', '2026-12-02T01:20:00Z'))).toBe(
      true,
    );
    expect(flightCounterpart(f('departure', '2026-12-02T01:00:00Z'))).toBe('부산');
    expect(flightCounterpart(f('arrival', '2026-12-02T01:00:00Z'))).toBe('제주');
  });
});

describe('주차 계산', () => {
  const lot = {
    parking_lot_name: 'P1',
    available_spaces: 10,
    total_spaces: 0,
    occupied_spaces: 0,
    observed_at: '2026-12-02T00:55:00Z',
    fresh: true,
    comparison: 'usual' as const,
  };

  it('점유율은 transport 값 → 계산 → 전체 0이면 null, 0~100으로 자른다', () => {
    expect(lotOccupancyPercent({ ...lot, occupancy_ratio: 104 })).toBe(100);
    expect(lotOccupancyPercent({ ...lot, total_spaces: 200, occupied_spaces: 50 })).toBe(25);
    expect(lotOccupancyPercent(lot)).toBeNull();
  });

  it('%p 문구', () => {
    expect(pointsText(12.5)).toBe('+12.5%p');
    expect(pointsText(-3)).toBe('-3%p');
    expect(pointsText(0.04)).toBe('±0%p');
  });

  it('평소 대비 — 비교 부족이면 null, label이 없으면 PinVi 문구', () => {
    const base = {
      weekday: 2,
      hour: 10,
      history_days: 28,
      threshold_points: 10,
      lot_count: 1,
      occupancy_ratio: 50,
      typical_occupancy_ratio: 70,
      difference_points: -20,
      label: null,
    };
    expect(typicalNowSummary({ ...base, comparison: 'insufficient' })).toBeNull();
    expect(typicalNowSummary({ ...base, comparison: 'quieter' })).toEqual({
      comparison: 'quieter',
      label: '평소보다 여유',
      detail: '지금 50% · 평소 70% · -20%p',
    });
  });

  it('요일·시는 한국 시각(0=월)', () => {
    expect(kstWeekdayHour(NOW)).toEqual({ weekday: 2, hour: 10 });
    expect(kstWeekdayHour(Date.parse('2026-12-06T15:30:00Z'))).toEqual({ weekday: 0, hour: 0 });
  });

  it('패턴 단계는 공항 전체 최소~최대 안 상대값 — 여유가 적을수록 높다', () => {
    const row = (weekday: number, values: (number | null)[]): AirportParkingWeekdayRow => ({
      weekday,
      weekday_name: '월',
      observations: 1,
      average_available_spaces: [
        ...values,
        ...Array.from({ length: 24 - values.length }, () => 100),
      ],
    });
    const rows = [row(0, [0, 50, null]), row(1, [100])];
    const cells = patternCells(rows[0]!, rows);
    expect(cells).toHaveLength(24);
    expect(cells[0]).toEqual({ hour: 0, value: 0, level: 4 });
    expect(cells[1]?.level).toBe(2);
    expect(cells[2]).toEqual({ hour: 2, value: null, level: null });
    expect(cells[3]?.level).toBe(0);
    const flat = [row(0, [5]), row(1, [5])].map((r) => ({
      ...r,
      average_available_spaces: Array(24).fill(5),
    }));
    expect(patternCells(flat[0]!, flat).every((c) => c.level === 0)).toBe(true);
  });
});

describe('역 시간표 계산', () => {
  const line = (key: string, supported: boolean, extra = {}) => ({
    identity_key: key,
    source: 'kric_public_file',
    timetable_supported: supported,
    ...extra,
  });

  it('시간표 노선은 서버가 허용한 것만, 8개까지', () => {
    const lines = [line('g', false), ...Array.from({ length: 10 }, (_, i) => line(`l${i}`, true))];
    expect(timetableLines(lines).map((l) => l.identity_key)).toEqual(
      Array.from({ length: 8 }, (_, i) => `l${i}`),
    );
  });

  it('노선·행선지 제목', () => {
    expect(lineTitle(line('a', true, { operator_name: '서울교통공사', line_name: '2호선' }))).toBe(
      '서울교통공사 2호선',
    );
    expect(lineTitle(line('a', true, { operator_name: '공항철도', line_name: '공항철도' }))).toBe(
      '공항철도',
    );
    expect(lineTitle(line('a', true))).toBe('노선');
    // 고르기 단추는 이름이 겹칠 때만 운영기관을 붙인다.
    const seoul1 = line('a', true, { operator_name: '서울교통공사', line_name: '1호선' });
    const korail1 = line('b', true, { operator_name: '코레일', line_name: '1호선' });
    const seoul4 = line('c', true, { operator_name: '서울교통공사', line_name: '4호선' });
    const lines = [seoul1, korail1, seoul4];
    expect(lines.map((item) => lineOption(item, lines))).toEqual([
      '서울교통공사 1호선',
      '코레일 1호선',
      '4호선',
    ]);
    expect(lineOption(line('d', true), [line('d', true)])).toBe('노선');
    const group = {
      destination_name: '시청',
      arrival_only: false,
      next_departures: [],
      departures: [],
    };
    expect(groupTitle(group)).toBe('시청행');
    expect(groupTitle({ ...group, destination_name: '내선순환' })).toBe('내선순환');
    expect(groupTitle({ ...group, arrival_only: true })).toBe('이 역 종착(도착)');
  });

  it('예정 시각까지 남은 시간 — 자정을 넘긴 시각과 24시 이후 표기를 같은 날로 센다', () => {
    const at = (clock: string) => Date.parse(`2026-12-02T${clock}:00+09:00`);
    expect(minutesUntil('10:03', at('10:00'))).toBe(3);
    // 응답을 받은 뒤 떠난 것만 지난 열차다. 서버 캐시만큼 이른 것도 거른다.
    expect(hasDeparted('10:03', at('10:00'), at('10:03'))).toBe(false);
    expect(hasDeparted('10:03', at('10:00'), at('10:04'))).toBe(true);
    expect(hasDeparted('09:59', at('10:00'), at('10:00'))).toBe(true);
    // 자정을 넘는 막차는 어느 표기든 떠날 때까지 남는다.
    for (const last of ['24:31', '00:31']) {
      expect(hasDeparted(last, at('23:50'), at('23:59'))).toBe(false);
      expect(hasDeparted(last, at('23:50'), at('00:31') + DAY_MS)).toBe(false);
      expect(hasDeparted(last, at('23:50'), at('00:32') + DAY_MS)).toBe(true);
    }
    expect(hasDeparted('23:55', at('23:50'), at('00:10') + DAY_MS)).toBe(true);
    expect(hasDeparted('미정', at('10:00'), at('10:00'))).toBe(false);
    expect(minutesUntil('00:07', at('23:58'))).toBe(9);
    expect(minutesUntil('24:07', at('23:58'))).toBe(9);
    expect(minutesUntil('24:31', at('00:05'))).toBe(26);
    expect(minutesUntil('09:59', at('10:00'))).toBeNull();
    expect(minutesUntil('미정', at('10:00'))).toBeNull();
    expect([0, 4, 60, 65, null].map(waitLabel)).toEqual([
      '지금',
      '4분 뒤',
      '1시간 뒤',
      '1시간 5분 뒤',
      null,
    ]);
  });

  it('시간표 없는 상태 안내', () => {
    const base = {
      identity_key: 'k',
      station_name: '강남',
      service_date: '2026-12-02',
      basis: 'calendar',
      status: 'stored' as const,
      stale: false,
      next_departures_available: true,
      groups: [],
    };
    expect(timetableNotice({ ...base, status: 'unlinked' })).toContain('연결되지 않았습니다');
    expect(timetableNotice({ ...base, status: 'day_unresolved' })).toContain('운행 요일');
    expect(timetableNotice({ ...base, basis: 'overnight_unresolved' })).toContain('심야');
    expect(timetableNotice({ ...base, collection_status: 'no_data' })).toContain('주지 않습니다');
    expect(timetableNotice(base)).toBe('오늘 시간표가 없습니다.');
  });
});

describe('collectedLabel', () => {
  // 한국 시각 12월 23일 00:10. UTC로는 아직 22일이다.
  const now = Date.parse('2026-12-22T15:10:00Z');
  it('한국 날짜가 오늘이면 시각을, 아니면 날짜를 보인다', () => {
    expect(collectedLabel('2026-12-22T15:05:00Z', now)).toBe('오늘 00:05 수집');
    expect(collectedLabel('2026-12-22T14:55:00Z', now)).toBe('12월 22일 수집');
    expect(collectedLabel('2026-12-05T03:00:00Z', now)).toBe('12월 5일 수집');
  });
  it('모르는 때는 적지 않는다', () => {
    expect(collectedLabel(null, now)).toBeNull();
    expect(collectedLabel('x', now)).toBeNull();
  });
});
