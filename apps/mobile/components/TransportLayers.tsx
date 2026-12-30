import { LayoutGrid, Fuel, TriangleAlert, Plane, Hamburger } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { useMinuteNow } from '@pinvi/hooks';

import { fuelPinProps } from './mapPinLayout';
import { MapActions, MapContact } from './MapDetailSheet';
import { TransportCard } from './TransportCard';
import { MapChipIcon, MapChipButton, PlaceChips, type ExploreState } from './ExplorePlaces';
import { AirportInsights } from './TransportInsights';
import { ChipButton, ChipStrip } from './ChipStrip';
import { cameraBbox, clamp, type MapCamera } from '../lib/cameraBbox';
import { useEffect, useMemo, useState } from 'react';
import { View, Text, Linking, Pressable } from 'react-native';
import { Alert } from '../lib/alert';
import { useQuery } from '@tanstack/react-query';
import { transportApi } from '@pinvi/api-client';
import type { TransportItem, TransportLayer } from '@pinvi/schemas';
import {
  telHref,
  TRANSPORT_LAYER_META,
  paletteHex,
  parseTransportMarkerId,
  requestableTransportLayers,
  transportFreshnessAgeSeconds,
  transportFreshnessLabel,
  transportItemTitle,
  transportLayerLabel,
  transportMarkerId,
  type TransportLayerOutcome,
} from '@pinvi/domain';
import { apiClient } from '../lib/api';
import { FuelInfo, TransportMenus } from './RecommendedMenus';
import { Button, Body, Muted } from './ui';

import { MAP_SETTLE_MS } from './mapControl';

/** 클러스터링이 없는 네이티브 마커라 레이어당 상한을 낮게 둔다. */
const LIMIT = 100;

/** 지도 화면의 transport 레이어 상태(ADR-076). 기능이 꺼져 있으면 `visible=false`. */
export function useMobileTransport(camera: MapCamera | null) {
  const [enabled, setEnabled] = useState<ReadonlySet<TransportLayer>>(() => new Set());
  const [settled, setSettled] = useState<MapCamera | null>(camera);

  useEffect(() => {
    const id = setTimeout(() => setSettled(camera), MAP_SETTLE_MS);
    return () => clearTimeout(id);
  }, [camera]);

  const statusQuery = useQuery({
    queryKey: ['transport', 'status'],
    queryFn: () => transportApi(apiClient).status(),
    retry: false,
    staleTime: 5 * 60_000,
  });
  const visible = statusQuery.data?.enabled === true;

  const zoom = settled ? Math.round(clamp(settled.zoom, 5, 19)) : null;
  const layers = zoom == null ? [] : requestableTransportLayers(enabled, zoom);
  const bbox = settled ? cameraBbox(settled) : null;

  const markersQuery = useQuery({
    queryKey: ['transport', 'markers', bbox, zoom, layers.join(',')],
    queryFn: ({ signal }) =>
      transportApi(apiClient).markersInBounds(
        { bbox: bbox ?? '', zoom: zoom ?? 5, layers, limit: LIMIT },
        { signal },
      ),
    enabled: visible && bbox != null && zoom != null && layers.length > 0,
    retry: false,
    staleTime: 60_000,
  });

  const results: TransportLayerOutcome[] = useMemo(
    () =>
      layers.length === 0
        ? []
        : (markersQuery.data?.layers ?? []).filter((r) => enabled.has(r.layer)),
    [markersQuery.data, enabled, layers.length],
  );

  const items = useMemo(
    () => results.flatMap((r) => (r.status === 'ok' ? r.items : [])),
    [results],
  );

  const markers = useMemo(
    () =>
      items.flatMap((item) =>
        item.coord
          ? [
              {
                id: transportMarkerId(item.layer, item.feature_id),
                coordinate: [item.coord.lon, item.coord.lat] as [number, number],
                ...(item.layer === 'fuel_station'
                  ? fuelPinProps(item)
                  : { color: paletteHex(item.marker_color), ariaLabel: transportItemTitle(item) }),
              },
            ]
          : [],
      ),
    [items],
  );

  /** 마커 press id → 항목. transport 마커가 아니면(내 위치 등)·지금 결과에 없으면 null. */
  const itemForMarker = (id: string): TransportItem | null => {
    const parsed = parseTransportMarkerId(id);
    if (!parsed) return null;
    return items.find((i) => i.layer === parsed.layer && i.feature_id === parsed.featureId) ?? null;
  };

  const toggle = (layer: TransportLayer) => {
    setEnabled((prev) => {
      const next = new Set(prev);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
  };

  return {
    settled,
    bbox,
    visible,
    enabled,
    zoom,
    results,
    loadingMarkers: markersQuery.isFetching,
    receivedAt: markersQuery.dataUpdatedAt || null,
    markers,
    itemForMarker,
    toggle,
  };
}

export type MobileTransportState = ReturnType<typeof useMobileTransport>;

type LayerMeta = (typeof TRANSPORT_LAYER_META)[number];
type ChipState = Pick<MobileTransportState, 'visible' | 'enabled' | 'toggle' | 'results'> & {
  zoom?: number | null;
};
export function TransportChips({
  state,
  places,
  shelters,
  onReset,
  onMobilitySearch,
}: {
  onReset?: () => void;
  onMobilitySearch?: () => void;
  shelters?: import('../lib/mobility').Shelters;
  state: ChipState;
  places?: ExploreState;
}) {
  const { ink } = usePalette();
  if (!state.visible && !places) return null;
  // 장소 칩이 없는 화면에서는 켠 교통 레이어가 없는 것이 '전체'다.
  const all = places ? places.all : !shelters?.active && state.enabled.size === 0;
  return (
    <>
      <ChipStrip>
        <MapChipButton
          selected={all}
          onPress={() => {
            onReset?.();
            if (places?.all) {
              places.setSelected([]);
              return;
            }
            if (shelters?.active) shelters.toggle();
            places?.selectAll();
            state.enabled.forEach((layer) => state.toggle(layer));
          }}
        >
          <MapChipIcon>
            <LayoutGrid size={16} color={ink} />
          </MapChipIcon>
          <Text
            className={
              all
                ? 'text-sm font-pinvi-semibold text-pv-on-selected'
                : 'text-sm font-pinvi-semibold text-ink'
            }
          >
            전체
          </Text>
        </MapChipButton>
        {places ? <PlaceChips state={places} /> : null}
        {state.visible && shelters ? <ShelterChip shelters={shelters} places={places} /> : null}
        {state.visible && shelters && onMobilitySearch ? (
          <ChipButton
            accessibilityRole="button"
            className="min-h-[48px] justify-center rounded-full border border-hairline bg-canvas px-4"
            onPress={onMobilitySearch}
          >
            <Text className="text-sm text-body">주차·충전 검색</Text>
          </ChipButton>
        ) : null}
        {state.visible &&
          TRANSPORT_LAYER_META.map((meta) => (
            <TransportChip key={meta.layer} meta={meta} state={state} places={places} />
          ))}
      </ChipStrip>
      {places?.failed ? (
        <Button label="장소 다시 불러오기" onPress={() => void places.retry()} />
      ) : null}
    </>
  );
}

function subtitleOf(item: TransportItem): string | null {
  switch (item.layer) {
    case 'highway_incident':
      return [item.incident_type, item.process_status, item.route_name, item.point_name]
        .filter(Boolean)
        .join(' · ');
    case 'airport':
      return `${item.iata_code}${item.icao_code ? ` / ${item.icao_code}` : ''}`;
    default:
      return item.address.road ?? item.address.jibun ?? null;
  }
}

/** 마커를 누르면 하단에 뜨는 카드 — 현재가·신선도와 휴게소 추천 메뉴. 탐색 지도·여행 지도 공용. */
export function TransportItemCard({
  item,
  state,
  onClose,
}: {
  item: TransportItem;
  state: { results: readonly TransportLayerOutcome[]; receivedAt: number | null };
  onClose: () => void;
}) {
  const result = state.results.find((r) => r.layer === item.layer);
  const freshness = result?.freshness;
  // 카드를 연 시각 — react-query 캐시에서 꺼낸 결과도 받은 뒤 흐른 시간을 더해 센다.
  const [openedAt] = useState(() => Date.now());
  const subtitle = subtitleOf(item);
  return (
    <TransportCard
      fuel={item.layer === 'fuel_station'}
      title={transportItemTitle(item)}
      category={
        item.layer === 'rest_area'
          ? undefined
          : item.layer === 'airport'
            ? '공항'
            : transportLayerLabel(item.layer)
      }
      coord={item.layer === 'fuel_station' || item.layer === 'rest_area' ? null : item.coord}
      onClose={onClose}
    >
      <TransportDetails item={item} subtitle={subtitle} openedAt={openedAt} />
      {freshness && state.receivedAt ? (
        <Muted>
          {transportFreshnessLabel(
            transportFreshnessAgeSeconds(freshness, state.receivedAt, openedAt),
          )}
          {freshness.stale ? ' · 오래된 정보' : ''}
        </Muted>
      ) : null}
      {item.layer === 'rest_area' ? (
        <>
          <MapActions title={item.name} coord={item.coord} phone={item.phone} hideContact />
          <TransportMenus layer={item.layer} featureId={item.feature_id} />
        </>
      ) : null}
      {item.layer === 'fuel_station' ? (
        <StationContact address={subtitle} phone={item.phone} />
      ) : null}
    </TransportCard>
  );
}

function TransportDetails({
  item,
  subtitle,
  openedAt,
}: {
  item: TransportItem;
  subtitle: string | null;
  openedAt: number;
}) {
  return (
    <>
      {item.layer === 'rest_area' ? (
        <MapContact title={item.name} address={subtitle} phone={item.phone} />
      ) : null}
      {item.layer !== 'rest_area' &&
      item.layer !== 'fuel_station' &&
      subtitle &&
      subtitle !== transportItemTitle(item) ? (
        <View className="flex-row items-center gap-3 rounded-pv-option bg-surface-soft p-4">
          {item.layer === 'highway_incident' ? <IncidentIcon /> : null}
          <View className="flex-1">
            <Body>{subtitle}</Body>
          </View>
        </View>
      ) : null}
      {item.layer === 'airport' ? <AirportInsights iata={item.iata_code} /> : null}
      {item.layer === 'fuel_station' ? (
        <TransportMenus
          key={item.feature_id}
          layer={item.layer}
          featureId={item.feature_id}
          marker={item}
          actions={<MapActions fuel title={item.name} coord={item.coord} address={subtitle} />}
        />
      ) : (
        <FuelInfo item={item} nowMs={openedAt} />
      )}
    </>
  );
}

function IncidentIcon() {
  const { ink } = usePalette();
  return <TriangleAlert size={24} color={ink} />;
}

function TransportChip({
  meta,
  state,
  places,
}: {
  meta: LayerMeta;
  state: ChipState;
  places: ExploreState | undefined;
}) {
  const Icon = {
    fuel_station: Fuel,
    highway_incident: TriangleAlert,
    airport: Plane,
    rest_area: Hamburger,
  }[meta.layer];
  const on = state.enabled.has(meta.layer);
  const result = state.results.find((r) => r.layer === meta.layer);
  const hint =
    on && state.zoom != null && state.zoom < meta.minZoom
      ? ' · 확대'
      : on && result && result.status !== 'ok'
        ? ' · 불가'
        : '';
  return (
    <MapChipButton
      selected={on}
      onPress={() => {
        if (places?.all) places.setSelected([]);
        state.toggle(meta.layer);
      }}
    >
      <MapChipIcon>
        <Icon size={16} color={paletteHex(meta.layer === 'fuel_station' ? 'P-02' : 'P-14')} />
      </MapChipIcon>
      <Text className={`text-sm font-pinvi-semibold ${on ? 'text-pv-on-selected' : 'text-ink'}`}>
        {meta.label}
        {hint}
      </Text>
    </MapChipButton>
  );
}

function ShelterChip({
  shelters,
  places,
}: {
  shelters: import('../lib/mobility').Shelters;
  places: ExploreState | undefined;
}) {
  return (
    <ChipButton
      accessibilityRole="button"
      aria-selected={shelters.active}
      onPress={() => {
        places?.setSelected([]);
        shelters.toggle();
      }}
      className={`min-h-[48px] justify-center rounded-full border px-4 ${shelters.active ? 'border-pv-selected bg-pv-selected' : 'border-hairline bg-canvas'}`}
    >
      <Text className={shelters.active ? 'text-sm text-pv-on-selected' : 'text-sm text-body'}>
        졸음쉼터
      </Text>
    </ChipButton>
  );
}

export function FuelFreshness({ state }: { state: MobileTransportState }) {
  const now = useMinuteNow();

  const result = state.results.find((r) => r.layer === 'fuel_station' && r.status === 'ok');
  if (!result?.freshness || !state.receivedAt || !now) return null;
  const age = transportFreshnessAgeSeconds(result.freshness, state.receivedAt, now);
  return (
    <Text
      pointerEvents="none"
      style={{
        alignSelf: 'flex-start',
        fontSize: 13,
        fontWeight: '600',
        marginLeft: 8,
        color: '#18181b',
        textShadowColor: 'white',
        textShadowRadius: 3,
        textShadowOffset: { width: 0, height: 0 },
      }}
    >
      {transportFreshnessLabel(age)}
      {result.freshness.stale ? ' · 오래된 정보' : ''}
    </Text>
  );
}

function StationContact({ address, phone }: { address: string | null; phone?: string | null }) {
  const href = phone ? telHref(phone) : null;
  if (!address && !href) return null;
  return (
    <>
      <Text accessibilityRole="header" className="text-base font-pinvi-semibold text-ink">
        주소와 전화
      </Text>
      {address ? <Body>{address}</Body> : null}
      {href ? (
        <Pressable
          accessibilityRole="link"
          onPress={() =>
            void Linking.openURL(href).catch(() => Alert.alert('전화 앱을 열 수 없습니다.'))
          }
          className="min-h-[48px] justify-center"
        >
          <Text className="text-body underline">{phone}</Text>
        </Pressable>
      ) : null}
    </>
  );
}
