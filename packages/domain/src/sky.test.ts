import { describe, expect, it } from 'vitest';

import {
  directionLabel,
  koreanMidnight,
  magneticDeclination,
  moonPhase,
  skyAt,
  skyDay,
  turnLabel,
  turnTo,
  visibleArcs,
} from './sky';
import { DECLINATION_ROWS, MOON_ROWS, PLACES, SUN_ROWS } from './sky.reference';

const place = (index: number) => {
  const row = PLACES[index];
  if (!row) throw new Error('기준 장소 없음');
  return row;
};
const seconds = (got: Date | undefined, want: string | null) => {
  if (!got || want === null) return got === undefined && want === null ? 0 : Infinity;
  return Math.abs(got.getTime() - Date.parse(want)) / 1000;
};
const degrees = (a: number, b: number) => Math.abs(turnTo(a, b));
const worst = (values: number[]) => Math.max(...values);
const kst = (at: Date | undefined) =>
  at &&
  new Date(Math.round(at.getTime() / 60_000) * 60_000 + 32_400_000).toISOString().slice(0, 16);

describe('해', () => {
  const days = SUN_ROWS.map((row) => {
    const [, lat, lon] = place(row[0]);
    return {
      row,
      day: skyDay('sun', row[1], lat, lon),
      now: skyAt('sun', new Date(row[4]), lat, lon),
    };
  });

  it('일출과 일몰이 서버 계산과 같은 분이다', () => {
    expect(days.length).toBe(100);
    expect(
      worst(
        days.flatMap(({ row, day }) => [
          seconds(day.rise?.at, row[2]),
          seconds(day.set?.at, row[3]),
        ]),
      ),
    ).toBeLessThanOrEqual(2);
  });

  it('방위와 고도가 서버 계산과 0.05° 안으로 맞는다', () => {
    expect(worst(days.map(({ row, now }) => degrees(now.azimuth, row[5])))).toBeLessThan(0.05);
    expect(worst(days.map(({ row, now }) => Math.abs(now.altitude - row[6])))).toBeLessThan(0.05);
  });

  it('승인된 시안의 정동진 2027년 1월 16일 값과 같다', () => {
    const day = skyDay('sun', '2027-01-16', 37.6904, 129.0337);
    const { light } = day;
    expect(
      [
        light?.dawn,
        day.rise?.at,
        light?.goldenEnd,
        day.transit?.at,
        light?.goldenStart,
        day.set?.at,
        light?.dusk,
        light?.astroDusk,
      ].map((at) => kst(at)?.slice(11)),
    ).toEqual(['07:09', '07:38', '08:17', '12:33', '16:50', '17:29', '17:58', '19:02']);
    expect(Math.round(day.rise?.azimuth ?? 0)).toBe(116);
  });

  it('해가 지지 않는 곳에서는 일출과 일몰이 없고 길은 종일 이어진다', () => {
    const day = skyDay('sun', '2026-06-21', 78.2, 15);
    expect(day.rise).toBeUndefined();
    expect(day.set).toBeUndefined();
    expect(visibleArcs(day)).toEqual([day.path]);
    expect(visibleArcs(skyDay('sun', '2026-12-21', 78.2, 15))).toEqual([]);
  });
});

describe('달', () => {
  const days = MOON_ROWS.map((row) => {
    const [, lat, lon] = place(row[0]);
    const at = new Date(row[5]);
    return {
      row,
      day: skyDay('moon', row[1], lat, lon),
      now: skyAt('moon', at, lat, lon),
      phase: moonPhase(at),
    };
  });

  it('월출과 월몰이 기준값과 2분 안으로 맞고 없는 날도 같다', () => {
    expect(days.length).toBe(100);
    expect(worst(days.map(({ row, day }) => seconds(day.rise?.at, row[2])))).toBeLessThan(120);
    expect(worst(days.map(({ row, day }) => seconds(day.set?.at, row[3])))).toBeLessThan(120);
    expect(worst(days.map(({ row, day }) => seconds(day.transit?.at, row[4])))).toBeLessThan(120);
  });

  it('방위와 고도가 기준값과 0.5° 안으로 맞는다', () => {
    expect(worst(days.map(({ row, now }) => degrees(now.azimuth, row[6])))).toBeLessThan(0.5);
    expect(worst(days.map(({ row, now }) => Math.abs(now.altitude - row[7])))).toBeLessThan(0.5);
  });

  it('밝은 비율, 거리, 월령, 다음 보름과 삭이 기준값과 맞는다', () => {
    expect(worst(days.map(({ row, phase }) => Math.abs(phase.fraction - row[8])))).toBeLessThan(
      0.01,
    );
    expect(worst(days.map(({ row, phase }) => Math.abs(phase.distanceKm - row[9])))).toBeLessThan(
      200,
    );
    expect(worst(days.map(({ row, phase }) => Math.abs(phase.age - row[10])))).toBeLessThan(0.02);
    expect(worst(days.map(({ row, phase }) => seconds(phase.nextFull, row[11])))).toBeLessThan(600);
    expect(worst(days.map(({ row, phase }) => seconds(phase.nextNew, row[12])))).toBeLessThan(600);
  });

  it('월몰이 없는 날은 비우고 그날 뜬 달이 지는 다음 날 시각을 따로 준다', () => {
    const day = skyDay('moon', '2027-01-15', 37.5665, 126.978);
    expect(kst(day.rise?.at)).toBe('2027-01-15T11:14');
    expect(day.set).toBeUndefined();
    expect(kst(day.nextDaySet?.at)?.slice(0, 10)).toBe('2027-01-16');
    expect(visibleArcs(day)).toHaveLength(1);
  });

  it('월출이 없는 날은 비운다', () => {
    const day = skyDay('moon', '2027-01-28', 37.5665, 126.978);
    expect(day.rise).toBeUndefined();
    expect(kst(day.set?.at)).toBe('2027-01-28T10:36');
    expect(day.nextDaySet).toBeUndefined();
  });

  it('새벽에 지고 밤에 다시 뜨면 길이 두 조각이다', () => {
    const day = skyDay('moon', '2027-01-25', 37.5665, 126.978);
    expect(day.set && day.rise && day.set.at < day.rise.at).toBe(true);
    const arcs = visibleArcs(day);
    expect(arcs).toHaveLength(2);
    expect(arcs[0]?.at(-1)).toBe(day.set);
    expect(arcs[1]?.[0]).toBe(day.rise);
    expect(day.nextDaySet).toBeDefined();
  });

  it('달 모양 이름이 한 달 동안 순서대로 바뀐다', () => {
    const names: string[] = [];
    const start = koreanMidnight('2027-01-08').getTime();
    for (let hour = 0; hour < 30 * 24; hour += 6) {
      const { name } = moonPhase(new Date(start + hour * 3_600_000));
      if (names.at(-1) !== name) names.push(name);
    }
    expect(names).toEqual([
      '삭',
      '초승달',
      '상현달',
      '차오르는 달',
      '보름달',
      '기우는 달',
      '하현달',
      '그믐달',
      '삭',
    ]);
  });
});

describe('보는 방향', () => {
  it('가까운 쪽으로 도는 각도를 준다', () => {
    expect(turnTo(350, 10)).toBe(20);
    expect(turnTo(10, 350)).toBe(-20);
    expect(turnTo(90, 90)).toBe(0);
    expect(Math.abs(turnTo(0, 180))).toBe(180);
  });

  it('차이를 말로 알려 준다', () => {
    expect(turnLabel('sun', 84, 116)).toBe('해까지 오른쪽으로 32°');
    expect(turnLabel('moon', 20, 350)).toBe('달까지 왼쪽으로 30°');
    expect(turnLabel('sun', 358, 2)).toBe('해가 정면입니다');
    expect(turnLabel('moon', 2, 358)).toBe('달이 정면입니다');
  });

  it('방위를 여덟 쪽으로 읽는다', () => {
    expect([0, 44, 116, 180, 300, 359].map(directionLabel)).toEqual([
      '북쪽',
      '북동쪽',
      '남동쪽',
      '남쪽',
      '북서쪽',
      '북쪽',
    ]);
  });

  it('한국의 편각이 기준값과 0.05° 안으로 맞는다', () => {
    for (const [lat, lon, date, want] of DECLINATION_ROWS) {
      expect(Math.abs(magneticDeclination(lat, lon, new Date(date)) - want)).toBeLessThan(0.05);
    }
  });
});
