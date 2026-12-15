'use client';

import { X } from 'lucide-react';
import { useState, type PointerEvent } from 'react';
import {
  TREND_WINDOW_MS,
  kstDateTime,
  kstDay,
  trendLinePath,
  trendPoints,
  trendSummary,
} from '@/lib/fuelPriceTrend';
import { VirtualTable } from '@kor-travel/ui/virtual-table';
import { formatWon, fuelProductLabel, FUEL_PRODUCT_ORDER } from '@pinvi/domain';
import type { FuelStationPricePoint } from '@pinvi/schemas';

/**
 * "최근 30일 유가" 선 그래프 — transport `FuelStationPriceHistory`와 같은 원천(service export 가격 이력)·같은 규칙:
 * 판매 가격(양수)만 점으로 쓰고 보간하지 않는다 — 관측이 하나도 없는 한국 날짜가 끼면 선을 끊는다(transport
 * `fuel-chart-model` `fuelLineValues` maxGapDays=1). 가로축은 받은 시각까지의 30일 창 전체다. 모든 유종을 함께 그리고 선 모양과 유종 이름을 함께 표시한다.
 * 그래프는 장식이 아닌 정보라 `role="img"` + 요약 문장을 aria-label로 두고, 같은 값을 표(접힘)로도 준다.
 */

const W = 320;
const H = 148;
const PAD_LEFT = 42;
const PAD_RIGHT = 4;
const PAD_TOP = 18;
const PAD_BOTTOM = 22;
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
  /** 30일 창의 끝(응답을 받은 시각). 가로축은 [끝 - 30일, 끝]이다. */
  windowEndMs: number;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const series = FUEL_PRODUCT_ORDER.map((code, i) => ({
    code,
    label: fuelProductLabel(code, null, code),
    points: trendPoints(items, code),
    color: [
      'text-blue-600 dark:text-blue-400',
      'text-green-700 dark:text-green-400',
      'text-amber-700 dark:text-amber-400',
      'text-purple-600 dark:text-purple-400',
      'text-ink',
    ][i],
    dash: ['', '', '', '9 3 2 3', '1 3'][i],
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
  const prices = points.map((p) => p.price);
  let lo = Math.min(...prices);
  let hi = Math.max(...prices);
  if (hi - lo < 20) {
    const mid = (hi + lo) / 2;
    lo = mid - 10;
    hi = mid + 10;
  }
  const step = Math.max(10, Math.ceil((hi - lo) / 30) * 10);
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  const t1 = Math.max(windowEndMs, points[points.length - 1]!.at);
  const t0 = Math.min(t1 - TREND_WINDOW_MS, points[0]!.at);
  const span = Math.max(1, t1 - t0);
  const x = (t: number) => PAD_LEFT + ((t - t0) / span) * (W - PAD_LEFT - PAD_RIGHT);
  const y = (p: number) => PAD_TOP + ((hi - p) / (hi - lo)) * (H - PAD_TOP - PAD_BOTTOM);
  const focus = series.find((row) => row.code === productCode) ?? series[0]!;
  const selected = focus.points.map((p) => p.price);
  const summary = series.map((row) => trendSummary(row.points, row.label)).join(' ');
  const selectedPoint = picked === null ? null : points[picked];
  function pick(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const px = ((event.clientX - bounds.left) * W) / bounds.width;
    const py = ((event.clientY - bounds.top) * H) / bounds.height;
    const distance = (point: (typeof points)[number]) =>
      Math.hypot(x(point.at) - px, y(point.price) - py);
    setPicked(
      points.reduce((best, pt, i) => (distance(pt) < distance(points[best]!) ? i : best), 0),
    );
  }
  return (
    <div className="space-y-1" data-testid="fuel-trend">
      <div
        className="relative"
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setPicked(null);
        }}
        onPointerCancel={() => setPicked(null)}
      >
        <svg
          viewBox={'0 0 ' + W + ' ' + H}
          className="h-auto w-full touch-pan-y"
          role="img"
          aria-label={summary + ' 아래 표에 같은 값이 있습니다.'}
          data-testid="fuel-trend-chart"
          onPointerDown={pick}
          onPointerMove={pick}
        >
          <text className="fill-muted text-xs" x={PAD_LEFT - 6} y={11} textAnchor="end">
            원/L
          </text>
          {Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step).map(
            (tick) => (
              <g key={tick}>
                <line
                  x1={PAD_LEFT}
                  x2={W - PAD_RIGHT}
                  y1={y(tick)}
                  y2={y(tick)}
                  className="stroke-hairline"
                />
                <text
                  x={PAD_LEFT - 6}
                  y={y(tick) + 4}
                  textAnchor="end"
                  className="fill-muted text-xs"
                >
                  {tick.toLocaleString('ko-KR')}
                </text>
              </g>
            ),
          )}
          {series.map((row) => {
            const end = row.points.at(-1)!;
            return (
              <g key={row.code} className={row.color} data-product={row.code}>
                <path
                  d={trendLinePath(row.points, x, y)}
                  fill="none"
                  stroke="currentColor"
                  strokeDasharray={row.dash}
                  strokeWidth={row.code === productCode ? 2.5 : 1.8}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {row.points.map((point) => (
                  <circle
                    key={point.at}
                    cx={x(point.at)}
                    cy={y(point.price)}
                    r={point === end ? 3.5 : 1.7}
                    fill="currentColor"
                  >
                    <title>
                      {row.label} {kstDateTime(point.at)} {formatWon(point.price)}
                    </title>
                  </circle>
                ))}
              </g>
            );
          })}
          {[0.13, 0.39, 0.65, 0.91].map((fraction) => {
            const time = t0 + span * fraction;
            return (
              <text
                key={fraction}
                x={x(time)}
                y={H - 5}
                textAnchor="middle"
                className="fill-muted text-xs"
              >
                {kstDay(time)}
              </text>
            );
          })}
          {selectedPoint && (
            <g>
              <line
                x1={x(selectedPoint.at)}
                x2={x(selectedPoint.at)}
                y1={PAD_TOP}
                y2={H - PAD_BOTTOM}
                strokeDasharray="3 3"
                className="stroke-muted"
              />
              <circle
                cx={x(selectedPoint.at)}
                cy={y(selectedPoint.price)}
                r={4}
                className="fill-surface stroke-ink"
                strokeWidth={2}
              />
            </g>
          )}
        </svg>
        {selectedPoint && (
          <div
            className={
              'absolute top-1 rounded-lg border border-hairline bg-surface p-2 text-left text-xs shadow-card ' +
              (x(selectedPoint.at) > W / 2 ? 'left-1' : 'right-1')
            }
            data-testid="fuel-trend-tooltip"
          >
            <div className="flex items-center gap-1 border-b border-hairline pb-1">
              <time>{kstDateTime(selectedPoint.at)} KST · 원/L</time>
              <button
                type="button"
                className="focus-ring inline-flex size-8 items-center justify-center"
                aria-label="가격 정보 닫기"
                onClick={() => setPicked(null)}
              >
                <X size={16} aria-hidden />
              </button>
            </div>
            <span className="mt-1 block font-semibold">
              {selectedPoint.label} · 가격 {selectedPoint.price.toLocaleString('ko-KR')}
            </span>
          </div>
        )}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {series.map((row) => (
          <li key={row.code} className="inline-flex items-center gap-1">
            <svg aria-hidden="true" className={row.color} width="22" height="8">
              <path d="M0 4H22" stroke="currentColor" strokeWidth={2} strokeDasharray={row.dash} />
            </svg>
            {row.label}
            <span className="sr-only"> {formatWon(row.points.at(-1)!.price)}</span>
          </li>
        ))}
      </ul>
      <p
        className={stale || truncated ? 'text-xs text-muted' : 'sr-only'}
        data-testid="fuel-trend-summary"
      >
        {focus.label} 최저 {formatWon(Math.min(...selected))} · 최고{' '}
        {formatWon(Math.max(...selected))} · 최근 {formatWon(selected.at(-1)!)}
        {stale && <span className="ml-1 font-semibold text-warning-text">· 수집 지연</span>}
        {truncated && ' · 최근 기록만'}
      </p>
      <details className="text-sm" data-testid="fuel-trend-table">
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
