import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '@pinvi/design-tokens';
import {
  FUEL_PRODUCT_ORDER,
  formatFuelPrice,
  formatWon,
  fuelLineValues,
  fuelProductLabel,
  kstDateTime,
  TREND_WINDOW_MS,
  trendPoints,
  trendSummary,
  withOccurrenceKeys,
  type TrendPoint,
} from '@pinvi/domain';
import type { FuelStationPriceTrendResponse } from '@pinvi/schemas';
import { usePalette } from '../lib/theme';
import { DisclosureRow, RowGroup } from './DisclosureRow';
import { Body, Button, Muted } from './ui';

const strokes = {
  light: [
    colors.cta,
    colors['success-text'],
    colors['warning-text'],
    colors['error-text'],
    colors.muted,
  ],
  dark: ['#ffb2be', '#8fe9b4', '#ffd18c', '#ffaaa3', '#bcbcc6'],
};

function Line({
  points,
  color,
  x,
  y,
}: {
  points: TrendPoint[];
  color: string;
  x: (at: number) => number;
  y: (price: number) => number;
}) {
  let move = true;
  let line = '',
    dots = '';
  for (const [at, price] of fuelLineValues(points)) {
    if (price === null) {
      move = true;
      continue;
    }
    const xy = x(at) + ' ' + y(price);
    line += (move ? 'M' : 'L') + xy + ' ';
    dots += 'M' + xy + 'h0.01 ';
    move = false;
  }
  return (
    <>
      <Path d={line} stroke={color} strokeWidth={2} fill="none" />
      <Path d={dots} stroke={color} strokeWidth={5} strokeLinecap="round" fill="none" />
    </>
  );
}

export function FuelTrend({ data, code }: { data: FuelStationPriceTrendResponse; code: string }) {
  const palette = usePalette();
  const tones = palette.dark ? strokes.dark : strokes.light;
  const [receivedAt] = useState(() => Date.now());
  const [count, setCount] = useState(0);
  const chartWidth = useRef(0);
  const [selected, setSelected] = useState<number>();
  const series = FUEL_PRODUCT_ORDER.map((product, i) => ({
    product,
    label: fuelProductLabel(product, null, product),
    color: tones[i] ?? palette.ink,
    points: trendPoints(data.items, product),
  })).filter((row) => row.points.length);
  const focus = series.find((row) => row.product === code) ?? series[0];
  if (!focus) return <Muted>최근 30일에 표시할 유종별 판매 가격이 없습니다.</Muted>;
  const points = series
    .flatMap((row) => row.points.map((p) => ({ ...p, label: row.label })))
    .sort((a, b) => b.at - a.at);
  const times = [...new Set(points.map((p) => p.at))].reverse();
  const prices = points.map((p) => p.price);
  const min = Math.min(...prices),
    max = Math.max(...prices);
  const end = Math.max(receivedAt, times.at(-1)!);
  const start = Math.min(end - TREND_WINDOW_MS, times[0]!);
  const x = (at: number) => 4 + (292 * (at - start)) / (end - start);
  const y = (price: number) => (max === min ? 50 : 94 - (88 * (price - min)) / (max - min));
  const index = selected === undefined ? -1 : times.indexOf(selected);
  return (
    <>
      <Body>{trendSummary(focus.points, focus.label)}</Body>
      <View className="gap-2 rounded-pv-option bg-surface-soft p-4">
        <View className="flex-row flex-wrap gap-3">
          {series.map((row) => (
            <View key={row.product} className="flex-row items-center gap-1">
              <View style={{ backgroundColor: row.color, width: 12, height: 4 }} />
              <Text className="text-sm text-body">{row.label}</Text>
            </View>
          ))}
        </View>
        <Muted>{formatWon(max)}/L</Muted>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="유가 그래프에서 관측값 확인"
          onLayout={(e) => {
            chartWidth.current = e.nativeEvent.layout.width;
          }}
          onPress={(event) => {
            const width = chartWidth.current;
            const pos = width ? (event.nativeEvent.locationX * 300) / width : 300;
            setSelected(
              times.reduce((best, at) =>
                Math.abs(x(at) - pos) < Math.abs(x(best) - pos) ? at : best,
              ),
            );
          }}
        >
          <Svg width="100%" height={130} viewBox="0 0 300 100" preserveAspectRatio="none">
            {series.map((row) => (
              <Line key={row.product} {...row} x={x} y={y} />
            ))}
            {index >= 0 ? (
              <Path
                d={'M' + x(times[index]!) + ' 0v100'}
                stroke={palette.muted}
                strokeDasharray="3 3"
              />
            ) : null}
          </Svg>
        </Pressable>
        <Muted>{formatWon(min)}/L</Muted>
        {index < 0 ? (
          <Muted>그래프를 누르면 가까운 관측 시각의 가격을 볼 수 있어요.</Muted>
        ) : (
          <>
            <Text accessibilityLiveRegion="polite" className="text-body">
              {kstDateTime(times[index]!)} ·{' '}
              {points
                .filter((p) => p.at === selected)
                .map((p) => p.label + ' ' + formatFuelPrice(p.price))
                .join(' · ')}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <Button
                variant="secondary"
                label="이전 관측"
                disabled={index === 0}
                onPress={() => setSelected(times[index - 1])}
              />
              <Button
                variant="secondary"
                label="다음 관측"
                disabled={index === times.length - 1}
                onPress={() => setSelected(times[index + 1])}
              />
            </View>
          </>
        )}
      </View>
      <Muted>
        {kstDateTime(start).slice(0, 10)} ~ {kstDateTime(end).slice(0, 10)} · 한국 시간
        {data.stale ? ' · 수집 지연' : ''}
        {data.truncated ? ' · 최근 기록만' : ''}
      </Muted>
      <Muted>관측이 없는 날은 선을 잇지 않습니다. 최근 관측 가격과 현재가는 다를 수 있어요.</Muted>
      <RowGroup>
        <DisclosureRow
          label="관측값 표"
          value={points.length + '건'}
          expanded={count > 0}
          onPress={() => setCount(count ? 0 : 10)}
        >
          {withOccurrenceKeys(points.slice(0, count), (p) => p.label + p.at).map(
            ({ item, key }) => (
              <View
                key={key}
                className="flex-row flex-wrap justify-between gap-1 border-b border-hairline py-2"
              >
                <Text className="text-sm text-muted">{kstDateTime(item.at)}</Text>
                <Text className="text-sm tabular-nums text-ink">
                  {item.label} · {formatFuelPrice(item.price)}
                </Text>
              </View>
            ),
          )}
          {count < points.length ? (
            <Button variant="ghost" label="관측값 더 보기" onPress={() => setCount(count + 10)} />
          ) : null}
        </DisclosureRow>
      </RowGroup>
    </>
  );
}
