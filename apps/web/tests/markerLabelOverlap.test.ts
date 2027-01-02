import { describe, expect, it } from 'vitest';
import { overlappingLabelIds } from '@/lib/markerLabelOverlap';

const at = (id: string, lng: number, title = '시청역') => ({ id, lngLat: [lng, 37.55], title });

describe('묶지 않는 마커의 이름 겹침', () => {
  it('떨어져 있으면 숨기지 않는다', () => {
    expect(overlappingLabelIds([at('a', 126.95), at('b', 127.0)], 14).size).toBe(0);
  });

  it('이름이 옆 마커의 원에 겹치면 그 이름만 숨기고, 확대하면 다시 보인다', () => {
    const points = [at('a', 126.977), at('b', 126.98)];
    expect([...overlappingLabelIds(points, 13)]).toEqual(['a']);
    expect(overlappingLabelIds(points, 17).size).toBe(0);
  });

  it('이름이 서버 묶음의 원에 겹치면 숨긴다', () => {
    const points = [at('a', 126.977), at('b', 126.95)];
    expect([...overlappingLabelIds(points, 13, [{ lngLat: [126.983, 37.55] }])]).toEqual(['a']);
  });

  it('같은 자리에 겹친 역도 원은 남고 이름만 숨는다', () => {
    const hidden = overlappingLabelIds([at('a', 126.977), at('b', 126.977)], 14);
    expect(hidden.size).toBe(1);
  });
});
