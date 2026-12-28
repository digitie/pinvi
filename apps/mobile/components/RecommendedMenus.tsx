import { FuelInsights } from './FuelInsights';
import {
  formatFuelPrice,
  fuelBrand,
  fuelStationFacilities,
  fuelStationPriceRows,
  restAreaFuelPriceRows,
  type FuelPriceRow,
} from '@pinvi/domain';
import type { TransportItem } from '@pinvi/schemas';
import { Body, Muted } from './ui';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { transportApi } from '@pinvi/api-client';
import { getRecommendedMenuNames, getUnmatchedMenuNames, type RestAreaFood } from '@pinvi/schemas';
import { apiClient } from '../lib/api';

/** 선택한 장소와 마커가 같은 교통 상태 ID를 가리키면 상세 캐시도 공유한다. */
export function TransportMenus({
  showFuel = false,
  layer,
  featureId,
}: {
  showFuel?: boolean;
  layer: 'rest_area' | 'fuel_station';
  featureId: string;
}) {
  const [now] = useState(() => Date.now());
  const { data } = useQuery({
    queryKey: ['transport', 'detail', layer, featureId],
    queryFn: ({ signal }) => transportApi(apiClient).detail(layer, featureId, { signal }),
    staleTime: 60_000,
    retry: false,
  });
  if (data?.item.layer !== layer || data.item.feature_id !== featureId) return null;
  const station =
    data.item.layer === 'fuel_station' && data.fuel_insights_available ? data.item : null;
  const stationId = station?.natural_key?.trim();
  return (
    <>
      {showFuel ? <FuelInfo item={data.item} nowMs={now} /> : null}
      {station && stationId ? (
        <FuelInsights
          key={stationId}
          stationId={stationId}
          products={fuelStationPriceRows(station.prices, now).map((row) => row.key)}
        />
      ) : null}
      <RecommendedMenus food={data.food} paired={layer === 'fuel_station'} />
    </>
  );
}

export function RecommendedMenus({
  food,
  paired = false,
}: {
  food: RestAreaFood | null | undefined;
  paired?: boolean;
}) {
  const names = getRecommendedMenuNames(food);
  const unmatched = getUnmatchedMenuNames(food);
  if (!food || (!names.length && !unmatched.length)) return null;

  return (
    <View className="mt-2 gap-2">
      {paired ? (
        <Text className="text-xs font-pinvi-regular text-muted">{food.rest_area_name}</Text>
      ) : null}
      {names.length > 0 ? (
        <View className="gap-1 rounded-sm bg-surface-soft px-3 py-2.5">
          <Text accessibilityRole="header" className="text-sm font-pinvi-semibold text-ink">
            AI 추천 메뉴
          </Text>
          <MenuRows names={names} numbered />
          <Text className="text-xs font-pinvi-regular text-muted">
            메뉴 정보 · {food.attribution}
          </Text>
        </View>
      ) : null}
      {unmatched.length > 0 ? (
        <View className="gap-1 rounded-sm bg-warning-bg px-3 py-2.5">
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
            <Text className="min-w-4 text-sm font-pinvi-bold leading-6 text-cta-hover">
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
function fuelInfoOf(
  item: TransportItem,
  nowMs: number,
): { brand: string | null; rows: FuelPriceRow[]; facilities: string[] } {
  if (item.layer === 'fuel_station') {
    return {
      brand: fuelBrand(item.brand_code, item.brand_name)?.name ?? null,
      rows: fuelStationPriceRows(item.prices ?? [], nowMs),
      facilities: fuelStationFacilities(item),
    };
  }
  // 휴게소 레이어는 지도에서 빠져(#749) 닿지 않는다. fuel_prices가 목록이 되어(Map ADR-136) 컴파일만 맞춘다.
  const restAreaStation = item.layer === 'rest_area' ? item.fuel_prices?.[0] : undefined;
  if (restAreaStation) {
    return {
      brand: fuelBrand(null, restAreaStation.oil_company)?.name ?? null,
      rows: restAreaFuelPriceRows(restAreaStation, nowMs),
      facilities: [],
    };
  }
  return { brand: null, rows: [], facilities: [] };
}

export function FuelInfo({ item, nowMs }: { item: TransportItem; nowMs: number }) {
  const fuel = fuelInfoOf(item, nowMs);
  return (
    <>
      {/* 굵기는 weight가 아니라 정적 글꼴 family로(Body의 font-pinvi-regular 위에 weight만 얹으면 기기에서 굵지 않다). */}
      {fuel.brand ? (
        <Text className="text-sm font-pinvi-semibold text-ink">{fuel.brand}</Text>
      ) : null}
      {fuel.rows.map((row) => (
        <View
          key={row.key}
          className="flex-row items-center justify-between gap-2 border-b border-hairline py-1"
          testID={`transport-fuel-price-${row.key}`}
          accessible
          accessibilityLabel={`${row.label} ${formatFuelPrice(row.price)}${row.old ? ', 오래됨' : ''}`}
        >
          <Body>{row.label}</Body>
          <View className="flex-row items-center gap-2">
            {row.old ? (
              // iOS Text는 배경을 둥글게 자르지 않는다 — View가 모양을 갖는다.
              <View className="overflow-hidden rounded-full bg-warning-bg px-2 py-0.5">
                <Text className="text-xs font-pinvi-semibold text-warning-text">오래됨</Text>
              </View>
            ) : null}
            <Text className="text-sm font-pinvi-bold text-ink">{formatFuelPrice(row.price)}</Text>
          </View>
        </View>
      ))}
      {item.layer === 'fuel_station' && fuel.rows.length === 0 ? (
        <Muted>등록된 유효 유가가 없습니다.</Muted>
      ) : null}
      {fuel.facilities.length > 0 ? <Muted>편의시설 · {fuel.facilities.join(' · ')}</Muted> : null}
    </>
  );
}
