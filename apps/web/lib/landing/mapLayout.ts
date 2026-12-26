import type { LandingSpot } from './spots';

/**
 * 첫 화면 전국 지도의 자리 계산. 좌표 1도를 화면 몇 px로 그리는지(배율)는 `landing.module.css`의 `--s`와 같아야 한다.
 * 지도와 글자가 함께 rem으로 커지므로 여기서는 글자 16px일 때의 px로 계산한다.
 */
const LON0 = 123;
const LAT0 = 38.9;
const LON_SCALE = 0.80696; // 북위 36.2도에서 경도 1도 ÷ 위도 1도

export const mapX = (lon: number) => (lon - LON0) * LON_SCALE;
export const mapY = (lat: number) => LAT0 - lat;

/**
 * 화면 너비 단계 — `landing.module.css`의 미디어쿼리와 같다. 이름표는 `left`~`right`(px) 안에만 둔다. 왼쪽은 제목이나
 * 화면 끝, 오른쪽은 카드나 화면 끝이다. 고른 이름표는 48rem부터 14px(12px의 1.17배)로 커진다.
 */
const TIERS = [
  { name: 'tiny', scale: 92, left: 214, right: 520, grow: 1 }, // 24rem보다 좁음(320px 기준)
  { name: 'narrow', scale: 92, left: 214, right: 584, grow: 1 }, // 48rem보다 좁음(384px 기준)
  { name: 'md', scale: 104, left: 181, right: 640, grow: 1.17 },
  { name: 'lg', scale: 128, left: 280, right: 708, grow: 1.17 },
  { name: 'xl', scale: 136, left: 275, right: 746, grow: 1.17 },
] as const;
type Tier = (typeof TIERS)[number];
const XL = TIERS[4];
const NARROWER = TIERS.slice(0, 4);
const WIDE = TIERS.slice(2);
const MAX_SPOTS = 12;
/** 점 사이 가장 가까운 거리(도). 좁은 화면(92px/도)에서도 누르는 영역 44px가 겹치지 않는다. */
const MIN_GAP = 0.5;

type Box = [left: number, top: number, right: number, bottom: number];
const hit = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** 12px 굵은 글자의 폭 어림. 이름표는 10.5rem(168px)에서 줄인다. */
function labelWidth(name: string): number {
  let width = 0;
  for (const char of name) width += char.charCodeAt(0) > 255 ? 13 : 7.5;
  return Math.min(width, 168);
}

export interface PlacedSpot {
  spot: LandingSpot;
  x: number;
  y: number;
  /** 이름표를 점 왼쪽에 둔다. */
  flip: boolean;
  /** 자리가 없어 이름표를 숨기는 너비 단계. 이름은 카드와 접근성 이름에 있다. */
  hideLabel: Tier['name'][];
}

function boxes(item: Pick<PlacedSpot, 'x' | 'y' | 'flip' | 'spot'>, tier: Tier) {
  const x = item.x * tier.scale;
  const y = item.y * tier.scale;
  const width = labelWidth(item.spot.name) * tier.grow;
  const dot: Box = [x - 20, y - 20, x + 20, y + 20];
  const label: Box = item.flip
    ? [x - 18 - width, y - 11, x - 18, y + 11]
    : [x + 18, y - 11, x + 18 + width, y + 11];
  return { dot, label };
}
const inside = (label: Box, tier: Tier) => label[0] >= tier.left && label[2] <= tier.right;

/** 앞선 순서대로, 넓은 화면에서 점과 이름표가 겹치지 않는 곳만 지도에 올린다. 더 좁으면 자리가 없는 이름표를 숨긴다. */
export function placeSpots(spots: readonly LandingSpot[]): PlacedSpot[] {
  const placed: PlacedSpot[] = [];
  for (const spot of spots) {
    if (placed.length >= MAX_SPOTS) break;
    // 울릉도·독도는 카드가 가리는 자리라 목록에만 둔다.
    if (spot.lon === null || spot.lat === null) continue;
    if (spot.lon < 125 || spot.lon > 129.7 || spot.lat < 33 || spot.lat > 38.6) continue;
    const x = mapX(spot.lon);
    const y = mapY(spot.lat);
    if (placed.some((other) => Math.hypot(other.x - x, other.y - y) < MIN_GAP)) continue;
    const others = placed.map((other) => boxes(other, XL));
    const item = [false, true]
      .map((flip): PlacedSpot => ({ spot, x, y, flip, hideLabel: [] }))
      .find((candidate) => {
        const { dot, label } = boxes(candidate, XL);
        return (
          inside(label, XL) &&
          !others.some((o) => hit(dot, o.label) || hit(label, o.dot) || hit(label, o.label))
        );
      });
    if (item) placed.push(item);
  }
  for (const tier of NARROWER) {
    const dots = placed.map((item) => boxes(item, tier).dot);
    const shown: Box[] = [];
    placed.forEach((item, i) => {
      const { label } = boxes(item, tier);
      const clear =
        inside(label, tier) &&
        !shown.some((other) => hit(label, other)) &&
        !dots.some((dot, j) => j !== i && hit(label, dot));
      if (clear) shown.push(label);
      else item.hideLabel.push(tier.name);
    });
  }
  return placed;
}

const PROVINCES: [name: string, lon: number, lat: number][] = [
  ['경기', 127.32, 37.22],
  ['강원', 128.35, 37.86],
  ['충북', 127.72, 36.72],
  ['충남', 126.88, 36.62],
  ['경북', 128.75, 36.3],
  ['전북', 127.15, 35.62],
  ['경남', 128.2, 35.38],
  ['전남', 126.95, 34.88],
  ['제주', 126.55, 33.37],
  ['울릉도', 130.87, 37.37],
  ['독도', 131.87, 37.12],
];

/** 점과 이름표에 가리지 않는 도 이름만 고른다. */
export function visibleProvinces(placed: readonly PlacedSpot[]) {
  return PROVINCES.map(([name, lon, lat]) => ({ name, x: mapX(lon), y: mapY(lat) })).filter(
    (province) =>
      WIDE.every((tier) => {
        const half = province.name.length * 6.5;
        const x = province.x * tier.scale;
        const y = province.y * tier.scale;
        const box: Box = [x - half, y - 9, x + half, y + 9];
        return placed.every((item) => {
          const taken = boxes(item, tier);
          return !hit(box, taken.dot) && !hit(box, taken.label);
        });
      }),
  );
}
