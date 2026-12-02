import { formatWon, isFuelPriceSold } from '@pinvi/domain';
import type { FuelStationPricePoint } from '@pinvi/schemas';

/**
 * "최근 30일 유가" 그래프 모델 — `components/map/FuelPriceTrendChart.tsx`가 그린다. 판매 가격(양수)만 점으로 쓰고
 * 보간하지 않으며, 관측 없는 한국 날짜가 끼면 선을 끊는다(transport `fuelLineValues` maxGapDays=1).
 */

const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 3_600_000;
export const TREND_WINDOW_MS = 30 * DAY_MS;

/** 한국 날짜 번호(1970-01-01 KST = 0). */
function kstDayIndex(ms: number): number {
  return Math.floor((ms + KST_OFFSET_MS) / DAY_MS);
}

export function kstDay(ms: number): string {
  return new Date(ms).toLocaleDateString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
  });
}

export function kstDateTime(ms: number): string {
  return new Date(ms).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface TrendPoint {
  at: number;
  price: number;
}

/** 고른 유종의 판매 가격 점(오래된 것부터). */
export function trendPoints(
  items: readonly FuelStationPricePoint[],
  productCode: string,
): TrendPoint[] {
  return items
    .filter((item) => item.product_code === productCode && isFuelPriceSold(item.price))
    .map((item) => ({ at: Date.parse(item.observed_at), price: item.price as number }))
    .filter((point) => Number.isFinite(point.at))
    .sort((a, b) => a.at - b.at);
}

export function trendSummary(points: readonly TrendPoint[], productLabel: string): string {
  const prices = points.map((p) => p.price);
  const last = points[points.length - 1]!;
  return `${productLabel} 최근 30일 ${points.length}건 관측: 최저 ${formatWon(Math.min(...prices))}, 최고 ${formatWon(Math.max(...prices))}, 가장 최근 ${formatWon(last.price)}(${kstDay(last.at)}).`;
}

/** 앞 점과 사이에 관측 없는 한국 날짜가 하루라도 끼면 새 선분(M)을 시작한다. */
export function trendLinePath(
  points: readonly TrendPoint[],
  x: (t: number) => number,
  y: (p: number) => number,
) {
  return points
    .map((point, index) => {
      const prev = points[index - 1];
      const move = !prev || kstDayIndex(point.at) - kstDayIndex(prev.at) > 1;
      return `${move ? 'M' : 'L'}${x(point.at).toFixed(1)},${y(point.price).toFixed(1)}`;
    })
    .join(' ');
}

