import { expect, it } from 'vitest';
import { scheduleDrop } from '../lib/scheduleDrop';
it('행 위아래, 빈 날짜와 영역 밖 드롭을 구분한다', () => {
  const zones = [
    { dayIndex: 1, beforePoiId: 'a', next: 'b', top: 10, bottom: 100 },
    { dayIndex: 2, beforePoiId: null, next: null, top: 110, bottom: 160 },
  ];
  expect(scheduleDrop(zones, 30)?.beforePoiId).toBe('a');
  expect(scheduleDrop(zones, 90)?.beforePoiId).toBe('b');
  expect(scheduleDrop(zones, 140)).toEqual({ dayIndex: 2, beforePoiId: null });
  expect(scheduleDrop(zones, 170)).toBeNull();
});
