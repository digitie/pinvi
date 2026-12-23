import { describe, expect, it } from 'vitest';
import { railLinePaint, railLinePaintOf } from './railLineColor';

/** Map과 transport에 있는 도시철도·광역철도의 `운영기관|노선` 전체(2026-12-23). */
const LINES = `
서울교통공사|1호선 코레일|1호선 서울교통공사|2호선 서울교통공사|3호선 코레일|3호선 서울교통공사|4호선 코레일|4호선
남양주도시공사|진접선 서울교통공사|5호선 서울교통공사|6호선 서울교통공사|7호선 인천교통공사|7호선 서울교통공사|8호선
구리도시공사|8호선 남양주도시공사|8호선 서울교통공사|9호선 서울시메트로9호선㈜|9호선 코레일|경의중앙선 코레일|수인분당선
코레일|분당선 코레일|수인선 신분당선|신분당선 인천교통공사|인천1호선 인천교통공사|인천2호선 공항철도|공항철도선
우이신설도시철도㈜|우이신설선 남서울경전철|신림선 의정부경전철|의정부 용인경전철|에버라인 김포골드라인|김포골드라인
코레일|경춘선 코레일|경강선 코레일|서해선 서해철도㈜|서해선 지티엑스에이운영|GTX-A ㈜SR|GTX-A 인천공항|자기부상
부산교통공사|1호선 부산교통공사|2호선 부산교통공사|3호선 부산교통공사|4호선 부산김해경전철|부산김해선 코레일|동해선
대구교통공사|1호선 대구교통공사|2호선 대구교통공사|3호선 코레일|대경선 광주교통공사|1호선 대전교통공사|1호선
`
  .trim()
  .split(/\s+/);

function contrast(a: string, b: string): number {
  const light = (hex: string) =>
    [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
      const value = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
      return sum + weight * (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    }, 0.05);
  return Math.max(light(a), light(b)) / Math.min(light(a), light(b));
}

describe('노선 색', () => {
  it.each(LINES)('%s — 색이 있고 글자와 테두리가 읽힌다', (line) => {
    const paint = railLinePaint(`${line}|100|아무역`)!;
    expect(paint.background).toMatch(/^#[0-9A-F]{6}$/);
    expect(contrast(paint.background, paint.text)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(paint.edge, '#FFFFFF')).toBeGreaterThanOrEqual(3);
  });

  it('이름이 같은 다른 지역 노선과 섞이지 않는다', () => {
    const firsts = ['서울', '부산', '대구', '광주', '대전'].map(
      (city) => railLinePaint(`${city}교통공사|1호선|1|역`)?.background,
    );
    expect(new Set(firsts).size).toBe(5);
    expect(railLinePaint('모르는공사|1호선|1|역')).toBeNull();
    expect(railLinePaint('kric_general_portal:서울')).toBeNull();
  });

  it('흰 바탕에서 잘 보이는 색은 테두리도 그대로이고, 밝은 색만 어둡게 한다', () => {
    expect(railLinePaintOf('#B81B30')).toEqual({
      background: '#B81B30',
      text: '#FFFFFF',
      edge: '#B81B30',
    });
    expect(railLinePaintOf('#ECA300')).toMatchObject({ background: '#ECA300', text: '#000000' });
    expect(railLinePaintOf('#ECA300')?.edge).not.toBe('#ECA300');
  });

  it.each(['red', '#fff', '#12345', '#1234567', 'url(#a)', ''])(
    '%s — 색으로 쓰지 않는다',
    (value) => expect(railLinePaintOf(value)).toBeNull(),
  );
});
