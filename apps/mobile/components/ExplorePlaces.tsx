import { useDebounce } from '@pinvi/hooks';
import { spacing } from '@pinvi/design-tokens';
import { MAP_ANIMATION_MS, mapWeather } from './mapControl';
import {
  BedDouble,
  Coffee,
  Compass,
  Hamburger,
  Landmark,
  MapPin,
  Megaphone,
  PartyPopper,
  Plane,
  Ship,
  Toilet,
  TreePine,
  TrainFront,
  UtensilsCrossed,
  Check,
} from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { ChipButton } from './ChipStrip';
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { featureApi } from '@pinvi/api-client';
import {
  DEFAULT_FOREST_GROUPS,
  EXPLORE_CATEGORIES,
  FOREST_GROUPS,
  forestChipLabel,
  forestGroupsAtZoom,
  INDIVIDUAL_MARKER_ZOOM,
  exploreCategoryCodes,
  isPartOfPlaces,
  isRestAreaCategory,
  visibleRestAreaTarget,
  paletteHex,
} from '@pinvi/domain';
import type { FeatureCluster, FeatureSummary } from '@pinvi/schemas';
import { cameraBbox, clamp, type MapCamera } from '../lib/cameraBbox';
import type { MapView } from '../lib/useMapTrail';
import { apiClient } from '../lib/api';
import { FactLink, MapPlaceFacts, MapEvidence } from './MapPlaceFacts';
import { TemporarilyClosedBadge } from './TemporarilyClosedBadge';
import { OperationUnconfirmedNotice } from './OperationUnconfirmedBadge';
import { MapContact, MapActions, MapDetailSheet } from './MapDetailSheet';
import { useFeatureSourceInfo } from '../lib/featureIntroduction';
import { Button } from './ui';
import { Forecast } from './PlaceExtras';
import { SkyLink } from './SkyLink';
import { ParkLots } from './MoveInfo';
import { PlaceTransport } from './TransportInsights';

import {
  HeritageZonesOnMap,
  InfoSections,
  LandslideNotice,
  PlaceEncyclopedia,
  PlacePicks,
  SafetyNotices,
} from './PlaceInfo';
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
  /** 다른 페이지에 다녀오기 전에 고른 분류와 장소. */
  saved?: ExploreSaved;
  /** 묶음을 눌러 지도를 옮기기 직전에 부른다. 분류를 눌러 자동으로 확대할 때는 부르지 않는다. */
  onMove?: (to: MapView) => void;
};
export type ExploreSaved = {
  all: boolean;
  selected: string[];
  featureId: string | null;
  /** 연 장소. 돌아온 지도가 넓어 그 장소가 묶음에 들어가도 상세를 다시 연다. */
  feature?: FeatureSummary;
};

const RECOMMENDATIONS = [
  { id: 'concierge', label: 'Concierge 추천', description: '여행 영상 속 장소와 소개 시점' },
  { id: 'tourism100', label: '한국관광 100선', description: '2013–2026 역대 7회 선정지' },
  { id: 'campaign', label: '국가유산 방문자 여권 1', description: '가야 문명의 길 등 10개 코스' },
  {
    id: 'passport2',
    label: '국가유산 방문자 여권 2',
    description: '근대유산의 길 · 천연동굴의 길 · 한반도 공룡의 길',
  },
  { id: 'lighthouse', label: '등대 스탬프투어', description: '시즌 1–6 등대와 해양 전시관' },
  { id: 'arboretum', label: '수목원·정원 스탬프투어', description: '2026 아름다운 동행 참여 기관' },
  {
    id: 'heritage',
    label: '국가유산 등록 자료',
    description: '유적과 소장 유물 포함 · 관람 가능 여부 확인 필요',
  },
  { id: 'forest', label: '숲 여행', description: '산림청 휴양림과 수목원' },
] as const;

/** 숲·산 묶음을 `selected`에 담는 이름. */
const forestChoice = (id: string) => 'forest:' + id;

const icons = {
  장소: MapPin,
  관광지: Landmark,
  음식점: UtensilsCrossed,
  카페: Coffee,
  숙박: BedDouble,
  역: TrainFront,
  공항: Plane,
  여객선: Ship,
  휴게소: Hamburger,
  화장실: Toilet,
  '축제·행사': PartyPopper,
  공지: Megaphone,
} as const;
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
  function zoomForCategory(target?: [number, number]) {
    const map = mapRef.current;
    if (!map || liveZoom >= INDIVIDUAL_MARKER_ZOOM) return;
    if (target) zoomToPoint(target);
    else if (beginZoom()) map.zoomTo(INDIVIDUAL_MARKER_ZOOM, MAP_ANIMATION_MS);
  }
  function zoomToPoint(center: [number, number], onMove?: (to: MapView) => void) {
    const map = mapRef.current;
    if (!map || !beginZoom()) return;
    const to = { center, zoom: Math.max(INDIVIDUAL_MARKER_ZOOM, liveZoom) };
    onMove?.(to);
    map.flyTo({ ...to, durationMs: MAP_ANIMATION_MS });
  }
  return { bbox, zoom, liveZoom, zoomForCategory, zoomToPoint };
}

function placeMarkers(
  items: FeatureSummary[],
  clusters: FeatureCluster[],
  featureId: string | null,
) {
  const markers: PlatformMarkerItem[] = [];
  for (const item of items) {
    if (item.coord)
      markers.push({
        id: 'feature:' + item.feature_id,
        selected: item.feature_id === featureId,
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
      groupCount: cluster.feature_count,
      coordinate: [cluster.coord.lon, cluster.coord.lat],
      color: paletteHex('P-08'),
      label,
      ariaLabel: label + ' 확대',
    });
  }
  return markers;
}

/** 마지막으로 있던 값. `stillFits`가 거짓이면 버린다. */
function useKept<T>(
  value: T | undefined,
  stillFits: (kept: T) => boolean = () => true,
  before?: T,
) {
  const [kept, setKept] = useState(value ?? before);
  if (value !== undefined && value !== kept) setKept(value);
  return value ?? (kept !== undefined && stillFits(kept) ? kept : undefined);
}

/** 고른 칩. 분류, 추천여행지, 숲·산 묶음을 지도 조회의 조건으로 바꾼다. */
function exploreChoices(selected: readonly string[], zoom: number | null) {
  const selectedSet = new Set(selected);
  const active = chips.filter((c) => selectedSet.has(c.label));
  const kinds = active.flatMap((c) => ('kind' in c ? [c.kind] : []));
  const includesPlaces = kinds.includes('place');
  const forest = FOREST_GROUPS.filter((g) => selectedSet.has(forestChoice(g.id))).map((g) => g.id);
  const conditions = {
    kinds,
    categoryGroups: exploreCategoryCodes(includesPlaces, ({ label }) => selectedSet.has(label)),
    recommendations: RECOMMENDATIONS.filter((r) => selectedSet.has(r.id)).map((r) => r.id),
    forestGroups: zoom == null ? [] : forestGroupsAtZoom(forest, zoom),
  };
  const any =
    active.length + conditions.recommendations.length + conditions.forestGroups.length > 0;
  return { selectedSet, includesPlaces, forest, conditions, any };
}

/** 지금 보는 범위의 장소. `show`가 거짓이면 묻지 않는다. */
function useBoundsQuery(
  bbox: string | null,
  zoom: number | null,
  conditions: ReturnType<typeof exploreChoices>['conditions'],
  wanted: boolean,
) {
  const { kinds, categoryGroups, recommendations, forestGroups } = conditions;
  const show = !!bbox && zoom != null && wanted;
  const query = useQuery({
    queryKey: [
      'features',
      'bounds',
      bbox,
      zoom,
      kinds,
      categoryGroups,
      recommendations,
      forestGroups,
    ],
    queryFn: ({ signal }) =>
      featureApi(apiClient).inBounds(
        {
          bbox: bbox!,
          zoom: zoom!,
          ...conditions,
          limit: recommendations.length ? 2000 : 100,
        },
        { signal },
      ),
    enabled: show,
    staleTime: 60000,
    retry: false,
  });
  return {
    show,
    data: show ? query.data : undefined,
    fetching: show && query.isFetching,
    failed: show && query.isError,
    retry: query.refetch,
  };
}

/** `startWithAll`이 거짓이면 아무것도 고르지 않은 상태로 시작한다 — 고른 칩이 없으면 장소를 조회하지 않는다. */
export function useExplorePlaces(options: ExploreOptions) {
  const { saved, onMove } = options;
  const { bbox, zoom, liveZoom, zoomForCategory, zoomToPoint } = useExploreCamera(options);
  const [featureId, setFeatureId] = useState<string | null>(saved?.featureId ?? null);
  const [all, setAll] = useState(saved?.all ?? options.startWithAll);
  const [selected, setLabels] = useState<string[]>(saved?.selected ?? []);
  const setSelected: typeof setLabels = (next) => {
    setAll(false);
    setLabels(next);
  };
  const selectAll = () => {
    setAll(true);
    setLabels([]);
  };
  const { selectedSet, includesPlaces, forest, conditions, any } = exploreChoices(selected, zoom);
  const { show, data, fetching, failed, retry } = useBoundsQuery(
    bbox,
    zoom,
    conditions,
    all || any,
  );
  const items = data?.items ?? [];
  // 지도를 옮기는 동안에는 답이 없다. 연 상세와 "일부" 표시가 사라졌다 나오지 않게 마지막 것을 붙든다.
  const feature = useKept(
    items.find((item) => item.feature_id === featureId),
    (kept) => kept.feature_id === featureId,
    saved?.feature,
  );
  const truncated = useKept(data?.forest_truncated);
  const clusters = data?.clusters ?? [];
  // 네이티브에서 늦게 전달한 탭은 마커가 사라지기 전의 콜백으로 들어올 수 있다.
  const activeClusters = useRef(clusters);
  useLayoutEffect(() => {
    activeClusters.current = clusters;
  });

  const markers = placeMarkers(items, clusters, featureId);
  return {
    saved: { all, selected, featureId, feature } satisfies ExploreSaved,
    feature,
    closeFeature: () => setFeatureId(null),
    zoomForCategory: (code: string) => {
      if (!isRestAreaCategory(code)) return zoomForCategory();
      const bounds = options.current?.bounds;
      // 이동 중이거나 현재 범위에 확실한 휴게소가 없으면 먼저 같은 범위를 조회한다.
      if (!bounds || !show || failed) return;
      const target = visibleRestAreaTarget(
        items.flatMap(({ coord, category }) =>
          coord ? [{ lngLat: [coord.lon, coord.lat] as const, category }] : [],
        ),
        bounds,
      );
      if (target) zoomForCategory(target);
    },
    press: (id: string) => {
      if (id.startsWith('cluster:') && activeClusters.current !== clusters) return;
      setFeatureId(id.startsWith('feature:') ? id.slice(8) : null);
      const cluster = clusters.find((c) => 'cluster:' + c.cluster_key === id);
      if (cluster) zoomToPoint([cluster.coord.lon, cluster.coord.lat], onMove);
    },
    markers,
    items,
    clusters,
    selected,
    selectedSet,
    setSelected,
    forestLabel: forestChipLabel(forest, Math.round(liveZoom), !!truncated),
    all,
    selectAll,
    includesPlaces,
    fetching,
    failed,
    retry,
  };
}
export type ExploreState = ReturnType<typeof useExplorePlaces>;
function RecommendationChip({ state }: { state: ExploreState }) {
  const { ink, onSelected } = usePalette();
  const [open, setOpen] = useState(false);
  const on = RECOMMENDATIONS.some(({ id }) => state.selectedSet.has(id));
  const busy = state.fetching && (open || on);
  const delayed = useDebounce(busy, 150);
  const loading = busy && delayed;
  return (
    <>
      <MapChipButton selected={on} onPress={() => setOpen(true)}>
        {loading && !open ? (
          <ActivityIndicator
            accessibilityLabel="추천여행지 적용 중"
            color={on ? onSelected : ink}
          />
        ) : (
          <Compass size={16} color={on ? onSelected : ink} />
        )}
        <Text
          className={
            on
              ? 'text-sm font-pinvi-semibold text-pv-on-selected'
              : 'text-sm font-pinvi-semibold text-ink'
          }
        >
          추천여행지
        </Text>
      </MapChipButton>
      {open && (
        <MapDetailSheet
          title="추천여행지"
          busyLabel={loading ? '추천여행지 적용 중' : undefined}
          onClose={() => setOpen(false)}
        >
          <Choices
            options={RECOMMENDATIONS}
            selected={state.selectedSet}
            onToggle={(id) =>
              state.setSelected((prev) =>
                toggled(
                  prev.filter((v) => !isForestChoice(v)),
                  id,
                ),
              )
            }
            onReset={() =>
              state.setSelected((prev) =>
                prev.filter((value) => !RECOMMENDATIONS.some((r) => r.id === value)),
              )
            }
          />
        </MapDetailSheet>
      )}
    </>
  );
}
const toggled = (values: string[], value: string) =>
  values.includes(value) ? values.filter((v) => v !== value) : [...values, value];

/** 누르면 바로 지도에 적용되는 고르기 목록. */
function Choices({
  options,
  selected,
  onToggle,
  onReset,
}: {
  options: readonly { id: string; label: string; description: string }[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onReset: () => void;
}) {
  const { onAccent } = usePalette();
  return (
    <>
      {options.map(({ id, label, description }) => {
        const checked = selected.has(id);
        return (
          <Pressable
            key={id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            style={{ minHeight: spacing[12] }}
            className="flex-row items-center gap-3 border-b border-hairline py-3 active:bg-surface-soft"
            onPress={() => onToggle(id)}
          >
            <View
              className={`h-6 w-6 items-center justify-center rounded-sm border ${checked ? 'border-pv-accent bg-pv-accent' : 'border-muted'}`}
            >
              {checked ? <Check size={18} strokeWidth={3} color={onAccent} /> : null}
            </View>
            <View className="flex-1">
              <Text className="text-base font-pinvi-semibold text-ink">{label}</Text>
              <Text className="text-sm text-muted">{description}</Text>
            </View>
          </Pressable>
        );
      })}
      <Button
        label="초기화"
        variant="secondary"
        disabled={!options.some(({ id }) => selected.has(id))}
        onPress={onReset}
      />
    </>
  );
}

const FOREST_CHOICES = FOREST_GROUPS.map((g) => ({ ...g, id: forestChoice(g.id) }));
/** 웹처럼 추천여행지와 숲·산은 하나만 켠다. 둘 다 지도에 보일 장소를 통째로 정한다. */
const isRecommendation = (value: string) => RECOMMENDATIONS.some(({ id }) => id === value);
const isForestChoice = (value: string) => FOREST_CHOICES.some(({ id }) => id === value);

/** 숲·산. 처음 누르면 편의시설만 빼고 모두 켜고 고르는 창을 연다. */
function ForestChip({ state }: { state: ExploreState }) {
  const { ink, onSelected } = usePalette();
  const [open, setOpen] = useState(false);
  const on = state.selected.some(isForestChoice);
  return (
    <>
      <MapChipButton
        selected={on}
        onPress={() => {
          if (!on)
            state.setSelected((prev) => [
              ...prev.filter((v) => !isRecommendation(v)),
              ...DEFAULT_FOREST_GROUPS.map(forestChoice),
            ]);
          setOpen(true);
        }}
      >
        <TreePine size={18} color={on ? onSelected : ink} />
        <Text className={`text-sm font-pinvi-semibold ${on ? 'text-pv-on-selected' : 'text-ink'}`}>
          {state.forestLabel}
        </Text>
      </MapChipButton>
      {open && (
        <MapDetailSheet title="숲·산" onClose={() => setOpen(false)}>
          <Text className="text-sm text-muted">지도에 보일 종류를 고르세요.</Text>
          <Choices
            options={FOREST_CHOICES}
            selected={state.selectedSet}
            onToggle={(id) =>
              state.setSelected((prev) =>
                toggled(
                  prev.filter((v) => !isRecommendation(v)),
                  id,
                ),
              )
            }
            onReset={() => state.setSelected((prev) => prev.filter((v) => !isForestChoice(v)))}
          />
        </MapDetailSheet>
      )}
    </>
  );
}

export function MapChipButton({
  selected,
  disabled,
  onPress,
  children,
}: {
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <ChipButton
      accessibilityRole="button"
      aria-selected={selected}
      disabled={disabled}
      android_ripple={{ color: 'transparent' }}
      onPress={onPress}
      className={`justify-center ${disabled ? 'opacity-60' : ''}`}
    >
      <View
        className={`min-h-8 flex-row items-center justify-center gap-2 rounded-sm pl-2 pr-4 shadow-sm ${selected ? 'bg-pv-selected' : 'bg-canvas'}`}
      >
        {children}
      </View>
    </ChipButton>
  );
}
export function PlaceChips({ state }: { state: ExploreState }) {
  const { ink, onSelected } = usePalette();
  return (
    <>
      <RecommendationChip state={state} />
      {chips.map((c) => {
        const Icon = icons[c.label];
        const on = state.selectedSet.has(c.label);
        const disabled = state.includesPlaces && 'codes' in c && isPartOfPlaces(c);
        const chip = (
          <MapChipButton
            key={c.label}
            selected={on}
            disabled={disabled}
            onPress={() => {
              if (!on && 'codes' in c) state.zoomForCategory(c.codes[0]);
              state.setSelected((prev) =>
                on ? prev.filter((x) => x !== c.label) : [...prev, c.label],
              );
            }}
          >
            <Icon size={18} color={on ? onSelected : ink} />
            <Text
              className={
                on
                  ? 'text-sm font-pinvi-semibold text-pv-on-selected'
                  : 'text-sm font-pinvi-semibold text-ink'
              }
            >
              {c.label}
            </Text>
          </MapChipButton>
        );
        // 웹과 같이 장소 바로 뒤에 둔다.
        return c.label === '장소' ? [chip, <ForestChip key="숲·산" state={state} />] : chip;
      })}
    </>
  );
}

// 일반 장소를 열 때만 로그인 세션과 일정 편집 화면을 불러온다.
const AddMapPlace = lazy(() => import('./AddMapPlace'));

function ExploreFacts({
  info,
  item,
}: {
  info: ReturnType<typeof useFeatureSourceInfo>;
  item: FeatureSummary;
}) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const service = info.menuRef != null || info.place?.facility_type === 'service_area';
  return (
    <>
      {' '}
      {info.retryDetail ? (
        <Button label="상세 정보 다시 시도" variant="secondary" onPress={info.retryDetail} />
      ) : null}
      {info.detail ? <MapEvidence card={info.detail} /> : null}
      {service ? <PlaceTransport info={info} name={item.name} /> : null}
      <PlacePicks picks={info.detail?.picks} />
      {info.introduction ? (
        <SourceIntroduction
          introduction={info.introduction}
          failedImageUrls={failed}
          onImageError={(url) => setFailed((prev) => new Set(prev).add(url))}
        />
      ) : null}
      {!info.introduction && info.wikipedia ? (
        <WikipediaIntroduction wikipedia={info.wikipedia} />
      ) : null}
      {!info.introduction?.overview ? <PlaceEncyclopedia article={info.place?.article} /> : null}
      <MapContact title={item.name} address={info.address} phone={info.place?.phone} />
      <MapPlaceFacts info={info} />
      {!service ? <PlaceTransport info={info} name={item.name} /> : null}
      <VisitGuides guides={info.visitGuides.map((guide) => ({ guide }))} />
      <InfoSections sections={info.detail?.info_sections} />
      {info.detail ? (
        <ParkLots parkId={info.detail.park_id} address={info.detail.address_line} />
      ) : null}
      {info.introduction?.overview ? <PlaceEncyclopedia article={info.place?.article} /> : null}
      {info.introduction && info.wikipedia ? (
        <WikipediaIntroduction wikipedia={info.wikipedia} />
      ) : null}
      {info.detail?.homepage_url ? (
        <FactLink label="홈페이지" url={info.detail.homepage_url} />
      ) : null}
    </>
  );
}

export function ExploreCard({
  item,
  onClose,
  tripId,
}: {
  item: FeatureSummary;
  onClose: () => void;
  tripId?: string | null;
}) {
  const [forecast, setForecast] = useState(false);
  const info = useFeatureSourceInfo(item.feature_id);
  const weather = useQuery({
    queryKey: ['feature', 'weather', item.feature_id, item.coord],
    queryFn: ({ signal }) =>
      featureApi(apiClient).weather(item.feature_id, { coord: item.coord }, { signal }),
    // 탐방로처럼 장소가 아닌 것도 기상특보를 확인해야 한다.
    enabled: (item.kind === 'place' || !!info.detail?.safety_available) && !!item.coord,
    staleTime: 300000,
    retry: false,
  });
  const actions = (
    <MapActions
      title={item.name}
      coord={item.coord}
      phone={info.place?.phone}
      hideContact
      sharePlace
      address={info.address}
    >
      {tripId !== null && item.kind === 'place' && (
        <Suspense fallback={null}>
          <AddMapPlace item={item} tripId={tripId} />
        </Suspense>
      )}
    </MapActions>
  );
  return (
    <MapDetailSheet
      title={item.name}
      category={item.category_label}
      onClose={onClose}
      accessory={
        weather.data ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="날씨 예보"
            accessibilityState={{ expanded: forecast }}
            onPress={() => setForecast(!forecast)}
            className={
              'flex-row flex-wrap content-center items-center justify-between px-4 py-2 active:opacity-80 ' +
              mapWeather
            }
            style={{ minHeight: 48 }}
          >
            <View>
              <WeatherBadge card={weather.data} />
            </View>
            <Text className="font-pinvi-semibold text-ink">날씨 예보</Text>
          </Pressable>
        ) : null
      }
    >
      <HeritageZonesOnMap card={info.detail} />
      <LandslideNotice card={info.detail} />
      <SafetyNotices card={info.detail} alertCheck={weather.data?.alert_check} />
      {info.closure ? (
        <TemporarilyClosedBadge asOf={info.closure.asOf} testID="explore-closed" />
      ) : null}
      {info.operationUnconfirmed ? (
        <OperationUnconfirmedNotice phone={info.place?.phone} testID="explore-unconfirmed" />
      ) : null}
      {actions}
      {forecast && weather.data ? <Forecast card={weather.data} /> : null}
      <ExploreFacts info={info} item={item} />
      {item.coord ? <SkyLink lat={item.coord.lat} lon={item.coord.lon} name={item.name} /> : null}
    </MapDetailSheet>
  );
}

export function ExploreSelection({
  places,
  tripId,
  onClosed,
}: {
  places: ExploreState;
  onClosed?: () => void;
  tripId?: string | null;
}) {
  return places.feature ? (
    <ExploreCard
      key={places.feature.feature_id}
      item={places.feature}
      tripId={tripId}
      onClose={() => {
        places.closeFeature();
        onClosed?.();
      }}
    />
  ) : null;
}
