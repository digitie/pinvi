import { View, Text } from 'react-native';
import { withOccurrenceKeys } from '@pinvi/domain';
import { useMinuteNow } from '@pinvi/hooks';
import type {
  AirportParkingLot,
  AirportParkingResponse,
  AirportParkingTypicalNow,
} from '@pinvi/schemas';
import {
  comparisonDetail,
  comparisonLabels,
  observationTime,
  occupancy,
  spaces,
} from '../lib/AirportParking';
import { AirportParkingPattern } from './AirportParkingPattern';
import { Body, Heading, Muted, Subheading } from './ui';

const tones = {
  busier: 'bg-warning-bg text-warning-text',
  quieter: 'bg-success-bg text-success-text',
  usual: 'bg-surface-strong text-ink',
};
function Comparison({
  comparison,
  label,
}: {
  comparison: AirportParkingLot['comparison'];
  label?: string | null;
}) {
  if (comparison === 'insufficient') return null;
  return (
    <Text
      className={
        'self-start rounded-full px-3 py-1 text-sm font-pinvi-semibold ' + tones[comparison]
      }
    >
      {label ?? comparisonLabels[comparison]}
    </Text>
  );
}

function Typical({ typical }: { typical: AirportParkingTypicalNow }) {
  if (typical.comparison === 'insufficient') return null;
  const detail = comparisonDetail(typical);
  return (
    <View className="gap-1.5">
      <Comparison comparison={typical.comparison} label={typical.label} />
      {detail ? <Body className="text-pv-on-selected!">{detail}</Body> : null}
      <Muted className="text-pv-on-selected!">
        최근 {typical.history_days}일 같은 요일·시간대 평균 점유율과 비교
      </Muted>
    </View>
  );
}

function Summary({ data, now }: { data: AirportParkingResponse; now: number }) {
  const { totals, typical_now: typical } = data;
  const { available_spaces: free, total_spaces: capacity, observed_at: time } = totals;
  if (free == null && typical.comparison === 'insufficient') return null;
  return (
    <View className="gap-3 rounded-pv-option bg-pv-selected p-4">
      {free != null && capacity != null ? (
        <View className="gap-1">
          <Muted className="text-pv-on-selected!">
            최근 30분 내 관측한 주차장 {totals.lot_count}곳
          </Muted>
          <View className="flex-row flex-wrap items-baseline gap-2">
            <Heading className="text-pv-on-selected!">여유 {spaces.format(free)}면</Heading>
            <Body className="text-pv-on-selected!">전체 {spaces.format(capacity)}면</Body>
          </View>
          {time ? (
            <Muted className="text-pv-on-selected!">{observationTime(time, now)}</Muted>
          ) : null}
        </View>
      ) : null}
      <Typical typical={typical} />
    </View>
  );
}

function OccupancyBar({ percent }: { percent: number }) {
  const tone =
    percent >= 90 ? 'bg-error-text' : percent >= 75 ? 'bg-warning-text' : 'bg-success-text';
  return (
    <View className="h-2 overflow-hidden rounded-full bg-surface-strong">
      <View className={'h-full rounded-full ' + tone} style={{ width: `${percent}%` }} />
    </View>
  );
}

function Lot({ lot, now }: { lot: AirportParkingLot; now: number }) {
  const percent = occupancy(lot);
  const place = [lot.terminal, lot.category].filter(Boolean).join(' · ');
  return (
    <View className="gap-2 rounded-checkbox bg-surface-soft p-4">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Subheading>
          {lot.parking_lot_name} · 여유 {spaces.format(lot.available_spaces)} /{' '}
          {spaces.format(lot.total_spaces)}면
        </Subheading>
        <Comparison comparison={lot.comparison} />
      </View>
      {percent !== null ? <OccupancyBar percent={percent} /> : null}
      <View className="flex-row flex-wrap gap-2">
        {place ? <Body>{place}</Body> : null}
        {percent !== null ? <Body>점유 {Math.round(percent)}%</Body> : null}
        {lot.congestion_label ? <Body>{lot.congestion_label}</Body> : null}
      </View>
      <Muted>
        {observationTime(lot.observed_at, now)}
        {!lot.fresh ? ' · 오래된 정보' : ''}
      </Muted>
    </View>
  );
}

export function AirportParking({ data }: { data: AirportParkingResponse }) {
  const now = useMinuteNow();
  const pattern = data.weekday_hour_available ? data.weekday_hour : null;
  return (
    <View className="gap-3">
      {data.stale ? (
        <Text className="rounded-pv-control bg-warning-bg p-3 text-sm text-warning-text">
          수집이 늦어지고 있어요. 관측 시각을 확인해 주세요.
        </Text>
      ) : null}
      <Summary data={data} now={now} />
      {pattern && pattern.rows.length > 0 ? (
        <AirportParkingPattern pattern={pattern} now={now} />
      ) : null}
      {data.lots.length === 0 ? (
        <Muted>주차 정보가 없습니다.</Muted>
      ) : (
        <View className="gap-0.5 overflow-hidden rounded-pv-option">
          {withOccurrenceKeys(data.lots, (lot) =>
            [lot.terminal, lot.category, lot.parking_lot_name].join('|'),
          ).map(({ item, key }) => (
            <Lot key={key} lot={item} now={now} />
          ))}
        </View>
      )}
      <Muted>출처 · 한국공항공사·인천국제공항공사 주차 정보</Muted>
    </View>
  );
}
