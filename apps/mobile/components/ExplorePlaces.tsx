import { ChipButton } from './ChipStrip';
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { featureApi } from '@pinvi/api-client';
import {
  buildMapLinks,
  EXPLORE_CATEGORIES,
  INDIVIDUAL_MARKER_ZOOM,
  exploreCategoryCodes,
  paletteHex,
} from '@pinvi/domain';
import type { FeatureSummary } from '@pinvi/schemas';
import { cameraBbox, clamp, type MapCamera } from '../lib/cameraBbox';
import { apiClient } from '../lib/api';
import { MAP_APP_NAME } from '../lib/mapApps';
import { useFeatureSourceInfo } from '../lib/featureIntroduction';
import { Body, Button, Card, Muted, Subheading } from './ui';
import { Forecast, MapLinkButton } from './PlaceExtras';
import { PlaceTransport } from './TransportInsights';

import { VisitGuides } from './VisitGuide';
import { SourceIntroduction } from './SourceIntroduction';
import { WikipediaIntroduction } from './WikipediaIntroduction';
import { WeatherBadge } from './PoiWeatherBadge';
import type { PlatformMarkerItem, VWorldMapHandle } from './VWorldMap.types';

// 이동이 취소되어 카메라 이벤트가 오지 않아도 다음 확대와 조회를 허용한다.
const CAMERA_TIMEOUT_MS = 1500;

type ExploreOptions = {
  mapRef: RefObject<VWorldMapHandle | null>;
  initialZoom: number;
  current: MapCamera | null;
  settled: MapCamera | null;
  startWithAll: boolean;
};

const chips = [
  { label: '장소', kind: 'place' },
  ...EXPLORE_CATEGORIES,
  { label: '축제·행사', kind: 'event' },
  { label: '공지', kind: 'notice' },
] as const;

function useExploreCamera({ mapRef, initialZoom, current, settled }: ExploreOptions) {
  // 카메라 명령부터 첫 이동 알림까지도 이전 범위를 쓰지 않는다. 첫 알림 전의 카메라는 null일 수 있다.
  const zoomFrom = useRef<MapCamera | null | undefined>(undefined);
  const [zooming, setZooming] = useState(false);
  function beginZoom() {
    if (zoomFrom.current !== undefined) return false;
    zoomFrom.current = current;
    setZooming(true);
    return true;
  }
  useEffect(() => {
    if (!zooming) return;
    const finish = () => {
      zoomFrom.current = undefined;
      setZooming(false);
    };
    // 목표에 못 미쳐도 사용자가 멈춘 시점에서 다시 조회한다.
    if (current === settled && current !== zoomFrom.current) {
      finish();
      return;
    }
    const timer = setTimeout(finish, CAMERA_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [current, settled, zooming]);

  const viewport = !zooming && current === settled ? settled : null;
  const bbox = viewport ? cameraBbox(viewport) : null;
  const zoom = viewport ? Math.round(clamp(viewport.zoom, 5, 19)) : null;
  const liveZoom = current?.zoom ?? initialZoom;
  function zoomForCategory() {
    const map = mapRef.current;
    if (map && liveZoom < INDIVIDUAL_MARKER_ZOOM && beginZoom()) map.zoomTo(INDIVIDUAL_MARKER_ZOOM);
  }
  function zoomToCluster(center: [number, number]) {
    const map = mapRef.current;
    if (map && beginZoom()) map.flyTo({ center, zoom: Math.max(INDIVIDUAL_MARKER_ZOOM, liveZoom) });
  }
  return { bbox, zoom, zoomForCategory, zoomToCluster };
}

/** `startWithAll`이 거짓이면 아무것도 고르지 않은 상태로 시작한다 — 고른 칩이 없으면 장소를 조회하지 않는다. */
export function useExplorePlaces(options: ExploreOptions) {
  const { bbox, zoom, zoomForCategory, zoomToCluster } = useExploreCamera(options);
  const [featureId, setFeatureId] = useState<string | null>(null);
  const [all, setAll] = useState(options.startWithAll);
  const [selected, setLabels] = useState<string[]>([]);
  const setSelected: typeof setLabels = (next) => {
    setAll(false);
    setLabels(next);
  };
  const selectAll = () => {
    setAll(true);
    setLabels([]);
  };
  const selectedSet = new Set(selected);
  const active = chips.filter((c) => selectedSet.has(c.label));
  const kinds = active.flatMap((c) => ('kind' in c ? [c.kind] : []));
  const includesPlaces = kinds.includes('place');
  const categoryGroups = exploreCategoryCodes(includesPlaces, ({ label }) =>
    selectedSet.has(label),
  );
  const show = !!bbox && zoom != null && (all || active.length > 0);
  const query = useQuery({
    queryKey: ['features', 'bounds', bbox, zoom, kinds, categoryGroups],
    queryFn: ({ signal }) =>
      featureApi(apiClient).inBounds(
        { bbox: bbox!, zoom: zoom!, kinds, categoryGroups, limit: 100 },
        { signal },
      ),
    enabled: show,
    staleTime: 60000,
    retry: false,
  });
  const items = show ? (query.data?.items ?? []) : [];
  const clusters = show ? (query.data?.clusters ?? []) : [];
  // 네이티브에서 늦게 전달한 탭은 마커가 사라지기 전의 콜백으로 들어올 수 있다.
  const activeClusters = useRef(clusters);
  useLayoutEffect(() => {
    activeClusters.current = clusters;
  });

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
    zoomForCategory,
    press: (id: string) => {
      if (id.startsWith('cluster:') && activeClusters.current !== clusters) return;
      setFeatureId(id.startsWith('feature:') ? id.slice(8) : null);
      const cluster = clusters.find((c) => 'cluster:' + c.cluster_key === id);
      if (cluster) zoomToCluster([cluster.coord.lon, cluster.coord.lat]);
    },
    markers,
    items,
    clusters,
    selected,
    selectedSet,
    setSelected,
    all,
    selectAll,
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
            onPress={() => {
              if (!on && 'codes' in c) state.zoomForCategory();
              state.setSelected((prev) =>
                on ? prev.filter((x) => x !== c.label) : [...prev, c.label],
              );
            }}
            className={`min-h-11 justify-center rounded-full border px-4 ${disabled ? 'opacity-60' : ''} ${on ? 'border-primary bg-primary' : 'border-hairline bg-canvas'}`}
          >
            <Text className={on ? 'text-sm text-white' : 'text-sm text-body'}>{c.label}</Text>
          </ChipButton>
        );
      })}
    </>
  );
}

// 일반 장소를 열 때만 로그인 세션과 일정 편집 화면을 불러온다.
const AddMapPlace = lazy(() => import('./AddMapPlace'));

export function ExploreCard({
  item,
  onClose,
  tripId,
}: {
  item: FeatureSummary;
  onClose: () => void;
  tripId?: string | null;
}) {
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
        {tripId !== null && item.kind === 'place' && (
          <Suspense fallback={null}>
            <AddMapPlace item={item} tripId={tripId} />
          </Suspense>
        )}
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
        <VisitGuides guides={info.visitGuides.map((guide) => ({ guide }))} />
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

export function ExploreSelection({
  places,
  tripId,
}: {
  places: ExploreState;
  tripId?: string | null;
}) {
  return places.feature ? (
    <ExploreCard
      key={places.feature.feature_id}
      item={places.feature}
      tripId={tripId}
      onClose={places.closeFeature}
    />
  ) : null;
}
