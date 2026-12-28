import { useState, type ReactNode } from 'react';
import { FuelTrend } from './FuelTrend';
import { FuelStationLink, LegacyFuelHistory } from './FuelStationExtras';
import { Text, View } from 'react-native';
import { useFuelStationInsights } from '@pinvi/hooks';
import {
  FUEL_PRODUCT_ORDER,
  formatFuelPrice,
  fuelGradeTone,
  type FuelPriceRow,
  binText,
  distributionSummary,
  formatWon,
  fuelAverageDiffText,
  fuelAverageDiffSpeech,
  fuelGradeVerdict,
  fuelProductLabel,
  stationBinIndex,
  statisticsStamp,
} from '@pinvi/domain';
import type {
  FuelProductCode,
  FuelStationItem,
  FuelProductGrade,
  FuelSigunguDistribution,
  FuelStationPriceDistributionResponse,
} from '@pinvi/schemas';
import { apiClient } from '../lib/api';
import { Body, Button, ChipGroup, Muted, Subheading } from './ui';
import { TransportResult } from './TransportResult';

const productName = (code: string) => fuelProductLabel(code, null, code);

function Histogram({
  minimumSample,
  area,
  price,
  label,
}: {
  minimumSample: number;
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
        표본이 부족합니다(최소 {minimumSample}곳).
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

function Comparison({
  data,
  price,
}: {
  data: FuelStationPriceDistributionResponse;
  price?: number;
}) {
  const { station, sigungu, product_code, generated_at, update_pending } = data.distribution;
  const label = productName(product_code);
  if (station?.price == null || !station.comparisons.length)
    return <Muted>{label} 비교 가격이 없습니다.</Muted>;
  return (
    <>
      <Muted>
        {[
          price !== station.price && label + ' 등급 기준 ' + formatFuelPrice(station.price),
          statisticsStamp(generated_at),
          data.stale && '가격 통계가 하루 넘게 갱신되지 않았습니다.',
          update_pending && '최신 수집 반영 대기',
        ]
          .filter(Boolean)
          .join(' · ')}
      </Muted>
      <View className="flex-row flex-wrap justify-around gap-2">
        {station.comparisons.map((row) => {
          const scope =
            row.scope === 'nationwide'
              ? '전국'
              : row.scope === 'sido'
                ? (data.distribution.sido_name ?? row.label)
                : row.label;
          const tone = fuelGradeTone(row.grade);
          const ring = {
            cheap: 'border-success-text',
            fair: 'border-ink',
            pricey: 'border-warning-text',
            expensive: 'border-error-text',
            none: 'border-hairline',
          }[tone];
          const verdict = row.sufficient
            ? fuelGradeVerdict(row.grade, row.grade_label)
            : '비교 부족';
          return (
            <View
              key={row.scope}
              accessible
              accessibilityLabel={[
                scope,
                verdict,
                fuelAverageDiffText(row.difference),
                Number.isFinite(row.average_price)
                  ? row.station_count +
                    '곳 중 ' +
                    fuelAverageDiffSpeech(row.average_price, row.difference) +
                    ', 낮은 가격부터 ' +
                    Math.round(row.percentile) +
                    '%'
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              className="min-w-20 flex-1 items-center gap-1"
            >
              <View
                className={'h-20 w-20 items-center justify-center rounded-full border-4 ' + ring}
              >
                <Text className="text-xl font-pinvi-bold text-ink">
                  {row.sufficient ? (row.grade ?? '–') : '–'}
                </Text>
                <Text numberOfLines={2} className="text-xs text-body">
                  {scope}
                </Text>
              </View>
              <Text className="text-sm font-pinvi-semibold text-ink">
                {row.sufficient ? (row.grade_label ?? '비교 부족') : '비교 부족'}
              </Text>
              <Text className="text-xs text-muted">{fuelAverageDiffText(row.difference)}</Text>
            </View>
          );
        })}
      </View>
      {sigungu ? (
        <Histogram
          minimumSample={data.distribution.minimum_sample}
          area={sigungu}
          price={station.price}
          label={label}
        />
      ) : (
        <Muted>이 시군구의 {label} 통계가 없습니다.</Muted>
      )}
    </>
  );
}

function fuelSelection(
  rows: FuelPriceRow[],
  product: FuelProductCode | null,
  distribution: ReturnType<typeof useFuelStationInsights>['distribution'],
) {
  const available = new Set(rows.map((row) => row.key));
  const choices = FUEL_PRODUCT_ORDER.filter((code): code is FuelProductCode => available.has(code));
  const code =
    product ??
    (distribution?.state === 'ok' ? distribution.data.distribution.product_code : choices[0]) ??
    'B027';
  const row = rows.find((r) => r.key === code);
  return { choices, code, row };
}

function CertificationBadges({
  station,
}: {
  station?: FuelStationPriceDistributionResponse['station'];
}) {
  if (!station || (!station.is_kpetro && !station.is_electronic)) return null;
  return (
    <View className="flex-row flex-wrap gap-2">
      {station.is_kpetro === true ? (
        <Text
          accessibilityLabel="품질인증 · 오피넷에 품질인증 주유소로 표시된 곳입니다."
          className="rounded-full bg-success-text px-3 py-1 text-xs font-pinvi-semibold text-on-primary"
        >
          품질인증
        </Text>
      ) : null}
      {station.is_electronic === true ? (
        <Text
          accessibilityLabel="전산보고 · 석유 거래상황 전산보고 주유소입니다."
          className="rounded-full bg-surface-strong px-3 py-1 text-xs font-pinvi-semibold text-ink"
        >
          전산보고
        </Text>
      ) : null}
    </View>
  );
}

function ProductSummary({
  choices,
  code,
  row,
  grades,
  onChange,
}: ReturnType<typeof fuelSelection> & {
  grades?: FuelProductGrade[];
  onChange: (code: FuelProductCode) => void;
}) {
  const grade = grades?.find((g) => g.product_code === code && g.price === row?.price)?.grade;
  return (
    <>
      {choices.length > 1 ? (
        <ChipGroup
          label="비교 유종"
          value={code}
          options={choices.map((value) => ({ value, label: productName(value) }))}
          onChange={(value) => {
            const choice = choices.find((candidate) => candidate === value);
            if (choice) onChange(choice);
          }}
        />
      ) : null}
      {row ? (
        <Text
          testID="fuel-selected-price"
          className="text-xl font-pinvi-bold tabular-nums text-primary"
        >
          {row.label} {formatFuelPrice(row.price)}
          {grade ? ' (' + grade + ')' : ''}
          {row.old ? ' · 오래됨' : ''}
        </Text>
      ) : null}
    </>
  );
}

export function FuelInsights({
  item,
  stationId,
  rows,
  actions,
  current,
}: {
  item: FuelStationItem;
  stationId: string;
  rows: FuelPriceRow[];
  actions?: ReactNode;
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
  if (distribution?.state === 'disabled' && trend?.state === 'disabled')
    return (
      <>
        {current()}
        {actions}
        <LegacyFuelHistory featureId={item.feature_id} />
      </>
    );

  const { choices, code, row } = fuelSelection(rows, product, distribution);
  const grades = last?.distribution.station?.product_grades;
  return (
    <View className="gap-2 py-2">
      <ProductSummary
        choices={choices}
        code={code}
        row={row}
        grades={grades}
        onChange={setProduct}
      />
      {actions}
      <CertificationBadges station={last?.station} />
      {current(grades)}
      {!distribution && last ? <Comparison data={last} /> : null}
      <TransportResult state={distribution} retry={retryDistribution} label="가격 비교">
        {(data) => <Comparison data={data} price={row?.price} />}
      </TransportResult>

      <Subheading>최근 30일 유가</Subheading>
      <TransportResult state={trend} retry={retryTrend} label="가격 이력">
        {(data) => <FuelTrend data={data} code={code} />}
      </TransportResult>
      {distribution?.state === 'ok' ? (
        <FuelStationLink item={item} data={distribution.data} />
      ) : null}
    </View>
  );
}
