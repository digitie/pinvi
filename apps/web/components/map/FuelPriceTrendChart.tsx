'use client';

import { formatWon, isFuelPriceSold } from '@pinvi/domain';
import type { FuelStationPricePoint } from '@pinvi/schemas';

/**
 * "최근 30일 유가" 선 그래프 — transport `FuelStationPriceHistory`와 같은 원천(service export 가격 이력)·같은 규칙:
 * 판매 가격(양수)만 점으로 쓰고 보간하지 않는다 — 관측이 하나도 없는 한국 날짜가 끼면 선을 끊는다(transport
 * `fuel-chart-model` `fuelLineValues` maxGapDays=1). 가로축은 받은 시각까지의 30일 창 전체다. transport는 모든 유종을 한
 * 그래프에 그리지만 PinVi는 고른 비교 유종 한 줄만 그린다(색 토큰만으로 유종 다섯을 구분하지 않으려고).
 * 그래프는 장식이 아닌 정보라 `role="img"` + 요약 문장을 aria-label로 두고, 같은 값을 표(접힘)로도 준다.
 */

const W = 320;
const H = 132;
const PAD_LEFT = 4;
const PAD_RIGHT = 4;
const PAD_TOP = 18;
const PAD_BOTTOM = 22;
const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 3_600_000;
export const TREND_WINDOW_MS = 30 * DAY_MS;

/** 한국 날짜 번호(1970-01-01 KST = 0). */
function kstDayIndex(ms: number): number {
  return Math.floor((ms + KST_OFFSET_MS) / DAY_MS);
}

function kstDay(ms: number): string {
  return new Date(ms).toLocaleDateString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
  });
}

function kstDateTime(ms: number): string {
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

export function FuelPriceTrendChart({
  items,
  productCode,
  productLabel,
  truncated,
  stale,
  windowEndMs,
}: {
  items: readonly FuelStationPricePoint[];
  productCode: string;
  productLabel: string;
  truncated: boolean;
  stale: boolean;
  /** 30일 창의 끝(응답을 받은 시각). 가로축은 [끝 - 30일, 끝]이다. */
  windowEndMs: number;
}) {
  const points = trendPoints(items, productCode);
  if (points.length === 0) {
    return (
      <p className="text-sm text-muted" data-testid="fuel-trend-empty">
        최근 30일에 표시할 {productLabel} 판매 가격이 없습니다.
      </p>
    );
  }
  const prices = points.map((p) => p.price);
  let lo = Math.min(...prices);
  let hi = Math.max(...prices);
  if (hi - lo < 20) {
    const mid = (hi + lo) / 2;
    lo = mid - 10;
    hi = mid + 10;
  }
  const t1 = Math.max(windowEndMs, points[points.length - 1]!.at);
  const t0 = Math.min(t1 - TREND_WINDOW_MS, points[0]!.at);
  const span = Math.max(1, t1 - t0);
  const x = (t: number) => PAD_LEFT + ((t - t0) / span) * (W - PAD_LEFT - PAD_RIGHT);
  const y = (p: number) => PAD_TOP + ((hi - p) / (hi - lo)) * (H - PAD_TOP - PAD_BOTTOM);
  const last = points[points.length - 1]!;
  const summary = trendSummary(points, productLabel);
  return (
    <div className="space-y-1" data-testid="fuel-trend">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`${summary} 아래 표에 같은 값이 있습니다.`}
        data-testid="fuel-trend-chart"
      >
        <line
          x1={0}
          x2={W}
          y1={H - PAD_BOTTOM}
          y2={H - PAD_BOTTOM}
          className="stroke-hairline"
          strokeWidth={1}
        />
        <text x={0} y={12} className="fill-muted text-xs">
          {formatWon(Math.max(...prices))}
        </text>
        <text x={0} y={H - PAD_BOTTOM - 4} className="fill-muted text-xs">
          {formatWon(Math.min(...prices))}
        </text>
        <path
          d={trendLinePath(points, x, y)}
          fill="none"
          className="stroke-ink"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle cx={x(last.at)} cy={y(last.price)} r={4} className="fill-primary" />
        <text x={0} y={H - 6} className="fill-muted text-xs">
          {kstDay(t0)}
        </text>
        <text x={W} y={H - 6} textAnchor="end" className="fill-muted text-xs">
          {kstDay(t1)}
        </text>
      </svg>
      <p className="text-xs text-muted" data-testid="fuel-trend-summary">
        최저 {formatWon(Math.min(...prices))} · 최고 {formatWon(Math.max(...prices))} · 최근{' '}
        {formatWon(last.price)}
        {stale && <span className="ml-1 font-semibold text-warning-text">· 수집 지연</span>}
        {truncated && ' · 최근 기록만'}
      </p>
      <details className="text-sm" data-testid="fuel-trend-table">
        <summary className="focus-ring inline-flex min-h-11 cursor-pointer items-center rounded-sm font-semibold text-ink">
          관측값 표 · {points.length}건
        </summary>
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{productLabel} 최근 30일 가격 관측값(최근 것부터)</caption>
          <thead>
            <tr className="border-b border-hairline text-muted">
              <th scope="col" className="py-1 font-normal">
                관측 시각(한국)
              </th>
              <th scope="col" className="py-1 text-right font-normal">
                원/L
              </th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((point) => (
              <tr key={point.at} className="border-b border-hairline last:border-b-0">
                <td className="py-1 text-body">
                  <time dateTime={new Date(point.at).toISOString()}>{kstDateTime(point.at)}</time>
                </td>
                <td className="py-1 text-right tabular-nums text-body">
                  {Math.round(point.price).toLocaleString('ko-KR')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
