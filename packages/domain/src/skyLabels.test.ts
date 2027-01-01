import { describe, expect, it } from 'vitest';
import { placeCurveLabels, type SkySpot } from './skyLabels';

const SIZE = { width: 70, height: 20 };
const AREA = { x: -200, y: -200, width: 400, height: 400 };
const NONE = { boxes: [], lines: [], discs: [] };
const flat = (y: number): SkySpot[] =>
  Array.from({ length: 101 }, (_, i) => [-150 + i * 3, y] as SkySpot);

describe('한 해 범위의 날짜 글자 자리', () => {
  it('막는 것이 없으면 제 선의 가운데에 붙인다', () => {
    expect(placeCurveLabels([flat(0), flat(100)], SIZE, AREA, NONE)).toEqual([
      [0, 13],
      [0, 113],
    ]);
  });

  it('해와 방향선을 비켜 선을 따라 옮긴다', () => {
    const [spot] = placeCurveLabels([flat(0)], SIZE, AREA, {
      boxes: [],
      lines: [{ from: [0, -200], to: [0, 0], half: 5 }],
      discs: [{ at: [0, 0], r: 15 }],
    });
    expect(Math.abs(spot![0])).toBeGreaterThan(35 + 5);
    expect(Math.abs(spot![1])).toBe(13);
  });

  it('다른 날짜의 선과 글자에 걸치지 않는다', () => {
    const [june, december] = placeCurveLabels([flat(0), flat(18)], SIZE, AREA, NONE);
    expect(june![1]).toBeLessThan(0);
    expect(december![1]).toBeGreaterThan(18);
  });

  it('비어 있는 자리가 없으면 적지 않는다', () => {
    expect(placeCurveLabels([flat(0)], SIZE, AREA, { ...NONE, boxes: [AREA] })).toEqual([null]);
    expect(placeCurveLabels([[]], SIZE, AREA, NONE)).toEqual([null]);
  });
});
