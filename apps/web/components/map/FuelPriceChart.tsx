'use client';
// kor-travel-transport 886735eb fuel-price-chart.tsx 중 주유소 30일 모드.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EChartsLineChart,
  escapeTooltipHtml as escapeHtml,
} from '@kor-travel/ui/echarts-line-chart';
import { nextChartTime } from '@kor-travel/ui/chart-time-selector';
import { normalizeColor } from '@kor-travel/ui/chart-runtime';

import { fuelProductLabel as nameOf, FUEL_PRODUCT_ORDER as FUEL_CHART_ORDER } from '@pinvi/domain';
import { fuelLineValues, kstDateTime, type TrendPoint } from '@/lib/fuelPriceTrend';
const fuelProductLabel = (code: string) => nameOf(code, null, code);
type FuelChartSeries = { product: string; points: TrendPoint[] };
const tokens = ['--brand', '--success', '--warning', '--danger', '--text-secondary'];
const amount = (value?: number | null) =>
  value == null ? '미제공' : value.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const price = (value?: number | null) => (value == null ? '미제공' : `${amount(value)}원/L`);
type TooltipParam = { seriesId?: string; value?: unknown };

export default function FuelPriceChart({
  series,
  label,
  window,
}: {
  series: FuelChartSeries[];
  label: string;
  window: { from_at: number; to_at: number };
}) {
  const host = useRef<HTMLDivElement>(null);
  const [palette, setPalette] = useState<string[]>([]);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const read = () => {
      if (!host.current) return;
      const style = getComputedStyle(host.current);
      const next = [...tokens, '--card', '--text-primary', '--control-line'].map((token) =>
        normalizeColor(style.getPropertyValue(token).trim()),
      );
      setPalette((previous) => (previous.join('|') === next.join('|') ? previous : next));
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'style'],
    });
    if (document.body)
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ['class', 'data-theme', 'style'],
      });
    return () => observer.disconnect();
  }, []);
  const times = useMemo(
    () =>
      [
        ...new Set(
          series.flatMap((row) => row.points.map((point) => point.at).filter(Number.isFinite)),
        ),
      ].sort((a, b) => a - b),
    [series],
  );
  const chartData = useMemo(() => times.map((time) => ({ time, value: 0 })), [times]);
  const options = useMemo(() => {
    const colorFor = (product: string, index: number) =>
      palette[
        (FUEL_CHART_ORDER.indexOf(product) < 0 ? index : FUEL_CHART_ORDER.indexOf(product)) %
          tokens.length
      ];
    const lookup = new Map<string, Map<number, TrendPoint>>();
    const charts = series.flatMap((row, index): Record<string, unknown>[] => {
      const color = colorFor(row.product, index);
      lookup.set(`${row.product}:average`, new Map(row.points.map((point) => [point.at, point])));

      return [
        {
          id: `${row.product}:average`,
          name: fuelProductLabel(row.product),
          type: 'line',
          data: fuelLineValues(row.points),
          connectNulls: false,
          showSymbol: true,
          symbolSize: 5,
          lineStyle: { color, width: 2 },
          itemStyle: { color },
          animation: false,
        },
      ];
    });
    const formatter = (parameters: TooltipParam | TooltipParam[]) => {
      const rows = (Array.isArray(parameters) ? parameters : [parameters]).flatMap((parameter) => {
        if (!Array.isArray(parameter.value) || parameter.value[1] == null) return [];
        const point = lookup.get(parameter.seriesId ?? '')?.get(Number(parameter.value[0]));
        const product = series.find(
          (row) => `${row.product}:average` === parameter.seriesId,
        )?.product;
        return point && product ? [{ point, product }] : [];
      });
      const first = rows[0]?.point;
      const commonTime =
        first && rows.every(({ point }) => point.at === first.at) ? first.at : null;

      if (!first) return '';
      const when = (time: number) => escapeHtml(kstDateTime(time)) + ' KST';
      const header =
        '<header>' +
        (commonTime ? '<strong>' + when(commonTime) + '</strong> · ' : '') +
        '원/L</header>';
      const values = rows.map(
        ({ point, product }) =>
          '<div class="fuel-chart-tooltip-row"><strong>' +
          escapeHtml(fuelProductLabel(product)) +
          '</strong> · 가격 ' +
          escapeHtml(amount(point.price)) +
          (commonTime ? '' : '<br/>' + when(point.at)) +
          '</div>',
      );
      return `<div class="fuel-chart-tooltip">${header}${values.join('')}</div>`;
    };
    return {
      animation: false,
      xAxis: {
        type: 'time',
        splitNumber: 5,
        minInterval: 86400000,
        min: window.from_at,
        max: window.to_at,
        axisLabel: {
          color: palette[4],
          hideOverlap: true,
          formatter: (value: number) => kstDateTime(value).slice(5, 10),
        },
      },
      yAxis: {
        type: 'value',
        scale: true,
        name: '원/L',
        splitNumber: 2,
        axisLabel: { color: palette[4], hideOverlap: true },
        nameTextStyle: { color: palette[4] },
      },
      grid: { left: 52, right: 18, top: 22, bottom: 24 },
      tooltip: {
        backgroundColor: palette[tokens.length],
        borderColor: palette[tokens.length + 2],
        textStyle: { color: palette[tokens.length + 1] },
        show: true,
        trigger: 'axis',
        triggerOn: 'mousemove|click',
        enterable: true,
        confine: true,
        formatter,
      },
      series: charts,
    };
  }, [series, palette, window]);
  const selected = active === null ? null : times[Math.min(active, times.length - 1)];
  return (
    <div ref={host} className="fuel-echarts-block">
      <div className="fuel-echarts" role="img" data-testid="fuel-trend-chart" aria-label={label}>
        {palette.length ? (
          <EChartsLineChart
            data={chartData}
            config={{}}
            xDataKey="time"
            animation={false}
            className="h-full"
            chartOptions={options}
          />
        ) : (
          <p role="status">차트 준비 중…</p>
        )}
      </div>
      <button
        type="button"
        className="sr-only fuel-chart-keyboard"
        aria-label={`${label} 날짜 선택${selected == null ? '' : ' 해제'}`}
        onClick={() => setActive(selected == null ? Math.max(0, times.length - 1) : null)}
        onKeyDown={(event) => {
          const { key } = event;
          if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End')
            return;
          event.preventDefault();
          setActive((index) => {
            // 목록이 줄어 기존 인덱스가 벗어나면 첫 왼쪽 이동도 마지막 시점에 머문다.
            const current = index === null ? null : times[index];
            const move = current === undefined && key === 'ArrowLeft' ? 'End' : key;
            const next = nextChartTime(times, current ?? null, move);
            return next === null ? 0 : times.indexOf(next);
          });
        }}
      >
        {selected == null ? '날짜별 가격 확인' : '날짜 선택 해제'} · 좌우 방향키 / Home / End
      </button>
      <p className="sr-only">
        터치 또는 마우스로 관측 시각과 가격을 확인합니다. 좌우 방향키로 날짜를 선택할 수 있습니다.
      </p>
      <div className="fuel-chart-legend">
        {series.map((row, index) => (
          <span
            key={row.product}
            style={{
              borderLeft: `3px solid var(${tokens[(FUEL_CHART_ORDER.indexOf(row.product) < 0 ? index : FUEL_CHART_ORDER.indexOf(row.product)) % tokens.length]})`,
              paddingInlineStart: '.35rem',
            }}
          >
            {fuelProductLabel(row.product)}
          </span>
        ))}
      </div>

      {selected != null && (
        <div role="status">
          {series.flatMap((row) =>
            row.points
              .filter((point) => point.at === selected)
              .map((point) => (
                <p key={row.product}>
                  {fuelProductLabel(row.product)} · {kstDateTime(point.at)} KST ·{' '}
                  {price(point.price)}
                </p>
              )),
          )}
        </div>
      )}
    </div>
  );
}
