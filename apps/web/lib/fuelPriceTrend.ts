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
  return kstDateTime(ms).slice(5, 10);
}

export function kstDateTime(ms: number): string {
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ');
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

/** Fuel의 fuelLineValues와 같이 관측이 없는 한국 날짜에서 선을 끊는다. */
export function fuelLineValues(points: readonly TrendPoint[]) {
  const values: [number, number | null][] = [];
  for (const [i, point] of points.entries()) {
    const previous = points[i - 1];
    if (previous && kstDayIndex(point.at) - kstDayIndex(previous.at) > 1) {
      values.push([previous.at + (point.at - previous.at) / 2, null]);
    }
    values.push([point.at, point.price]);
  }
  return values;
}
