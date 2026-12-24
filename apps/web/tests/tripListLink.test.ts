import { describe, expect, it } from 'vitest';
import { stepsBackToTrips } from '@/components/trips/TripListLink';

const entries = (...paths: string[]) =>
  paths.map((path, index) => ({ index, url: `https://pinvi.test${path}` }));

describe('여행 목록으로 나가는 거리', () => {
  it.each([
    ['바로 앞이 목록', ['/trips', '/trips/a'], 1, -1],
    ['창이 남긴 같은 화면의 기록은 건너뛴다', ['/trips?tab=past', '/trips/a', '/trips/a'], 2, -2],
    ['다른 화면에서 왔다', ['/trips', '/', '/trips/a'], 2, null],
    ['앞에 아무것도 없다', ['/trips/a'], 0, null],
    ['다른 여행에서 왔다', ['/trips', '/trips/b', '/trips/a'], 2, null],
  ])('%s', (_, paths, at, expected) => {
    const list = entries(...paths);
    expect(stepsBackToTrips(list, list[at]!)).toBe(expected);
  });

  it('지금 자리를 모르면 기본 이동에 맡긴다', () => {
    expect(stepsBackToTrips([], null)).toBeNull();
  });
});
