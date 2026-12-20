import { MobilitySearch } from './MobilitySearch';
import { PlaceChips, type ExploreState } from './ExplorePlaces';
import { AirportInsights } from './TransportInsights';
import { MAP_APP_NAME, openMapLink } from '../lib/mapApps';
import { ChipButton, ChipStrip } from './ChipStrip';
import { cameraBbox, clamp, type MapCamera } from '../lib/cameraBbox';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { transportApi } from '@pinvi/api-client';
import type { TransportItem, TransportLayer, TransportLayerResult } from '@pinvi/schemas';
import {
  buildMapLinks,
  TRANSPORT_LAYER_META,
  paletteHex,
  parseTransportMarkerId,
  requestableTransportLayers,
  transportFreshnessAgeSeconds,
  transportFreshnessLabel,
  transportItemTitle,
  transportLayerLabel,
  transportMarkerId,
} from '@pinvi/domain';
import { apiClient } from '../lib/api';
import { FuelInfo, TransportMenus } from './RecommendedMenus';
import { Button, Body, Card, Muted, Subheading } from './ui';

const DEBOUNCE_MS = 400;
/** 클러스터링이 없는 네이티브 마커라 레이어당 상한을 낮게 둔다. */
const LIMIT = 100;

/** 지도 화면의 transport 레이어 상태(ADR-076). 기능이 꺼져 있으면 `visible=false`. */
export function useMobileTransport(camera: MapCamera | null) {
  const [enabled, setEnabled] = useState<ReadonlySet<TransportLayer>>(() => new Set());
  const [settled, setSettled] = useState<MapCamera | null>(camera);

  useEffect(() => {
    const id = setTimeout(() => setSettled(camera), DEBOUNCE_MS);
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

  const results: TransportLayerResult[] = useMemo(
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
                color: paletteHex(item.marker_color),
                ariaLabel: transportItemTitle(item),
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
    bbox,
    visible,
    enabled,
    zoom,
    results,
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
}: {
  shelters?: import('../lib/mobility').Shelters;
  state: ChipState;
  places?: ExploreState;
}) {
  if (!state.visible && !places) return null;
  const all = !shelters?.active && state.enabled.size === 0 && !places?.selected.length;
  return (
    <>
      <ChipStrip>
        <ChipButton
          accessibilityRole="button"
          aria-selected={all}
          onPress={() => {
            if (shelters?.active) shelters.toggle();
            places?.setSelected([]);
            state.enabled.forEach((layer) => state.toggle(layer));
          }}
          className={`min-h-11 justify-center rounded-full border px-4 ${all ? 'border-primary bg-primary' : 'border-hairline bg-canvas'}`}
        >
          <Text className={all ? 'text-sm text-white' : 'text-sm text-body'}>전체</Text>
        </ChipButton>
        {places ? <PlaceChips state={places} /> : null}
        {state.visible && shelters ? <ShelterChip shelters={shelters} places={places} /> : null}
        {state.visible && shelters ? <MobilitySearch /> : null}
        {state.visible &&
          TRANSPORT_LAYER_META.map((meta) => (
            <TransportChip key={meta.layer} meta={meta} state={state} />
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
  state: { results: readonly TransportLayerResult[]; receivedAt: number | null };
  onClose: () => void;
}) {
  const result = state.results.find((r) => r.layer === item.layer);
  const freshness = result?.freshness;
  // 카드를 연 시각 — react-query 캐시에서 꺼낸 결과도 받은 뒤 흐른 시간을 더해 센다.
  const [openedAt] = useState(() => Date.now());
  const subtitle = subtitleOf(item);
  return (
    <Card className="shrink gap-1">
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Subheading>{transportItemTitle(item)}</Subheading>
          <Muted>{item.layer === 'airport' ? '공항' : transportLayerLabel(item.layer)}</Muted>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          className="min-h-11 justify-center px-2"
        >
          <Text className="text-sm text-muted">닫기</Text>
        </Pressable>
      </View>
      {/* 여행 지도는 화면의 절반만 차지한다. 제목과 닫기는 고정하고 긴 내용만 스크롤한다. */}
      <ScrollView contentContainerStyle={{ gap: 4 }}>
        {subtitle && subtitle !== transportItemTitle(item) ? <Body>{subtitle}</Body> : null}
        {item.layer === 'airport' ? <AirportInsights iata={item.iata_code} /> : null}
        <FuelInfo item={item} nowMs={openedAt} />
        {freshness && state.receivedAt ? (
          <Muted>
            {transportFreshnessLabel(
              transportFreshnessAgeSeconds(freshness, state.receivedAt, openedAt),
            )}
            {freshness.stale ? ' · 오래된 정보' : ''}
          </Muted>
        ) : null}
        {item.layer === 'fuel_station' || item.layer === 'rest_area' ? (
          <TransportMenus layer={item.layer} featureId={item.feature_id} />
        ) : null}
        {item.coord ? (
          <View className="flex-row flex-wrap gap-2">
            {buildMapLinks(
              { name: transportItemTitle(item), ...item.coord },
              { appName: MAP_APP_NAME },
            ).map((link) => (
              <Pressable
                key={link.provider}
                accessibilityRole="link"
                className="min-h-11 justify-center px-2"
                onPress={() => void openMapLink(link)}
              >
                <Text className="text-sm text-primary">{link.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Card>
  );
}

function TransportChip({ meta, state }: { meta: LayerMeta; state: ChipState }) {
  const on = state.enabled.has(meta.layer);
  const result = state.results.find((r) => r.layer === meta.layer);
  const hint =
    on && state.zoom != null && state.zoom < meta.minZoom
      ? ' · 확대'
      : on && result && result.status !== 'ok'
        ? ' · 불가'
        : '';
  return (
    <ChipButton
      accessibilityRole="button"
      aria-selected={on}
      onPress={() => state.toggle(meta.layer)}
      className={`min-h-11 justify-center rounded-full border px-4 ${on ? 'border-primary bg-primary' : 'border-hairline bg-canvas'}`}
    >
      <Text className={`text-sm font-medium ${on ? 'text-white' : 'text-body'}`}>
        {meta.label}
        {hint}
      </Text>
    </ChipButton>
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
      className={`min-h-11 justify-center rounded-full border px-4 ${shelters.active ? 'border-primary bg-primary' : 'border-hairline bg-canvas'}`}
    >
      <Text className={shelters.active ? 'text-sm text-white' : 'text-sm text-body'}>졸음쉼터</Text>
    </ChipButton>
  );
}
