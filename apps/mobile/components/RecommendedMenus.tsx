import { FuelInsights } from './FuelInsights';
import {
  formatFuelPrice,
  fuelDateTime,
  restAreaFuelStationLabel,
  formatWon,
  withOccurrenceKeys,
  fuelGradeVerdict,
  fuelGradeTone,
  fuelAverageDiffSpeech,
  fuelBrand,
  fuelStationFacilities,
  fuelStationPriceRows,
  restAreaFuelPriceRows,
  type FuelPriceRow,
} from '@pinvi/domain';
import type {
  RestAreaItem,
  TransportDetailResponse,
  RestAreaMenuItem,
  FuelProductGrade,
  FuelStationItem,
  TransportItem,
} from '@pinvi/schemas';
import { Button, Muted } from './ui';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { useState, type ReactNode } from 'react';
import { Text, View, Pressable } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { FuelBrandLine, LegacyFuelHistory } from './FuelStationExtras';
import { MapActions, MapContact } from './MapDetailSheet';
import { useMinuteNow } from '@pinvi/hooks';
import { ApiError, transportApi } from '@pinvi/api-client';
import { getRecommendedMenuNames, getUnmatchedMenuNames, type RestAreaFood } from '@pinvi/schemas';
import { apiClient } from '../lib/api';

function unavailableDetail(error: unknown) {
  return (
    error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429
  );
}

/** 선택한 장소와 마커가 같은 교통 상태 ID를 가리키면 상세 캐시도 공유한다. */
type PlaceContact = { address_line?: string | null; phone?: string | null };
export function TransportMenus({
  place,
  showFuel = false,
  marker,
  actions,
  layer,
  featureId,
}: {
  place?: PlaceContact | null;
  showFuel?: boolean;
  marker?: FuelStationItem;
  actions?: ReactNode;
  layer: 'rest_area' | 'fuel_station';
  featureId: string;
}) {
  const now = useMinuteNow();
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['transport', 'detail', layer, featureId],
    queryFn: ({ signal }) => transportApi(apiClient).detail(layer, featureId, { signal }),
    staleTime: 60_000,
    retry: false,
  });
  // 상세 응답이 늦거나 실패해도 선택한 마커의 가격표는 즉시 유지한다.
  if (marker) {
    if (data?.item.layer !== 'fuel_station' || data.item.feature_id !== marker.feature_id) {
      return (
        <>
          <FuelInfo item={marker} nowMs={now} />
          {actions}
          {error && !unavailableDetail(error) ? (
            <Button variant="secondary" label="다시 시도" onPress={() => void refetch()} />
          ) : null}
        </>
      );
    }
    return <MenuDetail data={data} showFuel now={now} actions={actions} />;
  }
  const title = layer === 'rest_area' ? '휴게소 주유·먹거리' : '주유소 유가';
  if (!data) {
    return (
      <DetailStatus
        layer={layer}
        title={title}
        showFuel={showFuel}
        error={error}
        isPending={isPending}
        refetch={refetch}
      />
    );
  }
  const item = data.item;
  if (item.layer !== layer || item.feature_id !== featureId) return null;
  return (
    <MenuDetail
      place={place}
      data={data}
      showFuel={showFuel}
      title={showFuel ? title : undefined}
      now={now}
    />
  );
}
function DetailStatus({
  layer,
  title,
  showFuel,
  error,
  isPending,
  refetch,
}: {
  layer: 'rest_area' | 'fuel_station';
  title: string;
  showFuel: boolean;
  error: unknown;
  isPending: boolean;
  refetch: () => void;
}) {
  if (unavailableDetail(error)) return null;
  if (!showFuel)
    return layer === 'rest_area' && error ? (
      <Button variant="secondary" label="먹거리 다시 시도" onPress={() => void refetch()} />
    ) : null;
  return (
    <View className="gap-2 border-t border-hairline pt-3">
      <SectionTitle text={title} />
      {isPending ? (
        <Muted>
          {layer === 'rest_area' ? '휴게소 정보 불러오는 중…' : '주유소 유가 불러오는 중…'}
        </Muted>
      ) : (
        <>
          <Muted>
            {layer === 'rest_area'
              ? '휴게소 정보를 잠시 불러올 수 없습니다.'
              : '주유소 유가를 잠시 불러올 수 없습니다.'}
          </Muted>
          <Button variant="secondary" label="다시 시도" onPress={() => void refetch()} />
        </>
      )}
    </View>
  );
}

function MenuDetail({
  place,
  actions,
  data,
  showFuel,
  title,
  now,
}: {
  place?: PlaceContact | null;
  data: TransportDetailResponse;
  actions?: ReactNode;
  showFuel: boolean;
  title?: string;
  now: number;
}) {
  const item = data.item;
  const layer = item.layer;
  const stationId =
    item.layer === 'fuel_station' && data.fuel_insights_available ? item.natural_key?.trim() : null;
  return (
    <View className={title ? 'gap-3 border-t border-hairline pt-3' : 'gap-3'}>
      {title ? <SectionTitle text={title} /> : null}
      {item.layer === 'fuel_station' && data.operation_unconfirmed === true ? (
        <Text className="font-pinvi-semibold text-warning-text">
          운영 여부 확인 필요 · 90일 넘게 유가 정보가 없습니다.
        </Text>
      ) : null}
      {item.layer === 'fuel_station' ? (
        <StationPanel
          station={item}
          stationId={stationId}
          place={place}
          actions={actions}
          now={now}
        />
      ) : showFuel ? (
        <FuelInfo item={item} nowMs={now} stale={data.fuel_price_freshness?.stale} />
      ) : null}
      {data.food && data.food.menu_count > 0 ? (
        <FoodSection
          key={data.food.std_rest_code}
          food={data.food}
          paired={layer === 'fuel_station'}
        />
      ) : null}
    </View>
  );
}

function StationPanel({
  station,
  stationId,
  place,
  actions,
  now,
}: {
  station: FuelStationItem;
  stationId?: string | null;
  place?: PlaceContact | null;
  actions?: ReactNode;
  now: number;
}) {
  const address = station.address?.road ?? station.address?.jibun;
  const controls =
    actions ?? (address ? <MapActions fuel title={station.name} address={address} /> : null);
  const rows = fuelStationPriceRows(station.prices ?? [], now);
  return (
    <>
      <FuelBrandLine brand={fuelBrand(station.brand_code, station.brand_name)} />
      {stationId ? (
        <FuelInsights
          key={stationId}
          item={station}
          stationId={stationId}
          rows={rows}
          actions={controls}
          current={(grades) => <Prices rows={rows} grades={grades} />}
        />
      ) : (
        <>
          {controls}
          <Prices rows={rows} />
          <LegacyFuelHistory key={station.feature_id} featureId={station.feature_id} />
        </>
      )}
      <StationDetails station={station} place={place} address={address} showContact={!actions} />
      <Source rows={rows} base={station.source_last_seen_at} />
    </>
  );
}

function StationDetails({
  station,
  place,
  address,
  showContact,
}: {
  station: FuelStationItem;
  place?: PlaceContact | null;
  address?: string | null;
  showContact: boolean;
}) {
  const facilities = fuelStationFacilities(station);
  const extraAddress = address?.trim() === place?.address_line?.trim() ? null : address;
  const extraPhone =
    station.phone?.replace(/[^0-9]/g, '') === place?.phone?.replace(/[^0-9]/g, '')
      ? null
      : station.phone;
  if (!facilities.length && (!showContact || (!extraAddress && !extraPhone))) return null;
  return (
    <View className="gap-2">
      <SectionTitle text="주유소 정보" />
      {showContact ? (
        <MapContact title={station.name} address={extraAddress} phone={extraPhone} />
      ) : null}
      {facilities.length ? <Muted>편의시설 · {facilities.join(' · ')}</Muted> : null}
      <Muted>실제 운영 여부는 방문 전 주유소에 확인하세요.</Muted>
    </View>
  );
}

function SectionTitle({ text }: { text: string }) {
  return (
    <Text accessibilityRole="header" className="text-base font-pinvi-semibold text-ink">
      {text}
    </Text>
  );
}

export function RecommendedMenus({
  food,
  paired = false,
  embedded = false,
}: {
  food: RestAreaFood | null | undefined;
  paired?: boolean;
  embedded?: boolean;
}) {
  const names = getRecommendedMenuNames(food);
  const unmatched = getUnmatchedMenuNames(food);
  if (!food || (!names.length && !unmatched.length)) return null;

  return (
    <View testID="menu-recommendations" className="gap-2">
      {paired ? (
        <Text className="text-xs font-pinvi-regular text-muted">{food.rest_area_name}</Text>
      ) : null}
      {names.length > 0 ? (
        <View className="gap-1 rounded-pv-option bg-surface-soft px-4 py-3">
          <Text accessibilityRole="header" className="text-sm font-pinvi-semibold text-ink">
            AI 추천 메뉴
          </Text>
          <MenuRows names={names} numbered />
          {!embedded ? (
            <Text className="text-xs font-pinvi-regular text-muted">
              메뉴 정보 · {food.attribution}
            </Text>
          ) : null}
        </View>
      ) : null}
      {unmatched.length > 0 ? (
        <View className="gap-1 rounded-pv-option bg-warning-bg px-4 py-3">
          <Text
            accessibilityRole="header"
            className="text-sm font-pinvi-semibold text-warning-text"
          >
            AI 추천 · 공식 메뉴 미확인
          </Text>
          <MenuRows names={unmatched} />
          <Text className="text-xs font-pinvi-regular text-warning-text">
            판매 여부는 현장에서 확인해 주세요.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function MenuRows({ names, numbered = false }: { names: string[]; numbered?: boolean }) {
  return (
    <>
      {names.map((name, index) => (
        <View
          key={name}
          accessible
          accessibilityLabel={numbered ? `${index + 1}번 ${name}` : name}
          className="flex-row items-start gap-2"
        >
          {numbered ? (
            <Text className="min-w-4 text-sm font-pinvi-bold leading-6 text-pv-accent-text">
              {index + 1}.
            </Text>
          ) : (
            <Text className="text-sm font-pinvi-bold leading-6 text-warning-text">•</Text>
          )}
          <Text className="flex-1 text-sm font-pinvi-medium leading-6 text-body">{name}</Text>
        </View>
      ))}
    </>
  );
}

const tags = { best: '대표', premium: '프리미엄', recommended: '추천' };
function MenuList({
  items,
  mode,
}: {
  items: RestAreaMenuItem[];
  mode: 'all' | 'featured' | 'seasonal';
}) {
  const [expanded, setExpanded] = useState(false);
  const limit = mode === 'all' ? items.length : mode === 'featured' ? 6 : 4;
  const keyed = withOccurrenceKeys(items, (item) =>
    JSON.stringify([item.name, item.price, item.season]),
  );
  return (
    <View>
      {keyed.slice(0, expanded ? items.length : limit).map(({ item, key }) => {
        const season = item.season === 'summer' ? '여름' : item.season === 'winter' ? '겨울' : null;
        const badge = [
          ...(mode === 'seasonal' ? [] : item.tags.map((tag) => tags[tag])),
          mode === 'featured' ? null : season,
        ]
          .filter(Boolean)
          .join('·');
        return (
          <View
            key={key}
            className="flex-row items-baseline justify-between gap-2 border-b border-hairline py-1.5"
          >
            <Text className="min-w-0 flex-1 text-sm text-body">
              {item.name}
              {badge ? <Text className="text-xs text-muted"> {badge}</Text> : null}
            </Text>
            <Text className="text-sm font-pinvi-semibold tabular-nums text-ink">
              {item.price && item.price > 0 ? formatWon(item.price) : '가격 정보 없음'}
            </Text>
          </View>
        );
      })}
      {items.length > limit ? (
        <Disclosure
          open={expanded}
          toggle={() => setExpanded(!expanded)}
          label={expanded ? '접기' : items.length - limit + '개 더 보기'}
        />
      ) : null}
    </View>
  );
}
function priceRange(food: RestAreaFood) {
  const { price_min: min, price_max: max, price_median: median } = food;
  if (min == null || max == null) return '';
  const range = min === max ? formatWon(min) : min.toLocaleString('ko-KR') + '~' + formatWon(max);
  return '가격대 ' + range + (median == null ? '' : ' · 중앙 ' + formatWon(median)) + ' ';
}
function FoodSection({ food, paired }: { food: RestAreaFood; paired: boolean }) {
  const date = new Date(food.source_collected_at);
  const base = Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const full = !!food.menus?.length;
  return (
    <View className="gap-2">
      <View>
        <SectionTitle text={paired ? food.rest_area_name + ' 먹거리' : '먹거리'} />
        {paired ? (
          <Muted>
            이 주유소가 있는 휴게소
            {food.paired_distance_m != null ? ' · ' + Math.round(food.paired_distance_m) + 'm' : ''}
          </Muted>
        ) : null}
      </View>
      <RecommendedMenus food={food} embedded />
      {full ? (
        <MenuList items={food.menus!} mode="all" />
      ) : food.featured.length ? (
        <MenuList items={food.featured} mode="featured" />
      ) : null}
      <Text className="text-sm tabular-nums text-body">
        {priceRange(food)}
        <Text className="text-muted">(메뉴 {food.menu_count}개)</Text>
      </Text>
      {!full && food.seasonal.length ? (
        <View>
          <Muted>계절 메뉴</Muted>
          <MenuList items={food.seasonal} mode="seasonal" />
        </View>
      ) : null}
      <Text className="text-xs text-muted">
        출처: {food.attribution}
        {base ? ' · 기준일 ' + base : ''}
        {food.menu_updated_on ? ' · 메뉴 갱신 ' + food.menu_updated_on : ''}
      </Text>
    </View>
  );
}

function Disclosure({ open, toggle, label }: { open: boolean; toggle: () => void; label: string }) {
  const { ink } = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={toggle}
      className="min-h-12 flex-row items-center gap-1 active:opacity-60"
    >
      {open ? <ChevronDown size={18} color={ink} /> : <ChevronRight size={18} color={ink} />}
      <Text className="text-sm font-pinvi-semibold text-body">{label}</Text>
    </Pressable>
  );
}
function Source({
  rows,
  rest = false,
  base,
}: {
  rows: FuelPriceRow[];
  rest?: boolean;
  base?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const at = fuelDateTime(base);
  return (
    <View>
      <Disclosure label="데이터 출처" open={open} toggle={() => setOpen(!open)} />
      {open ? (
        <View className="gap-0.5 pb-1">
          <Muted>
            {rest
              ? '고속도로 휴게소 유가 정보 · 한국도로공사'
              : '전국 주유소·유가 정보 · 한국석유공사 오피넷'}
          </Muted>
          {at ? <Muted>기준정보 반영 {at}</Muted> : null}
          {rows.map((row, index) =>
            fuelDateTime(row.providerUpdatedAt) ? (
              <Muted key={row.key + index}>
                {row.label} 제공기관 공시 {fuelDateTime(row.providerUpdatedAt)}
              </Muted>
            ) : null,
          )}
        </View>
      ) : null}
    </View>
  );
}
function Prices({
  rows,
  grades,
  announceObserved = true,
}: {
  announceObserved?: boolean;
  rows: FuelPriceRow[];
  grades?: FuelProductGrade[];
}) {
  if (!rows.length) return <Muted>등록된 유효 유가가 없습니다.</Muted>;
  return (
    <View className="gap-pv-seam overflow-hidden rounded-pv-option">
      {rows.map((row) => {
        const grade = grades?.find((g) => g.product_code === row.key && g.price === row.price);
        const verdict = grade ? fuelGradeVerdict(grade.grade, grade.grade_label) : null;
        return (
          <View
            key={row.key}
            className="min-h-12 flex-row items-center justify-between gap-3 rounded-checkbox bg-surface-soft px-4 py-2"
            testID={'transport-fuel-price-' + row.key}
            accessible
            accessibilityLabel={[
              row.label,
              formatFuelPrice(row.price),
              row.old && '오래됨',
              verdict,
              grade?.station_count && grade.label
                ? grade.label + ' ' + grade.station_count + '곳 중'
                : null,
              grade?.grade && Number.isFinite(grade.average_price)
                ? fuelAverageDiffSpeech(grade.average_price, grade.difference)
                : null,
              announceObserved && fuelDateTime(row.observedAt),
            ]
              .filter(Boolean)
              .join(', ')}
          >
            <Text className="text-base text-ink">{row.label}</Text>
            <View className="min-w-0 flex-1 flex-row flex-wrap items-center justify-end gap-2">
              {row.old ? (
                <View className="rounded-full bg-warning-bg px-2 py-0.5">
                  <Text className="text-xs font-pinvi-semibold text-warning-text">오래됨</Text>
                </View>
              ) : null}
              <Text className="text-base font-pinvi-bold tabular-nums text-ink">
                {formatFuelPrice(row.price)}
              </Text>
              {verdict ? (
                <Text
                  className={
                    'rounded-full px-2 py-1 text-xs font-pinvi-semibold ' +
                    {
                      cheap: 'bg-success-bg text-success-text',
                      fair: 'bg-surface-strong text-ink',
                      pricey: 'bg-warning-bg text-warning-text',
                      expensive: 'bg-error-bg text-error-text',
                      none: 'bg-surface-soft text-muted',
                    }[fuelGradeTone(grade?.grade)]
                  }
                >
                  {verdict}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function emptyFuelText(item: RestAreaItem) {
  if (item.has_gas_station !== false) return '이 휴게소와 이어진 주유소 유가가 아직 없습니다.';
  return item.has_lpg_station
    ? '이 휴게소에는 휘발유·경유 주유소가 없고 LPG 충전소만 있습니다 — 가격은 아직 없습니다.'
    : '이 휴게소에는 주유소가 없습니다.';
}
function Amenities({ item }: { item: RestAreaItem }) {
  const details = [
    ['주유소', item.has_gas_station],
    ['LPG 충전', item.has_lpg_station],
    ['전기차 충전', item.has_ev_charger],
  ] as const;
  return (
    <View>
      {details.map(([label, value]) =>
        value != null ? (
          <View key={label} className="flex-row gap-2 py-0.5">
            <Text className="w-24 text-sm text-muted">{label}</Text>
            <Text className="min-w-0 flex-1 text-sm text-body">
              {typeof value === 'boolean' ? (value ? '있음' : '없음') : value}
            </Text>
          </View>
        ) : null,
      )}
    </View>
  );
}
function RestAreaPrices({
  item,
  nowMs,
  stale,
}: {
  item: RestAreaItem;
  nowMs: number;
  stale?: boolean;
}) {
  const stations = withOccurrenceKeys(item.fuel_prices ?? [], (s) =>
    JSON.stringify([s.service_area_name, s.direction]),
  );
  return (
    <View className="gap-2">
      {item.route_name?.trim() || item.direction ? (
        <View className="flex-row gap-2">
          <Text className="w-24 text-sm text-muted">노선</Text>
          <Text className="min-w-0 flex-1 text-sm font-pinvi-semibold text-ink">
            {[
              item.route_name?.trim(),
              item.direction
                ? item.route_name?.trim()
                  ? '(' + item.direction + ' 방향)'
                  : item.direction + ' 방향'
                : null,
            ]
              .filter(Boolean)
              .join(' ')}
          </Text>
        </View>
      ) : null}
      {!stations.length ? <Muted>{emptyFuelText(item)}</Muted> : null}
      {stations.map(({ item: station, key }, index) => {
        const observed = fuelDateTime(station.observed_at);
        return (
          <View key={key} className="gap-1.5" testID="rest-area-station">
            <SectionTitle text={restAreaFuelStationLabel(station, index)} />
            <FuelBrandLine brand={fuelBrand(null, station.oil_company)} />
            <Prices announceObserved={false} rows={restAreaFuelPriceRows(station, nowMs)} />
            {observed ? <Text className="text-xs text-muted">{observed} 기준</Text> : null}
          </View>
        );
      })}
      {stations.length && stale ? (
        <Text className="text-xs font-pinvi-semibold text-warning-text">
          유가 정보가 늦게 갱신되고 있습니다 — 실제 가격과 다를 수 있습니다.
        </Text>
      ) : null}
      {stations.length ? (
        <Source rows={stations.flatMap(({ item }) => restAreaFuelPriceRows(item, nowMs))} rest />
      ) : null}
      <Amenities item={item} />
    </View>
  );
}
export function FuelInfo({
  item,
  nowMs,
  stale,
}: {
  item: TransportItem;
  nowMs: number;
  stale?: boolean;
}) {
  if (item.layer === 'rest_area') return <RestAreaPrices item={item} nowMs={nowMs} stale={stale} />;
  if (item.layer !== 'fuel_station') return null;
  const rows = fuelStationPriceRows(item.prices ?? [], nowMs);
  const facilities = fuelStationFacilities(item);
  return (
    <View className="gap-2">
      <FuelBrandLine brand={fuelBrand(item.brand_code, item.brand_name)} />
      <Prices rows={rows} />
      {facilities.length ? <Muted>편의시설 · {facilities.join(' · ')}</Muted> : null}
      <Source rows={rows} base={item.source_last_seen_at} />
    </View>
  );
}
