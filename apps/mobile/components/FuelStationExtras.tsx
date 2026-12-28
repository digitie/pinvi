import { useEffect, useState } from 'react';
import { Alert, Image, Linking, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { transportApi } from '@pinvi/api-client';
import {
  fuelDateTime,
  FUEL_PRODUCT_CODE_BY_KEY,
  fuelProductLabel,
  formatFuelPrice,
  isFuelPriceSold,
  withOccurrenceKeys,
  type FuelBrand,
} from '@pinvi/domain';
import type { FuelStationItem, FuelStationPriceDistributionResponse } from '@pinvi/schemas';
import { apiClient } from '../lib/api';
import { usePalette } from '../lib/theme';
import { Glyph } from './Glyph';
import { Button, Muted } from './ui';

function useWebOrigin() {
  const [origin, setOrigin] = useState('');
  useEffect(() => {
    let active = true;
    void import('../lib/accountWeb')
      .then(({ accountWebOrigin }) => {
        if (active) setOrigin(accountWebOrigin());
      })
      .catch(() => {
        /* The pump glyph works offline. */
      });
    return () => {
      active = false;
    };
  }, []);
  return origin;
}

export function FuelBrandLine({ brand }: { brand: FuelBrand | null }) {
  const palette = usePalette();
  const origin = useWebOrigin();
  const [failed, setFailed] = useState('');
  if (!brand) return null;
  const uri = origin && brand.logo ? origin + '/fuel-brands/' + brand.logo : '';
  return (
    <View className="flex-row items-center gap-2">
      <View className="w-10 items-center">
        {uri && failed !== uri ? (
          <Image
            accessible={false}
            source={{ uri }}
            style={{ width: 40, height: 24 }}
            resizeMode="contain"
            onError={() => setFailed(uri)}
          />
        ) : (
          <Glyph name="Fuel" size={18} color={palette.ink} strokeWidth={1.8} />
        )}
      </View>
      <Text className="flex-1 text-sm font-pinvi-semibold text-ink">{brand.name}</Text>
    </View>
  );
}

export function FuelStationLink({
  item,
  data,
}: {
  item: FuelStationItem;
  data: FuelStationPriceDistributionResponse;
}) {
  const origin = useWebOrigin();
  const key = data.public_station_key;
  const product = data.distribution.product_code;
  if (
    !origin.startsWith('https://pinvi.') ||
    !item.coord ||
    !key ||
    !/^([1-9]\d*)$/.test(key) ||
    !Number.isSafeInteger(Number(key)) ||
    data.station_id !== item.natural_key?.trim() ||
    !['B027', 'D047', 'B034', 'K015'].includes(product)
  )
    return null;
  const query = new URLSearchParams({
    latitude: String(item.coord.lat),
    longitude: String(item.coord.lon),
    product,
    station: key,
  });
  const url = origin.replace('https://pinvi.', 'https://fuel.') + '/?' + query.toString();
  return (
    <Button
      variant="secondary"
      label="Fuel에서 열기"
      onPress={() => void Linking.openURL(url).catch(() => Alert.alert('Fuel을 열 수 없습니다.'))}
    />
  );
}

export function LegacyFuelHistory({ featureId }: { featureId: string }) {
  const [open, setOpen] = useState(false);
  const history = useQuery({
    queryKey: ['transport', 'fuel-history', featureId, 30],
    queryFn: ({ signal }) =>
      transportApi(apiClient).fuelPriceHistory(featureId, { days: 30 }, { signal }),
    enabled: open,
    retry: false,
    staleTime: 60000,
  });
  const data = history.data;
  const sold =
    data?.items.filter((point): point is typeof point & { price: number } =>
      isFuelPriceSold(point.price),
    ) ?? [];
  const groups = new Map<string, typeof sold>();
  for (const point of sold.sort((a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at))) {
    const group = groups.get(point.product_key) ?? [];
    if (group.length < 7) group.push(point);
    groups.set(point.product_key, group);
  }
  const products = [...groups].sort(([a], [b]) =>
    (FUEL_PRODUCT_CODE_BY_KEY[a] ?? a).localeCompare(FUEL_PRODUCT_CODE_BY_KEY[b] ?? b),
  );
  return (
    <>
      <Button
        variant="secondary"
        label={open ? '가격 추이 접기' : '가격 추이 보기'}
        onPress={() => setOpen(!open)}
      />
      {open &&
        (history.isPending ? (
          <Muted>가격 추이 불러오는 중…</Muted>
        ) : history.isError ? (
          <Button variant="secondary" label="다시 시도" onPress={() => void history.refetch()} />
        ) : data?.status !== 'available' || data.feature_id !== featureId ? (
          <Muted>가격 추이는 아직 제공되지 않습니다.</Muted>
        ) : !sold.length ? (
          <Muted>최근 30일 동안 표시할 판매 가격이 없습니다.</Muted>
        ) : (
          <>
            {products.map(([product, points]) => (
              <View key={product}>
                <Text className="font-pinvi-semibold text-ink">
                  {fuelProductLabel(product, points[0]?.product_name)}
                </Text>
                {withOccurrenceKeys(points, (p) => p.product_key + p.observed_at).map(
                  ({ item, key }) => (
                    <View
                      key={key}
                      className="flex-row flex-wrap justify-between gap-1 border-b border-hairline py-2"
                    >
                      <Text className="text-body">{fuelDateTime(item.observed_at)}</Text>
                      <Text className="font-pinvi-semibold tabular-nums text-ink">
                        {formatFuelPrice(item.price)}
                      </Text>
                    </View>
                  ),
                )}
              </View>
            ))}
            {data.truncated && <Muted>최근 기록만 보입니다.</Muted>}
          </>
        ))}
    </>
  );
}
