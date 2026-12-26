/**
 * 도시철도·광역철도 노선 색. 이름만으로는 서울·부산·대구의 1호선을 구별할 수 없어 `운영기관|노선`(역의
 * `identity_key` 앞 두 칸)으로 찾는다. 출처와 공식 여부는 `docs/integrations/kor-travel-transport.md`에 적는다.
 */
const RAIL_LINE_COLORS: Readonly<Record<string, string>> = {
  '서울교통공사|1호선': '#004A85',
  '코레일|1호선': '#004A85',
  '서울교통공사|2호선': '#00A23F',
  '서울교통공사|3호선': '#ED6C00',
  '코레일|3호선': '#ED6C00',
  '서울교통공사|4호선': '#009BCE',
  '코레일|4호선': '#009BCE',
  '남양주도시공사|진접선': '#009BCE',
  '서울교통공사|5호선': '#794698',
  '서울교통공사|6호선': '#7C4932',
  '서울교통공사|7호선': '#6E7E31',
  '인천교통공사|7호선': '#6E7E31',
  '서울교통공사|8호선': '#D11D70',
  '구리도시공사|8호선': '#D11D70',
  '남양주도시공사|8호선': '#D11D70',
  '서울교통공사|9호선': '#A49D87',
  '서울시메트로9호선㈜|9호선': '#A49D87',
  '코레일|경의중앙선': '#6AC2B3',
  '코레일|수인분당선': '#ECA300',
  '코레일|분당선': '#ECA300',
  '코레일|수인선': '#ECA300',
  '신분당선|신분당선': '#B81B30',
  '인천교통공사|인천1호선': '#B4C7E7',
  '인천교통공사|인천2호선': '#F4A462',
  '공항철도|공항철도선': '#0079AC',
  '우이신설도시철도㈜|우이신설선': '#BACC50',
  '남서울경전철|신림선': '#5E7DBB',
  '의정부경전철|의정부': '#F0831E',
  '용인경전철|에버라인': '#44A436',
  '김포골드라인|김포골드라인': '#957326',
  '코레일|경춘선': '#007A62',
  '코레일|경강선': '#0B318F',
  '코레일|서해선': '#5EAC41',
  '서해철도㈜|서해선': '#5EAC41',
  '지티엑스에이운영|GTX-A': '#9A6292',
  '㈜SR|GTX-A': '#9A6292',
  '인천공항|자기부상': '#FFCD12',
  '부산교통공사|1호선': '#F06A00',
  '부산교통공사|2호선': '#81BF48',
  '부산교통공사|3호선': '#BB8C00',
  '부산교통공사|4호선': '#217DCB',
  '부산김해경전철|부산김해선': '#8652A1',
  '코레일|동해선': '#003DA5',
  '대구교통공사|1호선': '#D93F5C',
  '대구교통공사|2호선': '#00AA80',
  '대구교통공사|3호선': '#FFB100',
  '코레일|대경선': '#003DA5',
  '광주교통공사|1호선': '#009088',
  '대전교통공사|1호선': '#007448',
};

export interface RailLinePaint {
  background: string;
  /** 색 위의 글자 — 흰색과 검은색 가운데 대비가 큰 쪽(어떤 색이든 4.5:1을 넘는다). */
  text: '#FFFFFF' | '#000000';
  /** 테두리. 흰 바탕과 구분이 약한 밝은 색은 3:1이 될 때까지 어둡게 한다. */
  edge: string;
}

function luminance(rgb: readonly number[]): number {
  const [r = 0, g = 0, b = 0] = rgb.map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** `#RRGGBB`를 띠와 이름표에 쓸 색으로 바꾼다. 형식이 다르면 null이다. */
export function railLinePaintOf(color: string): RailLinePaint | null {
  if (!/^#[0-9A-Fa-f]{6}$/.test(color)) return null;
  let rgb = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  const light = luminance(rgb) + 0.05;
  const text = 1.05 / light >= light / 0.05 ? '#FFFFFF' : '#000000';
  while (1.05 / (luminance(rgb) + 0.05) < 3) rgb = rgb.map((value) => Math.floor(value * 0.95));
  const edge = `#${rgb.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
  return { background: color, text, edge: edge.toUpperCase() };
}

/** 역의 `identity_key`로 찾은 노선 색. 목록에 없으면 null — 화면은 기본 검은색으로 그린다. */
export function railLinePaint(identityKey: string): RailLinePaint | null {
  const [operator, line] = identityKey.split('|');
  const color = RAIL_LINE_COLORS[`${operator}|${line}`];
  return color ? railLinePaintOf(color) : null;
}
