import { useState, type ReactNode } from 'react';
import { colors } from '@pinvi/design-tokens';
import Svg, { Path } from 'react-native-svg';
import { View } from 'react-native';
import { useFuelStationInsights } from '@pinvi/hooks';
import {
  FUEL_PRODUCT_ORDER,
  binText,
  distributionSummary,
  formatWon,
  fuelAverageDiffText,
  fuelGradeVerdict,
  fuelProductLabel,
  kstDateTime,
  stationBinIndex,
  statisticsStamp,
  fuelLineValues,
  TREND_WINDOW_MS,
  trendPoints,
  trendSummary,
  withOccurrenceKeys,
} from '@pinvi/domain';
import type {
  FuelProductCode,
  FuelProductGrade,
  FuelSigunguDistribution,
  FuelStationPriceDistributionResponse,
  FuelStationPriceTrendResponse,
} from '@pinvi/schemas';
import { apiClient } from '../lib/api';
import { Body, Button, ChipGroup, Muted, Subheading } from './ui';
import { TransportResult } from './TransportResult';

const productName = (code: string) => fuelProductLabel(code, null, code);

function Histogram({
  area,
  price,
  label,
}: {
  area: FuelSigunguDistribution;
  price?: number | null;
  label: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const selected = stationBinIndex(area, price);
  const peak = Math.max(1, ...area.histogram.map((bin) => bin.count));
  if (!area.sufficient)
    return (
      <Muted>
        {area.label} {area.station_count}곳 · 최저 {formatWon(area.minimum_price)} · 평균{' '}
        {formatWon(area.average_price)} · 최고 {formatWon(area.maximum_price)} · 가격 분포를 비교할
        표본이 부족합니다.
      </Muted>
    );
  return (
    <>
      <Button
        variant="secondary"
        label={expanded ? '가격 분포 접기' : area.label + ' 가격 분포'}
        onPress={() => setExpanded(!expanded)}
      />
      {expanded ? (
        <>
          <Body>{distributionSummary(area, label, price)}</Body>
          {area.histogram.map((bin, index) => (
            <View key={bin.start} className="gap-1">
              <Body>
                {binText(
                  bin.start,
                  bin.end,
                  index === area.histogram.length - 1,
                  area.maximum_price,
                )}{' '}
                · {bin.count}곳{selected === index ? ' · 이 주유소' : ''}
              </Body>
              <View className="h-2 rounded-sm bg-surface-strong">
                <View
                  className={
                    selected === index ? 'h-2 rounded-sm bg-primary' : 'h-2 rounded-sm bg-muted'
                  }
                  style={{ width: `${(bin.count / peak) * 100}%` }}
                />
              </View>
            </View>
          ))}
        </>
      ) : null}
    </>
  );
}

function Comparison({ data }: { data: FuelStationPriceDistributionResponse }) {
  const { station, sigungu, product_code, generated_at, update_pending } = data.distribution;
  const label = productName(product_code);
  if (station?.price == null) return <Muted>{label} 비교 가격이 없습니다.</Muted>;
  return (
    <>
      <Subheading>
        {label} 비교 기준 {formatWon(station.price)}
      </Subheading>
      <Muted>
        {[statisticsStamp(generated_at), data.stale && '오래된 통계', update_pending && '갱신 중']
          .filter(Boolean)
          .join(' · ')}
      </Muted>
      {station.comparisons.map((row) => (
        <Body key={row.scope}>
          {row.label} ·{' '}
          {row.sufficient ? fuelGradeVerdict(row.grade, row.grade_label) : '비교 부족'} ·{' '}
          {fuelAverageDiffText(row.difference)}
        </Body>
      ))}
      {sigungu ? (
        <Histogram area={sigungu} price={station.price} label={label} />
      ) : (
        <Muted>이 시군구의 {label} 통계가 없습니다.</Muted>
      )}
    </>
  );
}

function PriceTrend({ data, code }: { data: FuelStationPriceTrendResponse; code: string }) {
  const [receivedAt] = useState(() => Date.now());
  const [count, setCount] = useState(0);
  const points = trendPoints(data.items, code);
  if (!points.length)
    return <Muted>최근 30일에 표시할 {productName(code)} 판매 가격이 없습니다.</Muted>;
  const prices = points.map((p) => p.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const end = Math.max(receivedAt, points.at(-1)!.at);
  const start = Math.min(end - TREND_WINDOW_MS, points[0]!.at);
  // 중간에 관측이 없는 날은 선을 끊고 한 번만 관측된 가격도 점으로 남긴다.
  let move = true;
  let line = '';
  let dots = '';
  for (const [at, price] of fuelLineValues(points)) {
    if (price === null) {
      move = true;
      continue;
    }
    const x = 4 + (292 * (at - start)) / (end - start);
    const y = max === min ? 50 : 94 - (88 * (price - min)) / (max - min);
    line += `${move ? 'M' : 'L'}${x} ${y} `;
    dots += `M${x} ${y}h0.01 `;
    move = false;
  }
  return (
    <>
      <Body>{trendSummary(points, productName(code))}</Body>
      <View className="rounded-md bg-surface-soft p-2">
        <Muted>{formatWon(max)}/L</Muted>
        <Svg width="100%" height={100} viewBox="0 0 300 100" preserveAspectRatio="none">
          <Path d={line} stroke={colors.cta} strokeWidth={2} fill="none" />
          <Path d={dots} stroke={colors.cta} strokeWidth={5} strokeLinecap="round" fill="none" />
        </Svg>
        <Muted>{formatWon(min)}/L</Muted>
      </View>
      <Muted>
        {kstDateTime(start).slice(0, 10)} ~ {kstDateTime(end).slice(0, 10)} · 한국 시간
        {data.stale ? ' · 수집 지연' : ''}
        {data.truncated ? ' · 최근 기록만' : ''}
      </Muted>
      <Button
        variant="secondary"
        label={count ? '관측값 접기' : '관측값 표 · ' + points.length + '건'}
        onPress={() => setCount(count ? 0 : 10)}
      />
      {withOccurrenceKeys(points.slice(Math.max(0, points.length - count)).reverse(), (p) =>
        String(p.at),
      ).map(({ item, key }) => (
        <Body key={key}>
          {kstDateTime(item.at)} · {formatWon(item.price)}/L
        </Body>
      ))}
      {count > 0 && count < points.length ? (
        <Button variant="secondary" label="관측값 더 보기" onPress={() => setCount(count + 10)} />
      ) : null}
    </>
  );
}

export function FuelInsights({
  stationId,
  products,
  current,
}: {
  stationId: string;
  products: string[];
  current: (grades?: FuelProductGrade[]) => ReactNode;
}) {
  const [product, setProduct] = useState<FuelProductCode | null>(null);
  const { distribution, trend, retryDistribution, retryTrend } = useFuelStationInsights(
    apiClient,
    stationId,
    product,
  );
  const [last, setLast] = useState<FuelStationPriceDistributionResponse | null>(null);
  if (distribution?.state === 'ok' && distribution.data !== last) setLast(distribution.data);
  if (distribution?.state === 'disabled') return current();

  const available = new Set(products);
  if (trend?.state === 'ok')
    for (const row of trend.data.items)
      if (row.price && row.price > 0) available.add(row.product_code);
  const choices = FUEL_PRODUCT_ORDER.filter((code): code is FuelProductCode => available.has(code));
  const code =
    product ??
    (distribution?.state === 'ok' ? distribution.data.distribution.product_code : choices[0]) ??
    'B027';
  return (
    <View className="gap-2 py-2">
      {choices.length > 1 ? (
        <ChipGroup
          value={code}
          options={choices.map((value) => ({ value, label: productName(value) }))}
          onChange={(value) => setProduct(value as FuelProductCode)}
        />
      ) : null}
      {current(last?.distribution.station?.product_grades)}
      <TransportResult state={distribution} retry={retryDistribution} label="가격 비교">
        {(data) => <Comparison data={data} />}
      </TransportResult>
      <Subheading>최근 30일 유가</Subheading>
      <TransportResult state={trend} retry={retryTrend} label="가격 이력">
        {(data) => <PriceTrend key={code} data={data} code={code} />}
      </TransportResult>
    </View>
  );
}
