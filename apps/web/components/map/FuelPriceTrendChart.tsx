'use client';

import dynamic from 'next/dynamic';
import { TREND_WINDOW_MS, kstDateTime, trendSummary, trendPoints } from '@/lib/fuelPriceTrend';
import { VirtualTable } from '@kor-travel/ui/virtual-table';
import { formatWon, fuelProductLabel, FUEL_PRODUCT_ORDER } from '@pinvi/domain';
import type { FuelStationPricePoint } from '@pinvi/schemas';

const FuelPriceChart = dynamic(() => import('./FuelPriceChart'), { ssr: false });
export function FuelPriceTrendChart({
  items,
  productCode,
  truncated,
  stale,
  windowEndMs,
}: {
  items: readonly FuelStationPricePoint[];
  productCode: string;
  truncated: boolean;
  stale: boolean;
  /** 30일 창의 끝(응답을 받은 시각). 이력 캐시의 첫 관측이 그보다 30일 이상 앞서도 표와 함께 표시한다. */
  windowEndMs: number;
}) {
  const series = FUEL_PRODUCT_ORDER.map((code) => ({
    code,
    label: fuelProductLabel(code, null, code),
    points: trendPoints(items, code),
  })).filter((row) => row.points.length);
  const points = series
    .flatMap((row) => row.points.map((point) => ({ ...point, code: row.code, label: row.label })))
    .sort((a, b) => a.at - b.at);
  if (points.length === 0) {
    return (
      <p className="text-sm text-muted" data-testid="fuel-trend-empty">
        최근 30일에 표시할 유종별 판매 가격이 없습니다.
      </p>
    );
  }
  const t1 = Math.max(windowEndMs, points.at(-1)!.at);
  const t0 = Math.min(t1 - TREND_WINDOW_MS, points[0]!.at);
  const focus = series.find((row) => row.code === productCode) ?? series[0]!;
  const selected = focus.points.map((p) => p.price);
  return (
    <div data-testid="fuel-trend" className="fuel-station-history">
      <FuelPriceChart
        label={series.map((row) => trendSummary(row.points, row.label)).join(' ')}
        window={{ from_at: t0, to_at: t1 }}
        series={series.map((row) => ({
          product: row.code,
          points: row.points,
        }))}
      />
      <p
        className={stale || truncated ? 'text-xs text-muted' : 'sr-only'}
        data-testid="fuel-trend-summary"
      >
        {focus.label} 최저 {formatWon(Math.min(...selected))} · 최고{' '}
        {formatWon(Math.max(...selected))} · 최근 {formatWon(selected.at(-1)!)}
        {stale && <span className="ml-1 font-semibold text-warning-text">· 수집 지연</span>}
        {truncated && ' · 최근 기록만'}
      </p>
      <details className="fuel-trend-table" data-testid="fuel-trend-table">
        <summary className="focus-ring list-item min-h-11 cursor-pointer py-3 items-center rounded-sm font-semibold text-ink">
          관측값 표 · {points.length}건
        </summary>
        <VirtualTable
          ariaLabel="주유소 최근 30일 가격 관측값(최근 것부터)"
          data={[...points].reverse()}
          getRowId={(point) => point.code + '-' + point.at}
          virtualized={false}
          columns={[
            {
              id: 'at',
              header: '관측 시각(한국)',
              enableSorting: false,
              cell: ({ row: { original: point } }) => (
                <time dateTime={new Date(point.at).toISOString()}>{kstDateTime(point.at)}</time>
              ),
            },
            {
              id: 'product',
              header: '유종',
              enableSorting: false,
              cell: ({ row }) => row.original.label,
            },
            {
              id: 'price',
              header: '원/L',
              enableSorting: false,
              cell: ({ row: { original: point } }) => (
                <>{Math.round(point.price).toLocaleString('ko-KR')}</>
              ),
            },
          ]}
        />
      </details>
    </div>
  );
}
