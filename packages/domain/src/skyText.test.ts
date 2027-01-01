import { describe, expect, it } from 'vitest';
import { skyDay, type SkyDay } from './sky';
import {
  arrivalText,
  firstMoment,
  momentOf,
  readSky,
  skyClockAt,
  skyNow,
  sunParts,
  trackOf,
  turnAt,
} from './skyText';

const LAT = 37.6904;
const LON = 129.0337;
const DATE = '2027-01-16';
const sun = skyDay('sun', DATE, LAT, LON);
const read = (minute: number) => readSky('sun', sun, DATE, minute, LAT, LON);

describe('해 화면의 문구', () => {
  it('정동진의 하루를 승인 시안과 같은 분으로 나눈다', () => {
    expect([sun.rise!, sun.transit!, sun.set!].map(({ at }) => skyClockAt(at))).toEqual([
      '07:38',
      '12:33',
      '17:29',
    ]);
    expect(sunParts(sun, DATE).map(({ key }) => key)).toEqual([
      'dawn',
      'rise',
      'day',
      'noon',
      'golden',
      'dusk',
      'night',
    ]);
  });

  it('뜨는 분부터 지는 분까지 떠 있는 것으로 읽는다', () => {
    expect(read(7 * 60 + 38)).toMatchObject({
      up: true,
      phase: '아침 황금 시간',
      text: '해는 남동쪽, 방위 116°, 고도 0°',
    });
    expect(read(7 * 60 + 37)).toMatchObject({ up: false, text: '해 뜨기 1분 전' });
    expect(read(17 * 60 + 29)).toMatchObject({ up: true, phase: '저녁 황금 시간' });
    expect(read(21 * 60)).toMatchObject({ phase: '밤', text: '해가 진 지 3시간 31분 뒤' });
  });

  it('시간 막대가 0시부터 24시까지 빈틈없이 이어진다', () => {
    for (const body of ['sun', 'moon'] as const) {
      for (let i = 1; i <= 28; i += 1) {
        const date = `2027-02-${String(i).padStart(2, '0')}`;
        const track = trackOf(body, skyDay(body, date, LAT, LON), date);
        expect(track[0]!.from).toBe(0);
        expect(track.at(-1)!.to).toBe(1440);
        track.slice(1).forEach((part, k) => expect(part.from).toBe(track[k]!.to));
      }
    }
  });
});

describe('달 화면의 문구', () => {
  const point = (hour: number) => ({
    at: momentOf(DATE, hour * 60),
    azimuth: hour < 12 ? 280 : 80,
    altitude: 0,
  });
  const readMoon = (day: SkyDay, hour: number) => readSky('moon', day, DATE, hour * 60, LAT, LON);

  it('먼저 지고 나중에 뜨는 날은 그 사이만 달이 없다', () => {
    const day: SkyDay = { rise: point(20), set: point(8), path: [] };
    expect([3, 12, 22].map((hour) => readMoon(day, hour).up)).toEqual([true, false, true]);
    expect(readMoon(day, 12).text).toBe('달 뜨기 8시간 전');
  });

  it('월출이나 월몰이 없는 날도 읽는다', () => {
    expect(readMoon({ set: point(8), path: [] }, 12).text).toBe('달이 진 지 4시간 뒤');
    expect(readMoon({ rise: point(20), path: [] }, 22).up).toBe(true);
  });
});

describe('보는 방향과 도착 시각', () => {
  it('해가 없을 때는 뜨는 쪽이나 진 쪽까지를 읽는다', () => {
    const turn = (minute: number, heading: number) =>
      turnAt('sun', sun, DATE, minute, read(minute), heading);
    expect(turn(458, 84)).toBe('해까지 오른쪽으로 32°');
    expect(turn(300, 130)).toBe('해 뜨는 쪽까지 왼쪽으로 14°');
    expect(turn(1300, 244)).toBe('해 진 쪽을 보고 있습니다');
  });

  it('도착 예정, 오늘의 지금, 일출 차례로 처음 시각을 고른다', () => {
    const now = new Date('2027-01-02T03:00:00Z');
    const first = (date: string, arrival: string | null) =>
      firstMoment(date, arrival, LAT, LON, now).minute;
    expect(first(DATE, '2027-01-16T07:20:00+09:00')).toBe(440);
    expect(first(DATE, '2027-01-17T07:20:00+09:00')).toBe(458);
    expect(first('2027-01-02', null)).toBe(720);
    expect(skyNow(new Date('2027-01-02T03:00:59Z'))).toEqual({ date: '2027-01-02', minute: 720 });
    expect(arrivalText(sun.rise!.at, momentOf(DATE, 440))).toBe('일출 18분 전에 도착');
    expect(arrivalText(sun.rise!.at, momentOf(DATE, 458))).toBe('일출에 맞춰 도착');
  });
});
