import { colors, spacing } from '@pinvi/design-tokens';
import {
  MAP_ANIMATION_MS,
  MAP_SETTLE_MS,
  mapControl,
  mapHeadingBottom,
  mapLocationPosition,
} from './mapControl';
import { useHeadingAt } from '../lib/heading';
import { MapTrailChip } from './MapTrailChip';
import { useCardBack } from '../lib/useBack';
import { useKeep } from '../lib/useKeep';
import { useMapTrail, type MapView } from '../lib/useMapTrail';
import { TripMapButtons } from './TripMapButtons';
import { ExploreSearch } from './ExploreSearch';
import { exploreBbox } from '../lib/cameraBbox';
import type { Coord, FeatureSummary, PlaceSearchResult } from '@pinvi/schemas';
import { searchMarkerStyle } from '@pinvi/domain';
import { fuelPinProps } from './mapPinLayout';
import {
  ExploreCard,
  ExploreSelection,
  useExplorePlaces,
  type ExploreSaved,
} from './ExplorePlaces';
import { nextViewport, type MapCamera } from '../lib/cameraBbox';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { TransportItem, TripWeatherCard } from '@pinvi/schemas';
import { useDebounce, useMinuteNow } from '@pinvi/hooks';
import {
  TRANSPORT_LAYER_META,
  featureResolutionNotice,
  isPlannedFeature,
  placeCurrentWeather,
  pointsBounds,
  transportMapStatus,
  transportMarkerId,
  type TripMapPoint,
  type WeatherConditionKind,
} from '@pinvi/domain';
import { fitCameraToPoints, type CameraPadding, type CameraTarget } from '../lib/tripMapCamera';
import type { TripTransportState } from '../lib/useTripTransport';
import { usePoiWeatherPeekAll } from '../lib/poiWeather';
import type { VWorldTokenQuery } from '../lib/vworldToken';
import { TransportChips, TransportItemCard } from './TransportLayers';
import { usePalette } from '../lib/theme';
import { Search } from 'lucide-react-native';
import { Button, Loading, Muted } from './ui';
import { useIsFocused } from 'expo-router';
import { PoiMapSurface, type TripPoiTarget } from './PoiMapSurface';
import type { VWorldMapHandle } from './VWorldMap';
import type { PlatformMarkerItem } from './VWorldMap.types';

/** 여행 장소가 없을 때의 시점 — 전국(웹 여행 지도와 같다). */
const KOREA_VIEW: CameraTarget = { center: [127.5, 36.5], zoom: 6 };
/** 목록에서 장소를 눌렀을 때 최소 줌. 이미 더 확대해 두었으면 그 줌을 유지한다. */
const FOCUS_ZOOM = 14;
/** 모두 담기의 최대 줌 — 장소가 한 곳이거나 몇 m 거리면 `fitBounds`가 최대로 확대하지 않게 한다. */
const FIT_MAX_ZOOM = 16;
const POI_MARKER_PREFIX = 'poi:';
/** 눌러도 열 것이 없는 표시. */
const UNPRESSABLE: ReadonlySet<string> = new Set(['search-result', 'me']);

function tripPoiMarkerId(poiId: string): string {
  return `${POI_MARKER_PREFIX}${poiId}`;
}

/**
 * 맞춤 여백(dp). 이름 라벨이 원 아래로 붙고 좌우로 퍼지므로 옆·아래를 넉넉히, 교통 칩 줄이 지도 위를 덮으면
 * 위를 더 비운다.
 */
function fitPadding(chips: boolean, fullscreen = false): CameraPadding {
  if (fullscreen) return { top: 180, right: 56, bottom: 80, left: 56 };
  return { top: chips ? 72 : 32, right: 56, bottom: 40, left: 56 };
}

/**
 * 뜬 지도를 모든 장소에 다시 맞춘다 — `fitBounds({ paddingPx })`. 장소가 한 곳뿐이거나 범위가 좁아 최대 줌에
 * 닿으면 계산한 중심·줌으로 옮긴다(`fitBounds`에는 최대 줌 옵션이 없다).
 */
function fitMapToPoints(
  map: VWorldMapHandle | null,
  points: TripMapPoint[],
  size: { width: number; height: number },
  padding: CameraPadding,
): void {
  const bounds = pointsBounds(points);
  const target = fitCameraToPoints(points, size, padding, { maxZoom: FIT_MAX_ZOOM });
  if (!map || !bounds || !target) return;
  const single = bounds.west === bounds.east && bounds.south === bounds.north;
  if (single || target.zoom >= FIT_MAX_ZOOM) {
    map.flyTo({ ...target, durationMs: MAP_ANIMATION_MS });
    return;
  }
  map.fitBounds(
    { sw: [bounds.west, bounds.south], ne: [bounds.east, bounds.north] },
    { paddingPx: padding, durationMs: MAP_ANIMATION_MS },
  );
}

export interface TripMapFocus {
  poiId: string;
  /** 같은 장소를 다시 눌러도(그 사이 지도를 옮겼어도) 다시 가운데로 가져오도록 누를 때마다 늘린다. */
  seq: number;
}

type Trail = ReturnType<typeof useMapTrail<TripSearch>>;

export interface TripSearch {
  /** 결과를 보고 돌아왔을 때 다시 보여 줄 검색어. */
  term?: string;
  /** 일정 목록에서 바로 열었으면 닫을 때 지도도 닫는다. */
  fromList?: boolean;
}

/** 다른 페이지에 다녀와도 이어서 보여 줄 지도 상태. */
type CanvasSaved = {
  camera: MapView | null;
  viewport: MapCamera | null;
  places: ExploreSaved;
  result: PlaceSearchResult | null;
  transportId: string | null;
  location: Coord | null;
};

export interface TripMapPanelProps {
  poiTarget?: TripPoiTarget;
  fullscreen?: boolean;
  /** 열린 장소 검색. 없으면 닫혀 있다. */
  search?: TripSearch | null;
  /** `chosen`은 결과를 골라 닫는 경우다. */
  onSearch?: (next: TripSearch | null, chosen?: boolean) => void;
  /** 지도 밖(장소 시트)에서 마커의 상세를 보고 있는가. */
  detailOpen?: boolean;
  points: TripMapPoint[];
  selectedPoiId: string | null;
  focus: TripMapFocus | null;
  onSelectPoi: (poiId: string) => void;
  /**
   * 여행 장소 반경 교통 레이어. 없으면(비로그인 공유 화면 — `/transport/*`는 로그인 필요, NEAR-027) 칩·교통
   * 마커·상태 줄이 없다.
   */
  transport?: TripTransportState | null;
  /** 지도 키 — 로그인 화면은 `useVWorldToken`, 공유 화면은 공유 토큰 범위 `useSharedVWorldToken`. */
  vworldToken: VWorldTokenQuery;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  width: number;
  height: number;
  /**
   * 마커 이름 옆 현재 날씨의 출처 — 장소별 현재 카드 공유 캐시의 키(`tripId`, 목록 배지가 받은 카드를 요청 없이
   * 읽는다)와 여행 화면이 이미 받은 일자 카드(`placeWeatherCards`). 둘 다 없으면 날씨 아이콘이 없다.
   */
  tripId?: string | null;
  savedFeatures?: ReadonlySet<string>;
  ordinals?: ReadonlyMap<string, number>;
  dayWeatherCards?: Readonly<Record<string, TripWeatherCard>>;
}

/**
 * 여행 상세 위쪽 지도 — 여행 장소(일자·마커 색 원 + 이름), 여행 장소 반경 교통 레이어(주유소·교통 돌발).
 *
 * 네이티브는 `vworld-map-rn`(MapLibre Native), Expo Web은 같은 계약의 웹 어댑터다(`VWorldMap`).
 * 접으면 지도를 내리고(unmount) 펼침 막대만 남긴다 — 목록을 넓게 쓸 수 있다.
 */
export function TripMapPanel(props: TripMapPanelProps) {
  const focused = useIsFocused();
  const { collapsed, onToggleCollapsed, transport = null, points, width, height } = props;
  const transportVisible = Boolean(transport && (transport.visible || props.tripId));
  const mapRef = useRef<VWorldMapHandle>(null);
  const [saved, setSaved] = useState<CanvasSaved | null>(null);
  if (collapsed && saved) setSaved(null);
  const [result, setResult] = useState<PlaceSearchResult | null>(null);
  const cameraRef = useRef<MapView | null>(null);
  const trail = useMapTrail<TripSearch>(mapRef, cameraRef, (search) => {
    setResult(null);
    props.onSearch?.(search);
  });
  const { preview, close, hide, pick } = useSharedPreview(props, trail);
  useSheetClosed(!!props.detailOpen, trail);
  // 모든 장소를 다시 담는다(지도 아래 막대 — 지도 위에 두면 출처 표기와 겹친다).
  const fitAll = () => {
    hide();
    const padding = fitPadding(transportVisible, props.fullscreen);
    trail.leave({
      closesDetail: !!preview,
      to: fitCameraToPoints(points, { width, height }, padding, { maxZoom: FIT_MAX_ZOOM }),
    });
    fitMapToPoints(mapRef.current, points, { width, height }, padding);
  };
  return (
    <View className="border-b border-hairline bg-canvas" testID="trip-map-panel">
      {collapsed || !focused ? null : (
        <TripMapCanvas
          {...props}
          mapRef={mapRef}
          cameraRef={cameraRef}
          trail={trail}
          saved={saved}
          onKeep={setSaved}
          result={result}
          setResult={setResult}
          onFitAll={points.length > 1 ? fitAll : undefined}
          onSelectPoi={(poiId) => {
            pick(poiId);
            props.onSelectPoi(poiId);
          }}
        />
      )}
      {preview ? <SharedPoiPreview point={preview} onClose={close} /> : null}
      {props.fullscreen ? null : (
        <TripMapControls
          collapsed={collapsed}
          onFitAll={!collapsed && points.length > 1 ? fitAll : undefined}
          onToggle={() => {
            hide();
            setResult(null);
            trail.clear();
            onToggleCollapsed();
          }}
        />
      )}
    </View>
  );
}

/** 장소 시트는 지도 밖에 있다. 닫히면 지도도 장소를 누르기 전으로 돌아간다. */
function useSheetClosed(open: boolean, trail: Trail) {
  const wasOpen = useRef(open);
  const closed = useEffectEvent(() => trail.closeDetail());
  useEffect(() => {
    if (wasOpen.current && !open) closed();
    wasOpen.current = open;
  }, [open]);
}

/** 로그인 화면은 마커를 누르면 장소 시트를 연다. 공유 화면만 별도 요약을 둔다. */
function useSharedPreview(
  { tripId, points, selectedPoiId, focus, collapsed }: TripMapPanelProps,
  trail: Trail,
) {
  const [picked, setPicked] = useState<{ poiId: string; focusSeq?: number } | null>(null);
  const preview =
    !collapsed &&
    !tripId &&
    picked &&
    picked.poiId === selectedPoiId &&
    picked.focusSeq === focus?.seq
      ? points.find((point) => point.poiId === picked.poiId)
      : undefined;
  const hide = () => setPicked(null);
  const close = () => {
    hide();
    trail.closeDetail();
  };
  useCardBack(!!preview, close);
  function pick(poiId: string) {
    if (tripId) return;
    trail.openDetail(!!preview);
    setPicked({ poiId, focusSeq: focus?.seq });
  }
  return { preview, close, hide, pick };
}

function SharedPoiPreview({ point, onClose }: { point: TripMapPoint; onClose: () => void }) {
  const notice = featureResolutionNotice(point.featureResolutionState);
  return (
    <View
      testID="trip-map-preview"
      className="mx-3 mt-2 flex-row items-center gap-3 rounded-pv-group bg-surface-soft py-2 pl-4 pr-2"
    >
      <View className="flex-1" accessibilityLiveRegion="polite">
        <Text numberOfLines={2} className="text-base font-pinvi-bold text-ink">
          {point.dayIndex}일차 · {point.title}
        </Text>
        {notice ? <Muted>{notice}</Muted> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="장소 미리보기 닫기"
        onPress={onClose}
        style={{ minHeight: spacing[12], minWidth: spacing[12] }}
        className="items-center justify-center rounded-full bg-canvas active:bg-surface-strong"
      >
        <Text className="text-sm text-body">닫기</Text>
      </Pressable>
    </View>
  );
}

function TripMapControls({
  collapsed,
  onFitAll,
  onToggle,
}: {
  collapsed: boolean;
  onFitAll: (() => void) | undefined;
  onToggle: () => void;
}) {
  return (
    <View className="flex-row items-center justify-end gap-2 px-4 py-1">
      {onFitAll ? (
        <Pressable
          accessibilityRole="button"
          onPress={onFitAll}
          style={{ minHeight: spacing[12] }}
          className="justify-center rounded-full bg-surface-soft active:bg-surface-strong px-3"
        >
          <Text className="text-sm font-medium text-ink">전체 보기</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: !collapsed }}
        accessibilityHint={
          collapsed ? '일정 위에 지도를 표시합니다' : '일정 목록을 넓게 표시합니다'
        }
        onPress={onToggle}
        style={{ minHeight: spacing[12] }}
        className={
          'flex-1 items-center justify-center rounded-full bg-pv-accent px-4 active:opacity-75'
        }
      >
        <Text className="text-sm font-semibold text-pv-on-accent">
          {collapsed ? '지도 보기' : '일정 목록 보기'}
        </Text>
      </Pressable>
    </View>
  );
}

function TripMapCanvas({
  points,
  selectedPoiId,
  focus,
  onSelectPoi,
  transport = null,
  fullscreen,
  search,
  onSearch,
  vworldToken: tokenQuery,
  width,
  height,
  mapRef,
  cameraRef,
  tripId = null,
  poiTarget,
  savedFeatures,
  ordinals,
  dayWeatherCards,
  detailOpen = false,
  trail,
  saved,
  onKeep,
  result,
  setResult,
  onFitAll,
}: TripMapPanelProps & {
  mapRef: RefObject<VWorldMapHandle | null>;
  cameraRef: RefObject<MapView | null>;
  trail: Trail;
  saved: CanvasSaved | null;
  onKeep: (saved: CanvasSaved) => void;
  result: PlaceSearchResult | null;
  setResult: (result: PlaceSearchResult | null) => void;
  onFitAll?: () => void;
}) {
  const transportVisible = Boolean(transport && (transport.visible || tripId));
  const padding = fitPadding(transportVisible, fullscreen);
  const size = { width, height };

  // 첫 시점 — `initialCenter`/`initialZoom`은 mount 때 한 번만 읽힌다. 펼치며 장소를 골랐으면 그 장소,
  // 아니면 모든 장소를 담는다. 다른 페이지에 다녀왔으면 보던 자리다.
  const [initial] = useState<CameraTarget>(
    () => saved?.camera ?? firstCamera(points, selectedPoiId, size, padding),
  );
  useEffect(() => {
    cameraRef.current = initial;
  }, [initial, cameraRef]);
  const item = result ? searchFeature(result) : null;
  const [viewport, setViewport] = useState<MapCamera | null>(saved?.viewport ?? null);
  const settled = useDebounce(viewport, MAP_SETTLE_MS);
  // 여행은 '전체'나 분류를 직접 고른 경우에만 주변 장소를 겹친다.
  const places = useExplorePlaces({
    mapRef,
    initialZoom: initial.zoom,
    current: viewport,
    settled,
    startWithAll: false,
    saved: saved?.places,
    onMove: (to) => trail.leave({ to }),
  });
  useTripCamera({ points, focus, size, padding, mapRef, cameraRef, trail });

  const [selectedTransport, setSelectedTransportId, selectedTransportId] = useSelectedTransport(
    transport,
    saved?.transportId,
  );

  const [location, setLocation] = useState<Coord | null>(saved?.location ?? null);
  const headingAt = useHeadingAt(location);

  useKeep<Omit<CanvasSaved, 'camera'>>(
    { viewport, places: places.saved, result, transportId: selectedTransportId, location },
    (state) => onKeep({ ...state, camera: cameraRef.current }),
  );
  const showDetail = [item, selectedTransport, places.feature].some(Boolean);
  const hidden = !!search || showDetail;

  const markers = useTripMarkers({
    points,
    tripId,
    dayWeatherCards,
    places,
    savedFeatures,
    transport,
    selectedTransport,
    selectedPoiId,
    ordinals,
  });
  // 다시 받지 못했어도 받아 둔 키가 있으면 보던 지도를 둔다.
  if (tokenQuery.isLoadingError || tokenQuery.data?.api_key === '') {
    return <MapUnavailable height={height} onRetry={() => tokenQuery.refetch()} />;
  }

  return (
    <View style={{ height }} testID="trip-map">
      {tokenQuery.data ? (
        <PoiMapSurface
          target={poiTarget}
          mapRef={mapRef}
          apiKey={tokenQuery.data.api_key}
          initialCenter={initial.center}
          initialZoom={initial.zoom}
          markers={withMyLocation(withSearchResult(markers, result), location)}
          heading={headingAt}
          onCameraChanged={(camera) => {
            cameraRef.current = { center: camera.center, zoom: camera.zoom };
            if (tripId) setViewport((previous) => nextViewport(previous, camera));
          }}
          onMove={(to) => trail.leave({ to })}
          detailOpen={detailOpen || showDetail}
          onFeaturePress={(marker) => {
            const id = (marker as { id?: unknown }).id;
            if (typeof id !== 'string') return;
            if (UNPRESSABLE.has(id)) return;
            // 공유 화면은 `useSharedPreview`가 기억한다. 묶음은 상세를 열지 않는다.
            if (id.startsWith('cluster:')) trail.forgetDetail();
            else if (tripId) trail.openDetail(detailOpen || showDetail);
            setResult(null);
            places.press(id);
            if (id.startsWith(POI_MARKER_PREFIX)) {
              setSelectedTransportId(null);
              onSelectPoi(id.slice(POI_MARKER_PREFIX.length));
              return;
            }
            setSelectedTransportId(transport?.itemForMarker(id) ? id : null);
          }}
        />
      ) : (
        <View className="flex-1 items-center justify-center">
          <Loading />
        </View>
      )}

      <TripMapButtons
        enabled={!!fullscreen && !!tripId}
        hidden={hidden}
        camera={viewport}
        mapRef={mapRef}
        awaitLocation={trail.awaitLocation}
        onFit={onFitAll}
        location={location}
        onLocated={setLocation}
      />
      <TripMapSearch
        fullscreen={fullscreen}
        search={search}
        onSearch={onSearch}
        viewport={viewport}
        item={item}
        tripId={tripId}
        onClose={() => {
          setResult(null);
          trail.undo();
        }}
        choose={(row, term) => {
          trail.leave({ state: { ...search, term } });
          onSearch?.(null, true);
          setSelectedTransportId(null);
          places.closeFeature();
          setResult(row);
          if (row.coord)
            mapRef.current?.flyTo({
              center: [row.coord.lon, row.coord.lat],
              zoom: 15,
              durationMs: MAP_ANIMATION_MS,
            });
        }}
      />
      <TripTrailChip
        visible={trail.active && !hidden && !detailOpen}
        fullscreen={fullscreen}
        transportVisible={transportVisible}
        onBack={trail.back}
      />
      <TripOverlays
        fullscreen={fullscreen}
        transport={transport}
        places={places}
        tripId={tripId}
        selectedTransport={selectedTransport}
        onClose={() => {
          setSelectedTransportId(null);
          trail.closeDetail();
        }}
        onPlaceClosed={trail.closeDetail}
      />
    </View>
  );
}

/** 선택은 id로 들고 항목은 지금 결과에서 다시 찾는다 — 레이어를 끄거나 결과에서 빠지면 카드도 닫힌다. */
function useSelectedTransport(transport: TripTransportState | null, saved?: string | null) {
  const [id, setId] = useState<string | null>(saved ?? null);
  const item: TransportItem | null = id != null && transport ? transport.itemForMarker(id) : null;
  return [item, setId, id] as const;
}

/** 목록에서 고른 장소를 가운데로 가져오고, 장소가 바뀌면 모두 다시 담는다. */
function useTripCamera({
  points,
  focus,
  size: { width, height },
  padding: { top, right, bottom, left },
  mapRef,
  cameraRef,
  trail,
}: Pick<TripMapPanelProps, 'points' | 'focus'> & {
  size: { width: number; height: number };
  padding: CameraPadding;
  mapRef: RefObject<VWorldMapHandle | null>;
  cameraRef: RefObject<MapView | null>;
  trail: Trail;
}) {
  // 목록에서 장소를 고르면 그 장소를 가운데로. mount 때의 요청은 첫 시점이 이미 반영했다.
  const handledFocusRef = useRef(focus?.seq ?? 0);
  const leaveForFocus = useEffectEvent((to: MapView) => trail.leave({ to, closesDetail: true }));
  useEffect(() => {
    if (!focus) {
      handledFocusRef.current = 0;
      return;
    }
    if (focus.seq === handledFocusRef.current) return;
    handledFocusRef.current = focus.seq;
    const point = points.find((p) => p.poiId === focus.poiId);
    if (!point) return;
    const to = {
      center: [point.lon, point.lat] as [number, number],
      zoom: Math.max(cameraRef.current?.zoom ?? 0, FOCUS_ZOOM),
    };
    leaveForFocus(to);
    mapRef.current?.flyTo({ ...to, durationMs: MAP_ANIMATION_MS });
  }, [focus, points, mapRef, cameraRef]);

  // 장소가 바뀌면(편집 뒤 돌아옴 등) 다시 모두 담는다. 같은 값이면 지도를 건드리지 않는다.
  const pointsKey = useMemo(
    () => points.map((p) => `${p.poiId}@${p.lon},${p.lat}`).join(';'),
    [points],
  );
  const fittedKeyRef = useRef(pointsKey);
  useEffect(() => {
    if (fittedKeyRef.current === pointsKey) return;
    fittedKeyRef.current = pointsKey;
    fitMapToPoints(mapRef.current, points, { width, height }, { top, right, bottom, left });
  }, [pointsKey, points, width, height, top, right, bottom, left, mapRef]);
}

function MapUnavailable({ height, onRetry }: { height: number; onRetry: () => void }) {
  return (
    <View style={{ height }} className="items-center justify-center gap-2 bg-surface-soft px-6">
      <Muted>지도를 불러올 수 없습니다. 아래 일정은 그대로 볼 수 있습니다.</Muted>
      <Button label="다시 시도" variant="secondary" onPress={onRetry} />
    </View>
  );
}

function withSearchResult(markers: PlatformMarkerItem[], result: PlaceSearchResult | null) {
  if (!result?.coord) return markers;
  return [
    ...markers,
    {
      id: 'search-result',
      coordinate: [result.coord.lon, result.coord.lat] as [number, number],
      color: colors.cta,
      label: result.name,
      selected: true,
    },
  ];
}

function withMyLocation(markers: PlatformMarkerItem[], location: Coord | null) {
  if (!location) return markers;
  return [
    ...markers,
    {
      id: 'me',
      coordinate: [location.lon, location.lat] as [number, number],
      color: '#1E88E5',
      selected: true,
      ariaLabel: '내 위치',
    },
  ];
}

function TripTrailChip({
  visible,
  fullscreen,
  transportVisible,
  onBack,
}: {
  visible: boolean;
  fullscreen?: boolean;
  transportVisible: boolean;
  onBack: () => void;
}) {
  if (!visible) return null;
  return (
    <View
      pointerEvents="box-none"
      className="absolute"
      style={
        fullscreen
          ? {
              left: mapLocationPosition.left,
              bottom: mapHeadingBottom + mapControl.height + 12,
            }
          : { left: 12, top: transportVisible ? fitPadding(true).top : 12 }
      }
    >
      <MapTrailChip onBack={onBack} />
    </View>
  );
}

function useTripMarkers({
  points,
  tripId,
  dayWeatherCards,
  places,
  savedFeatures,
  transport,
  selectedTransport,
  selectedPoiId,
  ordinals,
}: Pick<
  TripMapPanelProps,
  'points' | 'dayWeatherCards' | 'savedFeatures' | 'transport' | 'selectedPoiId' | 'ordinals'
> & {
  tripId: string | null;
  places: ReturnType<typeof useExplorePlaces>;
  selectedTransport: TransportItem | null;
}) {
  const weatherByPoi = usePinWeather(points, tripId, dayWeatherCards);
  // 고른 표시가 담은 곳이 되어 지도에서 빠지면 카드도 닫는다.
  if (places.feature && isPlannedFeature(savedFeatures, places.feature)) places.closeFeature();
  const savedMarkers = useMemo(
    () =>
      new Set(
        places.items
          .filter((item) => isPlannedFeature(savedFeatures, item))
          .map((item) => 'feature:' + item.feature_id),
      ),
    [places.items, savedFeatures],
  );
  const activeFeatureId = places.feature ? 'feature:' + places.feature.feature_id : null;
  const fuelPins = useMemo(() => {
    const pins = new Map<string, ReturnType<typeof fuelPinProps>>();
    for (const result of transport?.results ?? []) {
      if (result.status !== 'ok' || result.layer !== 'fuel_station') continue;
      for (const item of result.items) {
        if (item.layer === 'fuel_station' && item.coord)
          pins.set(transportMarkerId(item.layer, item.feature_id), fuelPinProps(item));
      }
    }
    return pins;
  }, [transport?.results]);
  const markers = useMemo<PlatformMarkerItem[]>(
    () => [
      // 주변 장소 이름은 카드에서만 보인다. 묶음 개수와 마커의 접근성 이름은 유지한다.
      ...places.markers
        .filter((marker) => !savedMarkers.has(marker.id))
        .map((marker) => {
          if (!marker.id.startsWith('feature:')) return marker;
          const selected = marker.id === activeFeatureId;
          return {
            ...marker,
            ariaLabel: marker.ariaLabel ?? marker.label,
            label: undefined,
            selected,
            zIndex: selected ? 4 : 0,
          };
        }),
      ...(transport?.markers ?? []).map((m) => ({
        ...m,
        ...fuelPins.get(m.id),
        compact: !fuelPins.has(m.id),
        zIndex: 1,
        selected:
          selectedTransport != null &&
          m.id === transportMarkerId(selectedTransport.layer, selectedTransport.feature_id),
      })),
      ...points.map((p) => {
        const selected = p.poiId === selectedPoiId;
        const ordinal = ordinals?.get(p.poiId);
        return {
          id: tripPoiMarkerId(p.poiId),
          coordinate: [p.lon, p.lat] as [number, number],
          color: p.color,
          labelColor: p.labelColor,
          ordinal,
          label: p.title,
          icon: p.icon,
          weather: weatherByPoi.get(p.poiId) ?? null,
          ariaLabel: ordinal ? p.title + ', ' + p.dayIndex + '일차 ' + ordinal + '번째' : p.title,
          selected,
          // 여행 장소가 교통 마커 위, 그중 고른 장소가 위.
          zIndex: selected ? 3 : 2,
        };
      }),
    ],
    [
      places.markers,
      activeFeatureId,
      savedMarkers,
      transport?.markers,
      fuelPins,
      points,
      selectedPoiId,
      selectedTransport,
      weatherByPoi,
      ordinals,
    ],
  );

  return markers;
}
function TripMapSearch({
  fullscreen,
  search,
  onSearch,
  viewport,
  choose,
  item,
  tripId,
  onClose,
}: Pick<TripMapPanelProps, 'fullscreen' | 'search' | 'onSearch' | 'tripId'> & {
  viewport: MapCamera | null;
  choose: (row: PlaceSearchResult, term: string) => void;
  item: FeatureSummary | null;
  onClose: () => void;
}) {
  const { ink } = usePalette();
  return (
    <>
      {fullscreen && (
        <Pressable
          accessibilityRole="button"
          onPress={() => onSearch?.({})}
          style={{ top: spacing[16] + spacing[2], minHeight: 56 }}
          className="absolute left-2 right-2 flex-row items-center gap-3 rounded-full bg-canvas px-4 shadow-md active:bg-surface-strong"
        >
          <Search size={24} color={ink} />
          <Text className="text-base text-muted">장소·주소 검색</Text>
        </Pressable>
      )}
      {search && (
        <ExploreSearch
          bbox={viewport ? exploreBbox(viewport) : null}
          initialTerm={search.term}
          close={() => onSearch?.(null)}
          choose={choose}
        />
      )}
      {item && <ExploreCard key={item.feature_id} tripId={tripId} item={item} onClose={onClose} />}
    </>
  );
}

export function TripTransportStatus({ transport }: { transport: TripTransportState }) {
  if (!transport.visible) return null;
  const lines = TRANSPORT_LAYER_META.filter((meta) => transport.enabled.has(meta.layer)).flatMap(
    (meta) => {
      const status = transportMapStatus({
        meta,
        layerStatus: transport.status?.layers.find((s) => s.layer === meta.layer),
        result: transport.results.find((r) => r.layer === meta.layer),
        nearMode: true,
        zoom: null,
        loading: transport.loading,
        radiusM: transport.radiusM,
        receivedAt: transport.receivedAt,
        nowMs: transport.nowMs,
      });
      return status ? [{ ...meta, ...status }] : [];
    },
  );
  if (lines.length === 0) return null;
  return (
    <View testID="trip-transport-status" className="pt-1.5" style={{ pointerEvents: 'none' }}>
      {lines.map((line) => (
        <Text
          key={line.layer}
          className="self-start rounded-pv-label bg-canvas px-3 py-1 text-xs font-pinvi-semibold text-ink"
        >
          {line.compact ? line.text : line.label + ' · ' + line.text}
        </Text>
      ))}
    </View>
  );
}

function usePinWeather(
  points: TripMapPoint[],
  tripId: string | null,
  dayWeatherCards: TripMapPanelProps['dayWeatherCards'],
) {
  // 마커 이름 옆 현재 날씨 — 새 요청 없이 이미 받은 카드에서(웹 `usePlaceWeather`와 같은 판정). 모르면 null.
  const peekWeather = usePoiWeatherPeekAll();
  const now = useMinuteNow();
  return useMemo(() => {
    const result = new Map<string, { condition: WeatherConditionKind; night: boolean }>();
    if (now === 0) return result;
    for (const p of points) {
      const weather = placeCurrentWeather(
        tripId ? peekWeather(tripId, p.poiId) : null,
        dayWeatherCards?.[p.poiId] ?? null,
        now,
      );
      if (weather) result.set(p.poiId, { condition: weather.condition, night: weather.night });
    }
    return result;
  }, [points, tripId, peekWeather, dayWeatherCards, now]);
}

function firstCamera(
  points: TripMapPoint[],
  selectedPoiId: string | null,
  size: { width: number; height: number },
  padding: CameraPadding,
): CameraTarget {
  const focused = points.find((p) => p.poiId === selectedPoiId);
  if (focused) return { center: [focused.lon, focused.lat], zoom: FOCUS_ZOOM };
  return fitCameraToPoints(points, size, padding, { maxZoom: FIT_MAX_ZOOM }) ?? KOREA_VIEW;
}

function TripOverlays({
  fullscreen,
  transport,
  places,
  tripId,
  selectedTransport,
  onClose,
  onPlaceClosed,
}: {
  fullscreen?: boolean;
  transport: TripTransportState | null;
  places: ReturnType<typeof useExplorePlaces>;
  tripId: string | null;
  selectedTransport: TransportItem | null;
  onClose: () => void;
  onPlaceClosed: () => void;
}) {
  return (
    <>
      {transport && (transport.visible || tripId) ? (
        <View
          className="absolute left-3 right-3"
          style={{ top: fullscreen ? 128 + 4 : 12, pointerEvents: 'box-none' }}
        >
          <TransportChips state={transport} places={tripId ? places : undefined} />
          <TripTransportStatus transport={transport} />
        </View>
      ) : null}

      <View
        className="absolute bottom-3 left-3 right-3 gap-2"
        style={{ maxHeight: '90%', pointerEvents: 'box-none' }}
      >
        <ExploreSelection places={places} tripId={tripId} onClosed={onPlaceClosed} />
        {selectedTransport && transport ? (
          <TransportItemCard
            item={selectedTransport}
            state={transport}
            key={transportMarkerId(selectedTransport.layer, selectedTransport.feature_id)}
            onClose={onClose}
          />
        ) : null}
      </View>
    </>
  );
}

function searchFeature(row: PlaceSearchResult): FeatureSummary | null {
  if (!row.feature_id) return null;
  const style = searchMarkerStyle(row);
  return {
    feature_id: row.feature_id,
    kind: row.kind ?? 'place',
    name: row.name,
    coord: row.coord,
    category: row.category,
    category_label: row.category_label,
    route: row.route,
    marker_color: style.color,
    marker_icon: style.icon,
  };
}
