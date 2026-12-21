import { ChipButton } from './ChipStrip';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { featureApi } from '@pinvi/api-client';
import { buildMapLinks, paletteHex } from '@pinvi/domain';
import type { FeatureSummary } from '@pinvi/schemas';
import { apiClient } from '../lib/api';
import { MAP_APP_NAME } from '../lib/mapApps';
import { useFeatureSourceInfo } from '../lib/featureIntroduction';
import { Body, Button, Card, Muted, Subheading } from './ui';
import { Forecast, MapLinkButton } from './PlaceExtras';
import { PlaceTransport } from './TransportInsights';

import { VisitGuide } from './VisitGuide';
import { SourceIntroduction } from './SourceIntroduction';
import { WikipediaIntroduction } from './WikipediaIntroduction';
import { WeatherBadge } from './PoiWeatherBadge';
import type { PlatformMarkerItem } from './VWorldMap.types';

const chips = [
  { label: '장소', kind: 'place' },
  { label: '관광지', codes: ['01000000'] },
  { label: '음식점', codes: ['02010000'] },
  { label: '카페', codes: ['02020000'] },
  { label: '숙박', codes: ['03000000'] },
  { label: '역', codes: ['06030300', '06030200'] },
  { label: '공항', codes: ['06050000'] },
  { label: '휴게소', codes: ['06040100'] },
  { label: '축제·행사', kind: 'event' },
  { label: '공지', kind: 'notice' },
] as const;

export function useExplorePlaces(
  bbox: string | null,
  zoom: number | null,
  hideUnfiltered: boolean,
) {
  const [featureId, setFeatureId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const selectedSet = new Set(selected);
  const active = chips.filter((c) => selectedSet.has(c.label));
  const kinds = active.flatMap((c) => ('kind' in c ? [c.kind] : []));
  const includesPlaces = kinds.includes('place');
  const categoryGroups = active.flatMap((c) =>
    'codes' in c && !includesPlaces ? [...c.codes] : [],
  );
  const show = !hideUnfiltered || active.length > 0;
  const query = useQuery({
    queryKey: ['features', 'bounds', bbox, zoom, kinds, categoryGroups],
    queryFn: ({ signal }) =>
      featureApi(apiClient).inBounds(
        { bbox: bbox!, zoom: zoom!, kinds, categoryGroups, limit: 100 },
        { signal },
      ),
    enabled: show && !!bbox && zoom != null,
    staleTime: 60000,
    retry: false,
  });
  const items = show ? (query.data?.items ?? []) : [];
  const clusters = show ? (query.data?.clusters ?? []) : [];
  const markers: PlatformMarkerItem[] = [];
  for (const item of items) {
    if (item.coord)
      markers.push({
        id: 'feature:' + item.feature_id,
        coordinate: [item.coord.lon, item.coord.lat],
        color: paletteHex(item.marker_color),
        icon: item.marker_icon,
        label: item.name,
        ariaLabel: item.name,
      });
  }
  for (const cluster of clusters) {
    const label = cluster.feature_count + '곳';
    markers.push({
      id: 'cluster:' + cluster.cluster_key,
      coordinate: [cluster.coord.lon, cluster.coord.lat],
      color: paletteHex('P-08'),
      label,
      ariaLabel: label + ' 확대',
    });
  }
  return {
    feature: items.find((item) => item.feature_id === featureId),
    closeFeature: () => setFeatureId(null),
    press: (id: string, map: import('./VWorldMap.types').VWorldMapHandle | null) => {
      setFeatureId(id.startsWith('feature:') ? id.slice(8) : null);
      const cluster = clusters.find((c) => 'cluster:' + c.cluster_key === id);
      if (cluster)
        map?.flyTo({
          center: [cluster.coord.lon, cluster.coord.lat],
          zoom: Math.min(19, (zoom ?? 5) + 2),
        });
    },
    markers,
    items,
    clusters,
    selected,
    selectedSet,
    setSelected,
    includesPlaces,
    failed: show && query.isError,
    retry: query.refetch,
  };
}
export type ExploreState = ReturnType<typeof useExplorePlaces>;
export function PlaceChips({ state }: { state: ExploreState }) {
  return (
    <>
      {chips.map((c) => {
        const on = state.selectedSet.has(c.label);
        const disabled = state.includesPlaces && 'codes' in c;
        return (
          <ChipButton
            key={c.label}
            accessibilityRole="button"
            aria-selected={on}
            disabled={disabled}
            onPress={() =>
              state.setSelected((prev) =>
                on ? prev.filter((x) => x !== c.label) : [...prev, c.label],
              )
            }
            className={`min-h-11 justify-center rounded-full border px-4 ${disabled ? 'opacity-60' : ''} ${on ? 'border-primary bg-primary' : 'border-hairline bg-canvas'}`}
          >
            <Text className={on ? 'text-sm text-white' : 'text-sm text-body'}>{c.label}</Text>
          </ChipButton>
        );
      })}
    </>
  );
}

export function ExploreCard({ item, onClose }: { item: FeatureSummary; onClose: () => void }) {
  const info = useFeatureSourceInfo(item.feature_id);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const weather = useQuery({
    queryKey: ['feature', 'weather', item.feature_id, item.coord],
    queryFn: ({ signal }) =>
      featureApi(apiClient).weather(item.feature_id, { coord: item.coord }, { signal }),
    enabled: item.kind === 'place' && !!item.coord,
    staleTime: 300000,
    retry: false,
  });
  return (
    <Card className="shrink gap-2">
      <View className="flex-row items-center gap-2">
        <Subheading className="flex-1">{item.name}</Subheading>
        <Button label="닫기" variant="secondary" onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={{ gap: 10 }}>
        {!info.place?.facility_type && item.category_label ? (
          <Muted>{item.category_label}</Muted>
        ) : null}
        {info.address && info.address !== item.name ? <Body>{info.address}</Body> : null}
        {item.coord ? (
          <View className="flex-row gap-2">
            {buildMapLinks({ name: item.name, ...item.coord }, { appName: MAP_APP_NAME }).map(
              (link) => (
                <MapLinkButton key={link.provider} link={link} />
              ),
            )}
          </View>
        ) : null}
        <PlaceTransport info={info} name={item.name} />
        {info.hours ? <Body>{info.hours.headline}</Body> : null}
        {info.introduction ? (
          <SourceIntroduction
            introduction={info.introduction}
            failedImageUrls={failed}
            onImageError={(url) => setFailed((prev) => new Set(prev).add(url))}
          />
        ) : null}
        {info.wikipedia ? <WikipediaIntroduction wikipedia={info.wikipedia} /> : null}
        {info.visitGuide ? <VisitGuide guide={info.visitGuide} /> : null}
        {weather.data ? (
          <>
            <WeatherBadge card={weather.data} />
            <Forecast card={weather.data} />
          </>
        ) : null}
      </ScrollView>
    </Card>
  );
}

export function ExploreSelection({ places }: { places: ExploreState }) {
  return places.feature ? (
    <ExploreCard
      key={places.feature.feature_id}
      item={places.feature}
      onClose={places.closeFeature}
    />
  ) : null;
}
