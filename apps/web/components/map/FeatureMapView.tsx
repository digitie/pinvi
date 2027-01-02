'use client';

import { publicErrorText } from '@/lib/errorText';
import { apiClient } from '@/lib/api';
import { featureApi, weatherApi } from '@pinvi/api-client';
import type {
  FeaturesInBoundsResponse,
  PlaceSearchResult,
  TransportLayer,
  WeatherMarkersInBoundsResponse,
} from '@pinvi/schemas';
import { useShelters } from '@/lib/mobility';
import { Marker as ShelterMarker } from './vworldPrimitives';
import { MobilityPanel, MobilitySearch } from './MobilitySearch';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { ShellProfile } from '@/components/app/ShellProfile';
import { FeatureDetailModalController } from '@/components/map/FeatureDetailModalController';
import { FeaturePopupCard } from '@/components/map/FeaturePopupCard';
import { FeatureRequestDialog } from '@/components/map/FeatureRequestDialog';
import { ExploreFeatureMarker } from '@/components/map/ExploreFeatureMarker';
import { MyLocationControl } from '@/components/map/MyLocationControl';
import { MapSearchBox } from '@/components/map/MapSearchBox';
import { TransportDetailDialog } from '@/components/map/TransportDetailDialog';
import { MapFeaturesError } from '@/components/map/MapFeaturesError';
import { partialFeaturesMessage } from '@/lib/partialFeatures';
import { MapChipStatusLine, MapFilterChips } from '@/components/map/MapFilterChips';
import { MapLayerStatusCard } from '@/components/map/MapLayerStatusCard';
import { TransportMarkerLegend, TransportMarkers } from '@/components/map/TransportMarkers';
import {
  ClusterLayer,
  MapContextMenu,
  MapLoadingSkeleton,
  Popup,
  UserLocationMarker,
  VWorldMap,
  WeatherMarker,
  type MapLibreEvent,
  type MapLibreMap,
  type MapMouseEvent,
} from '@/components/map/vworldPrimitives';
import { useMapBasemap } from '@kor-travel/ui/map-engine';
import { isAbortError } from '@/lib/abort';
import {
  ClientClusterBubble,
  ServerClusterBubbleLayer,
  type ServerClusterBubblePoint,
} from '@/components/map/ServerClusterBubble';
import { MapMarkerSkipLink, MapMarkerSkipTarget } from '@/components/map/MapMarkerKeyboard';
import { useClusterZoomAnnouncement } from '@/lib/useClusterZoomAnnouncement';
import {
  MARKER_CLUSTER_MAX_ZOOM,
  markerClusterZoom,
  revealIndividualMarkers,
} from '@/lib/mapMarkerZoom';
import { copyText } from '@kor-travel/ui/share-text';
import {
  explorePointFromFeature,
  explorePointFromSearch,
  splitServerClusters,
  splitUnclustered,
  toExplorePoints,
  type ExploreMapPoint,
} from '@/lib/exploreMapPoints';
import {
  exploreFilterQueryKey,
  explorePointMatchesQuery,
  type ExploreCategoryGroup,
  type ExploreFilterQuery,
  type ExploreKindFilter,
} from '@/lib/exploreKindFilters';
import { MIN_WEATHER_MARKER_ZOOM } from '@pinvi/domain';
import { boundsToBbox, clampZoom } from '@/lib/featureBounds';
import { webLocationAdapter } from '@/lib/locationAdapter';
import { getLocationConsentState } from '@/lib/locationConsent';
import { EXPLORE_MARKER_SIZE, MARKER_Z_BASE, markerZIndex } from '@/lib/markerStacking';
import { overlappingLabelIds } from '@/lib/markerLabelOverlap';
import { viewportSearchBias } from '@/lib/searchBias';
import { bindMarkerTap } from '@/lib/markerTap';
import { usePopupClearOfOverlays } from '@/lib/popupClearance';
import { useFeatureWeather } from '@/lib/useFeatureWeather';
import { HeritageZoneLayer } from '@/components/map/HeritageZoneLayer';
import { MapTrailChip, MapTrailLayers } from '@/components/map/MapTrail';
import { HeadingCone } from '@/components/sky/Heading';
import { SkyView } from '@/components/sky/SkyView';
import { SkyProvider, useSky } from '@/components/sky/SkyContext';
import { focusAfterClose } from '@/lib/focusAfterClose';
import { noteUserMapMove } from '@/lib/heritageZones';
import { moveMap, rememberGoal } from '@/lib/mapDestination';
import { mapSession } from '@/lib/mapSession';
import { useHoldWhileOpen, useMapBack } from '@/lib/useMapBack';
import { useTrailOwners } from '@/lib/useMapTrail';
import { EscapeBackLayer } from '@/lib/EscapeBackLayer';
import { usePlacePicker } from '@/components/map/usePlacePicker';
import { useExploreFilterChips, useRestoreRecommendations } from '@/lib/useExploreFilterChips';
import { useFeatureDetailCard } from '@/lib/useFeatureDetailCard';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';
import { revealFocusedMarker } from '@/lib/mapFitPadding';
import { useRevealFromDetail } from '@/lib/useRevealFromDetail';
import { stationFeature } from '@/lib/stationFeature';
import { useStationTrail } from '@/lib/useStationTrail';
import { useTransportLayers, type TransportDetailTarget } from '@/lib/useTransportLayers';
import { toWeatherPoints, type WeatherMapPoint } from '@/lib/weatherMapPoints';
import { providerLabel } from '@/lib/weatherProviderLabels';
import {
  coarseCoordText,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  exploreSelectionAtZoom,
  isRestAreaCategory,
  isStationCategory,
  resolveMapCenter,
  shouldAutoLocate,
  transportZoomInText,
  type AutoCenterSkipReason,
  type LocationConsentState,
  type LocationPermissionState,
  isZoomGatedCategory,
} from '@pinvi/domain';

const DEFAULT_CENTER: [number, number] = [...DEFAULT_MAP_CENTER] as [number, number];
const DEFAULT_ZOOM = DEFAULT_MAP_ZOOM;
/** "지도 표식 건너뛰기" 도착점 id. */
const MARKER_SKIP_TARGET_ID = 'feature-map-marker-skip-target';
/** 자동 센터링 결정이 늦어도 지도가 빈 채로 남지 않도록 in-bounds 조회를 여는 상한. */
const AUTO_CENTER_TIMEOUT_MS = 2_000;

const DEBOUNCE_MS = 250;
const VIEWPORT_CACHE_MAX = 32;
const VIEWPORT_CACHE_TTL_MS = 60_000;
type MapPoint = ExploreMapPoint;

/** T-368 — feature가 아니라 `kor-travel-weather`의 location을 직접 노출한다. */
/** 지도 재생성/언마운트 시 동일 이벤트 핸들러를 해제한다. */
function bindUserInteraction(
  map: MapLibreMap,
  listener: (event?: { originalEvent?: unknown }) => void,
) {
  const events = ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const;
  const unbindTap = bindMarkerTap(map);
  for (const event of events) map.on(event, listener);
  return () => {
    unbindTap();
    for (const event of events) map.off(event, listener);
  };
}

interface ContextMenuState {
  x: number;
  y: number;
  lon: number;
  lat: number;
}

type ViewportCacheEntry<T> = {
  data: T;
  cachedAt: number;
};

function rememberViewport<T>(cache: Map<string, ViewportCacheEntry<T>>, key: string, data: T) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, { data, cachedAt: Date.now() });
  while (cache.size > VIEWPORT_CACHE_MAX) {
    const first = cache.keys().next().value;
    if (first == null) break;
    cache.delete(first);
  }
}

function cachedViewport<T>(cache: Map<string, ViewportCacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > VIEWPORT_CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

export interface FeatureMapViewProps {
  apiKey?: string;
  className?: string;
  initialCenter?: [number, number];
  initialZoom?: number;
  /** 딥링크(`?suggest=lon,lat`)로 장소 제안 다이얼로그를 특정 좌표에 미리 연다. */
  initialSuggestCoord?: { lon: number; lat: number } | null;
}

export function FeatureMapView(props: Parameters<typeof useFeatureMapViewModel>[0]) {
  return (
    <SkyProvider>
      <FeatureMapScreen {...props} />
    </SkyProvider>
  );
}

function FeatureMapScreen(...args: Parameters<typeof useFeatureMapViewModel>) {
  const viewModel = useFeatureMapViewModel(...args);
  if (viewModel.renderBranch === 'render0') return <FeatureMapViewView0 viewModel={viewModel} />;
  return null;
}

function useMobilitySelection(visible: boolean, otherSelections: readonly unknown[]) {
  const [shelterBounds, setShelterBounds] = useState<string | null>(null);
  const shelters = useShelters(visible, shelterBounds);
  const [searchingMobility, setSearchingMobility] = useState(false);
  const otherSelection = otherSelections.some(Boolean);
  if (searchingMobility && (!visible || otherSelection)) setSearchingMobility(false);
  if (shelters.detail && otherSelection) shelters.select(null);
  return { shelters, setShelterBounds, searchingMobility, setSearchingMobility };
}

function useFeatureMapViewModel({
  apiKey = '',
  className,
  initialCenter = DEFAULT_CENTER,
  initialZoom = DEFAULT_ZOOM,
  initialSuggestCoord = null,
}: FeatureMapViewProps) {
  const mapRef = useRef<MapLibreMap | null>(null);
  const interactionCleanup = useRef<(() => void) | null>(null);
  // 장소 검색 지역 편향 — 탐색 지도는 지금 화면 범위(2026-11-02 결정).
  const getSearchBias = useCallback(
    () => (mapRef.current ? viewportSearchBias(mapRef.current.getBounds()) : null),
    [],
  );
  const latestRequest = useRef(0);
  // 묶음 확대 뒤 포커스(지도 캔버스)·알림(보이는 지점·묶음) — 여행 지도와 같은 훅(#860).
  const {
    announcement: zoomAnnouncement,
    beginZoom: beginClusterZoom,
    requestToken: clusterZoomToken,
    settle: settleClusterZoom,
    cancel: cancelClusterZoom,
    clear: clearClusterZoom,
  } = useClusterZoomAnnouncement();
  const inBoundsAbort = useRef<AbortController | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewportCache = useRef<Map<string, ViewportCacheEntry<FeaturesInBoundsResponse>>>(
    new Map(),
  );
  // T-368 — weather marker는 완전히 별도 경로(kor-travel-map을 거치지 않는다)라 자체
  // request/abort/cache를 갖는다. 실패해도 장소 마커(위)에 영향이 없어야 한다.
  const latestWeatherRequest = useRef(0);
  const weatherAbort = useRef<AbortController | null>(null);
  const weatherViewportCache = useRef<
    Map<string, ViewportCacheEntry<WeatherMarkersInBoundsResponse>>
  >(new Map());

  const [points, setPoints] = useState<MapPoint[]>([]);
  const [forestTruncated, setForestTruncated] = useState(false);
  // 마지막으로 조회한 확대 — 역·공항 칩 안내와 이름 겹침에 쓴다.
  const [mapZoom, setMapZoom] = useState<number | null>(null);
  const [weatherPoints, setWeatherPoints] = useState<WeatherMapPoint[]>([]);
  const [selectedWeatherMarker, setSelectedWeatherMarker] = useState<WeatherMapPoint | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<MapPoint | null>(null);
  // F5: feature 상세 풀스크린 모달(weather 제외). null이면 닫힘.
  // 칩을 바꿔 고른 장소가 지도에서 빠져도 상세가 열려 있는 동안은 표식을 남긴다.
  const [detailPlace, setDetailPlace] = useState<{
    featureId: string;
    point: MapPoint | null;
  } | null>(null);
  const detailFeatureId = detailPlace?.featureId ?? null;
  const stationTrail = useStationTrail(detailFeatureId);
  const mobileLayout = useMobileWebLayout();

  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [requestCoord, setRequestCoord] = useState<{ lon: number; lat: number } | null>(
    initialSuggestCoord,
  );
  const [notice, setNotice] = useState<string | null>(null);
  // ADR-076 — transport 레이어(주유소·휴게소·교통 돌발·공항). feature·weather와 별도 경로이고
  // 실패해도 장소 마커에 영향이 없다. 기능이 꺼져 있으면 컨트롤 자체가 보이지 않는다.
  const transport = useTransportLayers({ active: true });
  const { onViewportChange: transportViewportChange, openDetail: openTransportDetailRaw } =
    transport;

  // 카메라는 선언형이다. `VWorldMap`이 center/zoom prop 변화에 반응해 카메라를 옮기고, 사용자가
  // 조작 중이면 moveend까지 적용을 미룬다 — 자동 센터링이 사용자의 손을 가로채지 않는다.
  const [camera, setCamera] = useState<{ center: [number, number]; zoom: number }>({
    center: initialCenter,
    zoom: initialZoom,
    ...mapSession.camera,
  });
  const [returned] = useState(mapSession.camera != null);
  // 자동 센터링 판단 결과(관측용). CI e2e에는 VWorld 키가 없어 실제 카메라를 볼 수 없으므로
  // 결정 자체를 sr-only로 노출해야 검증된다.
  const [autoCenter, setAutoCenter] = useState<{
    resolved: boolean;
    source: 'device' | 'default';
    reason: AutoCenterSkipReason | 'located' | 'out-of-area' | 'locate-failed' | 'pending';
    consent: LocationConsentState;
    permission: LocationPermissionState | 'unknown';
  }>({
    resolved: false,
    source: 'default',
    reason: 'pending',
    consent: 'loading',
    permission: 'unknown',
  });
  // 결정 전에 사용자가 지도를 만졌는지 — 만졌으면 자동 센터링을 영구 취소한다.
  const userInteractedRef = useRef(false);
  // 자동 센터링이 끝나기 전에는 in-bounds 조회를 미룬다(진입 시 두 번 조회 방지).
  const autoCenterSettledRef = useRef(false);
  const pendingFetchRef = useRef<MapLibreMap | null>(null);

  const [viewportSource, setViewportSource] = useState<'cache' | 'network' | null>(null);

  // 분류 칩(2026-11-29 kind, 2026-12-01 장소 세부 분류 — OR). 상태·상태 줄은 여행 지도와 같은 훅이다 — 조회는
  // 실효 쿼리(`filterQueryRef`)로 하고, 칩이 실효 쿼리를 바꾸면 곧바로 다시 조회한다(같은 쿼리면 부르지 않는다).
  const {
    filters,
    queryRef: filterQueryRef,
    savedRecommendations,
    restoreRecommendations,
    chipStatus,
    dismissChipHint,
    showHint,
    toggleKind,
    toggleGroup,
    selectRecommendations,
    selectForest,
    forestLabel,
    selectAll,
    selectNone,
  } = useExploreFilterChips(mapZoom, forestTruncated);

  const { shelters, setShelterBounds, searchingMobility, setSearchingMobility } =
    useMobilitySelection(transport.visible, [
      selected,
      selectedWeatherMarker,
      detailFeatureId,
      transport.detail,
      requestCoord,
    ]);
  function openMobility(shelterId: string | null) {
    setSelected(null);
    setDetailPlace(null);
    setSelectedWeatherMarker(null);
    setContextMenu(null);
    transport.closeDetail();
    shelters.select(shelterId);
    setSearchingMobility(shelterId === null);
  }

  // 지도를 막지 않으므로 상세를 연 채 다른 것을 고를 수 있다. 상세는 한 번에 하나만 둔다.
  const { closeDetail: closeTransportDetail } = transport;
  const closeDetails = useCallback(() => {
    setDetailPlace(null);
    closeTransportDetail();
  }, [closeTransportDetail]);

  const fetchInBounds = useCallback(
    async (map: MapLibreMap) => {
      const zoom = clampZoom(map.getZoom());
      const bbox = boundsToBbox(map.getBounds(), zoom);
      setShelterBounds(bbox);
      setMapZoom(zoom);
      const query = filterQueryRef.current;
      const cacheKey = `${zoom}:${bbox}:${exploreFilterQueryKey(query)}`;
      const requestId = latestRequest.current + 1;
      latestRequest.current = requestId;
      // 묶음 확대 알림 세대 — 누르기 전에 떠난 조회는 확대 뒤 화면을 알리지 않는다.
      const zoomToken = clusterZoomToken(map);
      // 직전 in-flight 요청을 취소해 빠른 pan에서 superseded viewport 검색이 백엔드에
      // 쌓이지 않게 한다 (kor-travel-concierge #111 — abort 미전파 패턴 예방).
      inBoundsAbort.current?.abort();

      const selection = query.empty ? null : exploreSelectionAtZoom(query, zoom);
      if (!selection) {
        // 고른 것이 없거나 이 확대에서 모두 숨는다 — 조회하지 않고 비운다.
        setPoints([]);
        if (zoomToken) settleClusterZoom(zoomToken);
        setError(null);
        setLoading(false);
        return;
      }
      const { restAreaClusters, ...categories } = selection;

      const cached = cachedViewport(viewportCache.current, cacheKey);
      if (cached) {
        const cachedPoints = toExplorePoints(cached, restAreaClusters);
        setPoints(cachedPoints);
        setForestTruncated(!!cached.forest_truncated);
        if (zoomToken) settleClusterZoom(zoomToken);
        setError(null);
        setLoading(false);
        setViewportSource('cache');
        return;
      }

      const controller = new AbortController();
      inBoundsAbort.current = controller;
      setLoading(true);
      try {
        const data = await featureApi(apiClient).inBounds(
          {
            bbox,
            zoom,
            ...(query.recommendations?.length || zoom === 12 || zoom === 13 ? { limit: 2000 } : {}),
            ...(query.kinds.length > 0 ? { kinds: [...query.kinds] } : {}),
            ...(query.recommendations?.length ? { recommendations: query.recommendations } : {}),
            ...categories,
          },
          { signal: controller.signal },
        );
        if (requestId !== latestRequest.current) return;
        // 빠진 출처가 있으면 기억하지 않아 다시 볼 때 새로 묻는다.
        if (!data.degraded_sources?.length) rememberViewport(viewportCache.current, cacheKey, data);
        const nextPoints = toExplorePoints(data, restAreaClusters);
        setPoints(nextPoints);
        setForestTruncated(!!data.forest_truncated);
        if (zoomToken) settleClusterZoom(zoomToken);
        setError(partialFeaturesMessage(data));
        setViewportSource('network');
      } catch (err) {
        if (isAbortError(err) || requestId !== latestRequest.current) return;
        // 실패 — 기다리던 확대 알림을 지워 나중의 보통 이동이 "확대됨"을 알리지 않게 한다.
        cancelClusterZoom(zoomToken);
        setError(publicErrorText(err, '지도 데이터를 불러오지 못했습니다.'));
      } finally {
        setLoading((current) => (requestId === latestRequest.current ? false : current));
      }
    },
    [cancelClusterZoom, clusterZoomToken, filterQueryRef, setShelterBounds, settleClusterZoom],
  );

  /**
   * T-368 — weather marker 전용 조회. `kor-travel-map`을 전혀 거치지 않는다(완전 분리,
   * T-363과 같은 원칙). 실패해도 조용히 무시한다 — 장소 마커가 지도의 핵심 기능이고,
   * weather marker 하나 실패했다고 그 위에 에러 배너를 겹쳐 띄우지 않는다.
   */
  const fetchWeatherMarkers = useCallback(async (map: MapLibreMap) => {
    // request-id 발급 + 이전 요청 abort를 zoom 게이트보다 먼저 한다 — 그렇지 않으면
    // "zoom 10에서 조회 시작 → 응답 대기 중 zoom 6으로 축소"할 때 조기 반환 분기가
    // latestWeatherRequest를 건드리지 않아, 뒤늦게 도착한 zoom-10 응답이 stale-check를
    // 통과해 방금 비운 목록을 다시 채워버린다(줌아웃 숨김이 깨짐).
    const requestId = latestWeatherRequest.current + 1;
    latestWeatherRequest.current = requestId;
    weatherAbort.current?.abort();

    const zoom = clampZoom(map.getZoom());
    if (zoom < MIN_WEATHER_MARKER_ZOOM) {
      setWeatherPoints([]);
      return;
    }
    const bbox = boundsToBbox(map.getBounds(), zoom);
    const cacheKey = `${zoom}:${bbox}`;

    const cached = cachedViewport(weatherViewportCache.current, cacheKey);
    if (cached) {
      setWeatherPoints(toWeatherPoints(cached));
      return;
    }

    const controller = new AbortController();
    weatherAbort.current = controller;
    try {
      const data = await weatherApi(apiClient).markersInBounds(
        { bbox, zoom },
        { signal: controller.signal },
      );
      if (requestId !== latestWeatherRequest.current) return;
      rememberViewport(weatherViewportCache.current, cacheKey, data);
      setWeatherPoints(toWeatherPoints(data));
    } catch (err) {
      if (isAbortError(err) || requestId !== latestWeatherRequest.current) return;
      // 조용히 무시(위 docstring). 장소 마커 error 배너와 공유하지 않는다.
    }
  }, []);

  const scheduleFetch = useCallback(
    (map: MapLibreMap) => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      const scheduledAt = latestRequest.current;
      debounceTimer.current = setTimeout(() => {
        // 칩 확대가 끝난 직후 같은 범위를 바로 조회했다면 그 요청을 취소하고 반복하지 않는다.
        if (latestRequest.current === scheduledAt) void fetchInBounds(map);
        void fetchWeatherMarkers(map);
      }, DEBOUNCE_MS);
      transportViewportChange(map);
    },
    [fetchInBounds, fetchWeatherMarkers, transportViewportChange],
  );

  useEffect(() => {
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      interactionCleanup.current?.();
      inBoundsAbort.current?.abort();
      weatherAbort.current?.abort();
    };
  }, []);

  // MapLibre는 프로그램 카메라 이동(`easeTo`/`flyTo`/`jumpTo`)에서도 zoomstart/rotatestart/pitchstart를
  // 발화한다. 사용자 제스처만 걸러내려면 원본 DOM 이벤트가 실린 경우만 세야 한다.
  const markUserInteracted = useCallback((event?: { originalEvent?: unknown }) => {
    if (event && event.originalEvent == null) return;
    noteUserMapMove();
    userInteractedRef.current = true;
  }, []);

  const handleMapLoad = useCallback(
    (map: MapLibreMap) => {
      mapRef.current = map;
      // `VWorldMap`은 moveend/zoomend만 노출한다. 자동 센터링을 취소해야 하는 것은 "사용자가
      // 직접 만졌는가"이므로 시작 이벤트를 직접 바인딩하고, 핸들러가 `originalEvent` 유무로
      // 사용자 제스처와 프로그램 이동을 가른다(`dragstart`만 사용자 전용이다).
      interactionCleanup.current?.();
      interactionCleanup.current = bindUserInteraction(map, markUserInteracted);
      // 자동 센터링이 확정되기 전에 조회하면 곧바로 다른 viewport로 다시 조회하게 된다.
      if (autoCenterSettledRef.current) {
        void fetchInBounds(map);
        void fetchWeatherMarkers(map);
        transportViewportChange(map);
      } else {
        pendingFetchRef.current = map;
      }
    },
    [fetchInBounds, fetchWeatherMarkers, markUserInteracted, transportViewportChange],
  );

  /** 자동 센터링 결정이 끝났음을 알리고 보류된 in-bounds 조회를 연다. */
  const settleAutoCenter = useCallback(() => {
    if (autoCenterSettledRef.current) return;
    autoCenterSettledRef.current = true;
    const map = pendingFetchRef.current;
    pendingFetchRef.current = null;
    if (map) {
      void fetchInBounds(map);
      void fetchWeatherMarkers(map);
      transportViewportChange(map);
    }
  }, [fetchInBounds, fetchWeatherMarkers, transportViewportChange]);

  // transport 상세를 열면 feature·weather 팝업을 닫는다(팝업이 동시에 둘 뜨지 않게).
  const openTransportDetail = useCallback(
    (target: TransportDetailTarget) => {
      setSelected(null);
      setSelectedWeatherMarker(null);
      setDetailPlace(null);
      openTransportDetailRaw(target);
    },
    [openTransportDetailRaw],
  );

  const handleViewportChange = useCallback(
    (event: MapLibreEvent) => {
      // 지도를 움직이면 보이는 안내를 내린다(낭독기 전용 알림은 남긴다).
      dismissChipHint();
      const map = event.target as MapLibreMap;
      if (autoCenterSettledRef.current || userInteractedRef.current) {
        const { lng, lat } = map.getCenter();
        mapSession.camera = { center: [lng, lat], zoom: map.getZoom() };
      }
      scheduleFetch(map);
    },
    [dismissChipHint, scheduleFetch],
  );

  /** 칩이 실효 쿼리를 바꿨다(`useExploreFilterChips`) — popup을 정리하고 곧바로 다시 조회한다. */
  const handleFilterQueryChange = useCallback(
    (query: ExploreFilterQuery | null) => {
      if (query == null) return;
      clearClusterZoom();
      setPoints([]);
      // 칩으로 걸러진 **지도 마커에서 고른** 장소의 popup은 닫는다 — 지도에 없는 장소의 말풍선이 남지 않게. 검색으로
      // 고른 장소는 칩(지도 레이어 필터)과 상관없으므로 남긴다. '전체'로 바꾼 경우는 닫는 근거가 아니다.
      setSelected((current) =>
        current?.source === 'layer' && !explorePointMatchesQuery(current, query) ? null : current,
      );
      // 디바운스 없이 바로 다시 조회한다 — 칩은 한 번 누르는 동작이다. 자동 센터링이 끝나기 전이면 보류된
      // 첫 조회가 새 값을 읽는다.
      const map = mapRef.current;
      if (map && autoCenterSettledRef.current) void fetchInBounds(map);
    },
    [clearClusterZoom, fetchInBounds],
  );
  useRestoreRecommendations(restoreRecommendations, handleFilterQueryChange);
  const toggleKindFilter = useCallback(
    (kind: ExploreKindFilter) => handleFilterQueryChange(toggleKind(kind)),
    [handleFilterQueryChange, toggleKind],
  );
  // 낮은 확대라 보이지 않는 교통 칩을 켤 때만 확대하라고 잠깐 알린다(역·공항 칩과 같은 규칙).
  const { enabled: enabledLayers, toggle: toggleTransport } = transport;
  const toggleLayer = useCallback(
    (layer: TransportLayer) => {
      const zoomIn =
        !enabledLayers.has(layer) && mapZoom != null ? transportZoomInText(layer, mapZoom) : null;
      toggleTransport(layer);
      if (zoomIn) showHint(zoomIn);
    },
    [enabledLayers, mapZoom, showHint, toggleTransport],
  );
  const selectAllPlaces = useCallback(
    () => handleFilterQueryChange(selectAll()),
    [handleFilterQueryChange, selectAll],
  );
  const selectNoPlaces = useCallback(
    () => handleFilterQueryChange(selectNone()),
    [handleFilterQueryChange, selectNone],
  );

  const handleContextMenu = useCallback((event: MapMouseEvent) => {
    setContextMenu({
      x: event.originalEvent.clientX,
      y: event.originalEvent.clientY,
      lon: event.lngLat.lng,
      lat: event.lngLat.lat,
    });
  }, []);

  // 선택된 feature가 바뀐 순간을 렌더 중에 잡아 detail/weather를 그 자리에서 리셋한다
  // (react-hooks/set-state-in-effect: effect 안 동기 setState 금지 — 공식 "Adjusting state
  // when a prop changes" 패턴). 실제 fetch는 아래 effect에서 비동기로만 수행한다.
  const selectedFeatureId = selected?.featureId ?? null;
  // 선택된 feature 의 상세·날씨를 **따로** 로드한다 — 상세(~0.1 s)가 느린 날씨(최대 4 s)를 기다리지
  // 않게. 선택이 바뀌면 직전 요청을 **취소**한다(느린 날씨 응답이 브라우저 연결을 붙잡아 다른 요청을
  // 줄 세우지 않게). 실패는 팝업 제목만으로 degrade.
  const {
    card: detail,
    loading: detailLoading,
    error: detailError,
  } = useFeatureDetailCard(detailFeatureId ? null : selectedFeatureId);
  const weather = useFeatureWeather(
    detailFeatureId ? null : selectedFeatureId,
    selected ? { lon: selected.lngLat[0], lat: selected.lngLat[1] } : null,
  );

  // "내 위치" 버튼 — 여행 지도와 같은 따라가기 모드(누르면 이동·따라가기, 손으로 끌면 해제, 다시 누르면 복귀).
  // 동의는 버튼을 누를 때마다 서버에서 다시 확인한다(위치정보법 제16조, `useMyLocationControl`).
  const getMap = useCallback(() => mapRef.current, []);
  const markMoved = useCallback(() => {
    userInteractedRef.current = true;
  }, []);
  const { trail, myLocation, beginMarkerMove } = useMapBack(getMap, markMoved);
  const { leave, enter } = trail;
  // 사용자가 고른 이동(검색 선택·묶음 펼치기·"여기서 주변 보기")은 옮기기 직전에 알려 따라가기를 끈다 — 그러지
  // 않으면 다음 위치 갱신이 지도를 내 위치로 되돌려 고른 장소가 사라진다(2026-11-28 "dmz 자생" 보고).
  const { notifyUserMove } = myLocation;
  // 지도에 찍는 내 위치. 따라가기 중이면 그 위치, 아니면 자동 센터링이 잡은 위치다. 보는 방향 단추도 이것을 본다.
  const shownLocation = myLocation.position ?? userLocation;

  const flyTo = useCallback((lon: number, lat: number, zoom?: number) => {
    const map = mapRef.current;
    if (map) moveMap(map, 'flyTo', { center: [lon, lat], ...(zoom != null ? { zoom } : {}) });
  }, []);

  // 처음 자리 잡기도 도착할 자리를 적어 둔다. 그 사이에 연 장소를 닫으면 지나가던 자리로 가지 않게.
  useEffect(() => {
    if (mapRef.current) rememberGoal(mapRef.current, () => camera);
  }, [camera]);
  useTrailOwners(
    trail,
    selected != null || selectedWeatherMarker != null,
    detailPlace != null || transport.detail != null || shelters.detail != null,
  );
  useHoldWhileOpen(myLocation.holdWhileLocating, [
    selected?.id,
    selectedWeatherMarker?.id,
    detailFeatureId,
    transport.selectedId,
    shelters.detail?.id,
    contextMenu && 'menu',
  ]);
  const toggleGroupFilter = useCallback(
    (group: ExploreCategoryGroup) =>
      handleFilterQueryChange(
        toggleGroup(group, () =>
          revealIndividualMarkers(
            mapRef.current,
            beginMarkerMove,
            isRestAreaCategory(group) ? points : undefined,
          ),
        ),
      ),
    [handleFilterQueryChange, toggleGroup, beginMarkerMove, points],
  );

  /**
   * 묶음 거품(서버 묶음·장소·날씨 클라이언트 묶음 — 합친 거품이면 풀림 줌과 함께) → 따라가기를 끄고 그 자리로 확대. 누른 거품은
   * 사라지므로 포커스는 지도 캔버스로, 새 데이터가 오면 표시 결과를 알린다(#860).
   */
  const zoomIntoCluster = useCallback(
    (lngLat: [number, number], expansionZoom: number | null) => {
      const map = mapRef.current;
      if (!map) return;
      beginMarkerMove();
      leave();
      const zoom = markerClusterZoom(map.getZoom(), expansionZoom);
      moveMap(map, 'flyTo', beginClusterZoom(map, lngLat, zoom));
    },
    [beginClusterZoom, beginMarkerMove, leave],
  );

  const handlePointClick = useCallback(
    (point: MapPoint) => {
      if (point.kind === 'cluster') {
        zoomIntoCluster(point.lngLat, null);
        return;
      }
      closeDetails();
      setSelected(point);
      // feature/weather marker 팝업은 동시에 두 개가 뜨면 안 된다(T-368).
      setSelectedWeatherMarker(null);
      // 모바일도 작은 미리보기 팝업이 먼저다 — 상세 시트는 팝업의 "상세보기"로 연다(ADR-056 개정, 2026-11-30).
    },
    [closeDetails, zoomIntoCluster],
  );

  // 검색 결과(feature/my_poi/address/kakao/naver)로 지도를 이동. feature source면 마커도 선택.
  const handleSearchSelect = useCallback(
    (result: PlaceSearchResult, reopen: () => void) => {
      userInteractedRef.current = true;
      closeDetails();
      const coord = result.coord;
      if (!coord) {
        // 위치를 만들지 않고 실제 feature 상세로 연결한다.
        if (result.feature_id) {
          setSelected(null);
          setSelectedWeatherMarker(null);
          setDetailPlace({ featureId: result.feature_id, point: null });
        }
        return;
      }
      const searchPoint = explorePointFromSearch(result);
      if (searchPoint) {
        setSelected(searchPoint);
      } else {
        // 외부/주소 결과는 feature 상세가 없으므로 선택 해제하고 이동만 한다.
        setSelected(null);
      }
      notifyUserMove();
      if (searchPoint) enter('popup', reopen);
      else leave({ to: { center: [coord.lon, coord.lat], zoom: 15 }, undo: reopen });
      flyTo(coord.lon, coord.lat, 15);
    },
    [closeDetails, enter, flyTo, leave, notifyUserMove],
  );

  /**
   * 진입 시 자동 센터링(T-325, `docs/architecture/user-location.md` §1 "지도 초기 중심점").
   *
   * 게이트 순서가 계약이다 — 권한이 `granted`가 **아니면 네트워크도 좌표 취득도 하지 않는다**.
   * 권한 조회는 프롬프트를 띄우지 않는 로컬 조회이므로, 이 순서 덕분에 권한 없는 사용자에게
   * 동의 조회 왕복조차 발생하지 않는다. 실제 좌표 취득은 동의까지 확인한 뒤에만 일어난다.
   *
   * 자동 경로는 **어떤 모달도 띄우지 않는다**. 동의가 없거나 확인되지 않으면 조용히 기본 중심점을
   * 유지하고, 사용자가 "내 위치" 버튼을 눌렀을 때만 동의 다이얼로그를 연다(다크 패턴 회피).
   */
  const settleAutoCenterLatest = useEffectEvent(settleAutoCenter);
  useEffect(() => {
    let alive = true;
    // 결정이 지연돼도 지도가 빈 채로 남지 않도록 조회를 여는 상한.
    const timeout = setTimeout(() => settleAutoCenterLatest(), AUTO_CENTER_TIMEOUT_MS);

    const finish = (
      next: Partial<Omit<typeof autoCenter, 'resolved'>> & {
        reason: (typeof autoCenter)['reason'];
      },
    ) => {
      if (!alive) return;
      setAutoCenter((prev) => ({ ...prev, ...next, resolved: true }));
      settleAutoCenterLatest();
    };

    void (async () => {
      const permission = (await webLocationAdapter.getPermissionState?.()) ?? 'prompt';
      if (!alive) return;

      const gateWithoutConsent = shouldAutoLocate({
        permission,
        consent: 'granted',
        gate: { alreadyResolved: false, userInteracted: userInteractedRef.current },
      });
      if (!gateWithoutConsent.proceed) {
        // 세션에 굳히지 않는다 — 권한은 동의보다 오히려 세션 중에 더 자주 바뀐다(브라우저 설정).
        finish({ reason: gateWithoutConsent.skipReason, permission });
        return;
      }

      // 동의는 **매번 서버에서 다시 확인한다**. 캐시된 'granted'를 믿으면 방금 철회한 사용자가
      // 지도로 돌아왔을 때 좌표를 취득하게 된다(위치정보법 제16조 — 철회 즉시 비활성).
      // 자동 경로는 세션당 1회이고 이미 권한 게이트 뒤이므로 왕복 비용도 문제가 되지 않는다.
      const consent = await getLocationConsentState({ force: true });
      if (!alive) return;

      const gate = shouldAutoLocate({
        permission,
        consent,
        gate: { alreadyResolved: false, userInteracted: userInteractedRef.current },
      });
      if (!gate.proceed) {
        // 동의 실패는 세션에 굳히지 않는다 — 사용자가 버튼으로 동의하면 다음 진입에서 바로 걸린다.
        finish({ reason: gate.skipReason, permission, consent });
        return;
      }

      // 같은 세션에서 이미 측위했다면 재측위하지 않는다(§1 "세션당 1회").
      // 이 분기는 **권한·동의를 모두 통과한 뒤**에만 닿는다 — 캐시가 게이트를 우회하면 안 된다.
      if (mapSession.autoCenter?.done) {
        const cachedCoord = mapSession.autoCenter.coord;
        if (cachedCoord && !userInteractedRef.current) {
          const outcome = resolveMapCenter({ deviceCoord: cachedCoord });
          if (outcome.source === 'device') {
            if (!returned) setCamera({ center: outcome.center, zoom: outcome.zoom });
            setUserLocation(outcome.center);
          }
        }
        finish({
          reason: 'already-resolved',
          source: cachedCoord ? 'device' : 'default',
          permission,
          consent,
        });
        return;
      }

      try {
        // 자동 경로는 낮은 정확도 + 캐시 허용(시군구 수준이면 충분, 배터리·프라이버시 최소수집).
        const loc = await webLocationAdapter.getCurrentPosition({
          high_accuracy: false,
          max_age_ms: 300_000,
        });
        if (!alive) return;
        const outcome = resolveMapCenter({ deviceCoord: loc.coord });
        // 국내 좌표만 캐시한다 — 국외 좌표를 캐시하면 재진입 때 안내 없이 조용히 넘어간다.
        mapSession.autoCenter = {
          done: true,
          coord: outcome.source === 'device' ? loc.coord : null,
        };
        if (outcome.source === 'device') {
          if (!userInteractedRef.current && !returned) {
            setCamera({ center: outcome.center, zoom: outcome.zoom });
          }
          setUserLocation([loc.coord.lon, loc.coord.lat]);
          finish({ reason: 'located', source: 'device', permission, consent });
          return;
        }
        // 국내 범위 밖이면 센터링도 마커도 하지 않고 이유만 알린다(ADR-018).
        showHint('현재 위치가 국내 서비스 범위 밖이라 기본 위치(서울)를 표시합니다.');
        finish({ reason: 'out-of-area', permission, consent });
      } catch {
        if (!alive) return;
        // 자동 경로는 재시도하지 않는다 — 5초 뒤 카메라를 빼앗는 편이 더 나쁘다. 버튼은 언제든 쓸 수 있다.
        mapSession.autoCenter = { done: true, coord: null };
        setNotice(
          '현재 위치를 확인하지 못해 기본 위치를 표시합니다. 내 위치 버튼으로 다시 시도할 수 있어요.',
        );
        finish({ reason: 'locate-failed', permission, consent });
      }
    })();

    return () => {
      alive = false;
      clearTimeout(timeout);
    };
    // 마운트 1회만 — `showHint`는 바뀌지 않는다. 의존성을 늘리면 재측위가 반복된다.
  }, [returned, showHint]);

  const copyCoord = useCallback(
    async (lat: number, lon: number) => {
      const text = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
      if (await copyText(text)) {
        setNotice(null);
        showHint(`좌표 복사됨: ${text}`);
      } else {
        // 복사하지 못하면 직접 옮겨 적을 수 있게 남겨 둔다.
        setNotice(`좌표: ${text}`);
      }
    },
    [showHint],
  );

  return {
    renderBranch: 'render0' as const,
    trail,
    beginMarkerMove,
    closeDetails,
    detailPlace,
    setDetailPlace,
    stationTrail,
    apiKey,
    autoCenter,
    camera,
    className,
    contextMenu,
    copyCoord,
    detail,
    detailError,
    detailFeatureId,
    detailLoading,
    error,
    fetchInBounds,
    flyTo,
    getMap,
    getSearchBias,
    handleContextMenu,
    handleMapLoad,
    handlePointClick,
    handleSearchSelect,
    zoomIntoCluster,
    zoomAnnouncement,
    handleViewportChange,
    viewportSource,
    loading,
    mapRef,
    myLocation,
    notifyUserMove,
    notice,
    openTransportDetail,
    openMobility,
    searchingMobility,
    setSearchingMobility,
    points,
    requestCoord,
    selected,
    selectedWeatherMarker,
    setContextMenu,
    showHint,
    setRequestCoord,
    setSelected,
    setSelectedWeatherMarker,
    transport,
    shelters,
    shownLocation,
    weather,
    weatherPoints,
    mobileLayout,
    filters,
    toggleLayer,
    toggleKindFilter,
    toggleGroupFilter,
    selectAllPlaces,
    selectNoPlaces,
    selectRecommendations,
    selectForest,
    forestLabel,
    handleFilterQueryChange,
    savedRecommendations,
    chipStatus,
    mapZoom,
  };
}

type FeatureMapViewView0Model = Extract<
  ReturnType<typeof useFeatureMapViewModel>,
  { renderBranch: 'render0' }
>;
/** 지도에서 강조할 장소. 상세를 열었으면 그 장소, 아니면 고른 장소다. */
function highlightedFeatureId({
  stationTrail,
  detailPlace,
  selected,
}: Pick<FeatureMapViewView0Model, 'stationTrail' | 'detailPlace' | 'selected'>) {
  return (stationTrail.current ?? detailPlace ?? selected)?.featureId;
}

/**
 * 이름을 숨길 표식. 여객선터미널은 묶음 층에 있지만 넓은 지도에 긴 이름이 놓여 역·공항과 함께 본다. 숲·산처럼 서버 묶음과
 * 섞여 하나씩 온 장소도 이름이 묶음을 덮지 않게 함께 본다.
 */
function useHiddenLabels(
  single: MapPoint[],
  clustered: MapPoint[],
  bubbles: ServerClusterBubblePoint[],
  zoom: number,
) {
  return useMemo(
    () =>
      overlappingLabelIds(
        [
          ...single,
          ...clustered.filter((point) => bubbles.length > 0 || isZoomGatedCategory(point.category)),
        ],
        zoom,
        bubbles,
      ),
    [single, clustered, bubbles, zoom],
  );
}

/** 보고 있는 역. 역 칩이 꺼졌거나 표식 목록에 없어도 그리고, 그 표식을 눌러 팝업만 열려 있는 동안에도 남긴다. */
function useViewedStation({
  points,
  stationTrail,
  detailPlace,
  selected,
}: Pick<
  FeatureMapViewView0Model,
  'points' | 'stationTrail' | 'detailPlace' | 'selected'
>): MapPoint | null {
  const station = stationTrail.current;
  const root = detailPlace ? detailPlace.point : selected;
  return useMemo(() => {
    if (!station) return isStationCategory(root?.category) ? root : null;
    const listed = points.find((point) => point.featureId === station.featureId);
    if (listed) return listed;
    const feature = stationFeature(station);
    return feature && explorePointFromFeature(feature);
  }, [points, root, station]);
}

/** T-368 — kor-travel-weather 직접 조회. feature와 완전히 분리된 별도 layer다. */
function ExploreWeatherMarkers({ viewModel }: { viewModel: FeatureMapViewView0Model }) {
  const {
    weatherPoints,
    selectedWeatherMarker,
    setSelectedWeatherMarker,
    zoomIntoCluster,
    closeDetails,
    setSelected,
  } = viewModel;
  return (
    <ClusterLayer
      points={weatherPoints}
      radius={36}
      maxZoom={MARKER_CLUSTER_MAX_ZOOM}
      renderCluster={(cluster, count, index) => (
        <ClientClusterBubble
          cluster={cluster}
          count={count}
          index={index}
          onZoomInto={zoomIntoCluster}
        />
      )}
      renderMarker={(point) => {
        const weatherPoint = point as WeatherMapPoint;
        const isSelected = weatherPoint.locationId === selectedWeatherMarker?.locationId;
        return (
          <WeatherMarker
            key={weatherPoint.id}
            lngLat={weatherPoint.lngLat}
            temperature={Math.round(weatherPoint.temperatureC)}
            condition={weatherPoint.condition}
            title={weatherPoint.title}
            selected={isSelected}
            zIndex={markerZIndex(isSelected)}
            ariaLabel={weatherPoint.title}
            simplifyAtZoom={isSelected ? 5 : 20}
            onClick={() => {
              closeDetails();
              setSelectedWeatherMarker(weatherPoint);
              // feature/weather marker 팝업은 동시에 두 개가 뜨면 안 된다(T-368).
              setSelected(null);
            }}
          />
        );
      }}
    />
  );
}

function FeatureMapViewView0({ viewModel }: { viewModel: FeatureMapViewView0Model }) {
  const {
    apiKey,
    camera,
    className,
    contextMenu,
    copyCoord,
    detailFeatureId,
    flyTo,
    handleContextMenu,
    handleMapLoad,
    handlePointClick,
    handleViewportChange,
    zoomIntoCluster,
    zoomAnnouncement,
    openTransportDetail,
    points,
    requestCoord,
    selected,
    selectedWeatherMarker,
    setContextMenu,
    showHint,
    setRequestCoord,
    setSelected,
    transport,
    shownLocation,
    notifyUserMove,
  } = viewModel;
  const skyOpen = useSky()?.target != null;
  // 상세가 열려 있으면 지도 위 팝업은 같은 장소의 중복 표시다.
  const detailOpen = detailFeatureId != null;
  // 지도 화면 상자 — 선택 popup이 피할 오버레이(`[data-map-overlay]`)를 이 안에서 찾는다.
  const [frameEl, setFrameEl] = useState<HTMLDivElement | null>(null);
  // 장소와 서버 묶음은 다른 층이다 — 장소는 장소끼리, 서버 묶음은 `ServerClusterBubbleLayer`가 장소 수 합으로 합친다.
  // 역·공항은 묶지 않으므로 장소 `ClusterLayer`에도 넣지 않는다.
  const viewedStation = useViewedStation(viewModel);
  const { featurePoints, clusteredPoints, singlePoints, serverClusterPoints } = useMemo(() => {
    const split = splitServerClusters(points);
    const { clustered, single } = splitUnclustered(split.features);
    return {
      featurePoints: split.features,
      clusteredPoints: clustered,
      // 보고 있는 역을 맨 앞에 두어 그 이름과 겹치는 다른 역의 이름을 숨긴다.
      singlePoints: viewedStation
        ? [viewedStation, ...single.filter((point) => point.id !== viewedStation.id)]
        : single,
      serverClusterPoints: split.clusters.map<ServerClusterBubblePoint>((point) => ({
        id: point.id as string,
        lngLat: point.lngLat,
        count: point.count ?? 0,
        restArea: point.restArea,
      })),
    };
  }, [points, viewedStation]);
  const hiddenLabels = useHiddenLabels(
    singlePoints,
    clusteredPoints,
    serverClusterPoints,
    viewModel.mapZoom ?? 0,
  );
  const basemap = useMapBasemap();
  const picker = usePlacePicker(featurePoints, (p) => p.title, handlePointClick, selected?.id);
  /** 고른 장소를 닫는다. 고르면서 옮긴 지도와 고르던 목록으로 돌아간다. */
  const closeSelected = () => {
    viewModel.trail.close();
    if (selected?.id != null) picker.closed(selected.id);
    setSelected(null);
    focusAfterClose(viewModel.getMap(), featureMarkerId(selected));
  };
  // 여행 지도 장소 마커와 같은 컴포넌트·모양(원 + 상자 없는 이름 라벨) — 소유자 요청 2026-11-17 "탐색지도의 마커도
  // 여행과 동일하게".
  const highlightedId = highlightedFeatureId(viewModel);
  const renderPlace = (point: MapPoint) => {
    const isSelected = point.featureId != null && point.featureId === highlightedId;
    return (
      <ExploreFeatureMarker
        key={point.id}
        point={point}
        selected={isSelected}
        onSelect={picker.choose}
        label={picker.label(point)}
        hideLabel={!isSelected && point.id != null && hiddenLabels.has(point.id)}
      />
    );
  };
  return (
    // 높이는 셸이 흘려보낸다 — 바깥 래퍼까지 flex 사슬을 이어야 `h-full`이 실제로 해소된다
    // (사슬이 끊기면 content 높이로 붕괴한다, T-316 리뷰 P1).
    // 전체 화면 지도(소유자 요청 2026-11-17 "지도도 전체화면으로"): 테두리·둥근 모서리·최소 높이 상자 없이
    // 셸이 내준 자리를 지도가 다 쓰고, 검색·레이어·내 위치는 지도 위 오버레이다.
    <div
      className={`flex min-h-0 flex-col ${className ?? ''}`}
      data-testid="feature-map"
      data-viewport-source={viewModel.viewportSource}
    >
      <div
        className="flex min-h-0 flex-1 flex-col overflow-hidden bg-canvas"
        data-testid="feature-map-frame"
      >
        {/* 상세가 왼쪽에 붙으면 지도 맞춤만 그 폭(16 + 390 + 12px)을 비운다. 검색창과 칩은 움직이지 않는다. */}
        <div
          ref={setFrameEl}
          className="relative min-h-0 flex-1 [--map-inset:12px] has-data-[docked=true]:[--map-inset:430px]"
          data-map-fit-boundary=""
          onFocus={(event) => revealFocusedMarker(viewModel.mapRef.current, event)}
        >
          {/* 뒤로 가기의 단계 — 먼저 그린 것이 아래다. 팝업의 단계는 상세를 연 동안에도 남는다. */}
          {picker.dialog}
          <MapTrailLayers trail={viewModel.trail} />
          <EscapeBackLayer open={selected != null} onDismiss={closeSelected} />
          <EscapeBackLayer open={contextMenu != null} onDismiss={() => setContextMenu(null)} />
          <FeatureMapViewView0Part0 viewModel={viewModel} basemapNotice={basemap.notice} />

          {/* 지도는 상자를 **절대 위치로** 채운다 — 부모 높이가 min-height로만 정해지면 `h-full`이 풀리지
              않아 360px(min-h)에서 멈췄다(2026-11-02 prod e2e: 데스크톱 지도 아래 절반 이상이 비었다).
              absolute inset-0은 flex로 정해진 실제 상자 크기를 따른다. */}
          {/* 지도 표식 건너뛰기(#860) — 표식 층 바로 앞, 도착점은 표식 층 바로 뒤. */}
          <MapMarkerSkipLink targetId={MARKER_SKIP_TARGET_ID} />
          <div className="absolute inset-0">
            <VWorldMap
              onBasemapStatus={basemap.onBasemapStatus}
              apiKey={apiKey}
              center={camera.center}
              zoom={camera.zoom}
              traveler
              navigation={false}
              scale
              geolocate={false}
              animateCameraChanges
              onLoad={handleMapLoad}
              onMoveEnd={handleViewportChange}
              onZoomEnd={handleViewportChange}
              onContextMenu={skyOpen ? undefined : handleContextMenu}
              // 지도 컨테이너가 상자를 다 채우므로 형제로 붙는 로딩 표시는 지도 위에 겹쳐 둔다
              // (흐름에 두면 상자 밖으로 밀려 보이지 않는다).
              loadingSkeleton={
                <div className="pointer-events-none absolute inset-0">
                  <MapLoadingSkeleton />
                </div>
              }
              className="h-full w-full"
              unsupportedTileFallback={{ label: 'VWorld tile' }}
            >
              <HeritageZoneLayer onMove={viewModel.beginMarkerMove} />
              {/* 장소 묶음 — 라이브러리 기본 확대 대신 같은 확대 길(따라가기 해제 + 개별 마커까지 확대, #860). */}
              <ClusterLayer
                points={clusteredPoints}
                radius={36}
                maxZoom={MARKER_CLUSTER_MAX_ZOOM}
                renderCluster={(cluster, count, index) => (
                  <ClientClusterBubble
                    cluster={cluster}
                    count={count}
                    index={index}
                    onZoomInto={zoomIntoCluster}
                  />
                )}
                renderMarker={(point) => renderPlace(point as MapPoint)}
              />
              {singlePoints.map(renderPlace)}
              {/* 서버 묶음 — 여행 지도와 같은 층(화면 충돌은 장소 수 합으로 합치고, 개수 라벨이 늘 보인다). */}
              <ServerClusterBubbleLayer
                clusters={serverClusterPoints}
                onZoomInto={zoomIntoCluster}
              />
              <ExploreWeatherMarkers viewModel={viewModel} />
              {viewModel.shelters.sites.map((site) => {
                const id = 'shelters:' + site.provider_id;
                return (
                  <ShelterMarker
                    key={id}
                    lngLat={[site.longitude, site.latitude]}
                    ariaLabel={'졸음쉼터 ' + site.name}
                    interactionId={id}
                    onClick={() => viewModel.openMobility(id)}
                  >
                    <span className="rounded-full border border-hairline bg-canvas px-2 py-1 text-xs font-semibold whitespace-nowrap text-ink shadow-card">
                      졸음쉼터
                    </span>
                  </ShelterMarker>
                );
              })}
              <TransportMarkers
                onZoomInto={zoomIntoCluster}
                points={transport.points}
                selectedId={transport.selectedId}
                onSelect={openTransportDetail}
              />
              {/* 내 위치는 보통 층 — 서버 묶음 거품(0~99)이 덮지 않는다. */}
              {shownLocation && (
                <>
                  <HeadingCone
                    lngLat={shownLocation}
                    getMap={viewModel.getMap}
                    zIndex={MARKER_Z_BASE}
                  />
                  <UserLocationMarker
                    lngLat={shownLocation}
                    zIndex={MARKER_Z_BASE}
                    className="pinvi-my-place"
                  />
                </>
              )}
              {selected && !detailOpen && (
                <FeatureMapViewView0Part1
                  viewModel={viewModel}
                  overlayRoot={frameEl}
                  onClose={closeSelected}
                />
              )}
              {/* T-368 — weather marker는 feature가 아니므로 상세보기가 없다. 값은 marker 자체
                  (`selectedWeatherMarker`)에 이미 있어 선택 시 별도 fetch가 필요 없다. */}
              {selectedWeatherMarker && (
                <FeatureMapViewView0Part2 viewModel={viewModel} overlayRoot={frameEl} />
              )}
            </VWorldMap>
          </div>
          <MapMarkerSkipTarget id={MARKER_SKIP_TARGET_ID} />
          <div data-testid="map-zoom-announcement">{zoomAnnouncement}</div>
          <FeatureMapViewView0Part3 viewModel={viewModel} />
          {/* T-368 — VWorld 키 없는 CI에서도 weather marker 데이터를 검증할 수 있게 노출한다. */}
          <FeatureMapViewView0Part4 viewModel={viewModel} />

          <TransportMarkerLegend points={transport.points} />

          <ExploreMapDetails viewModel={viewModel} />
          <SkyView
            getMap={viewModel.getMap}
            position={shownLocation}
            trail={viewModel.trail}
            onMove={viewModel.beginMarkerMove}
          />

          {contextMenu && (
            <MapContextMenu
              x={contextMenu.x}
              y={contextMenu.y}
              onClose={() => setContextMenu(null)}
            >
              <div className="min-w-44 overflow-hidden rounded-sm border border-hairline bg-canvas py-1 text-sm shadow-card">
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left text-ink hover:bg-surface-soft"
                  onClick={() => {
                    notifyUserMove();
                    viewModel.trail.leave({
                      to: { center: [contextMenu.lon, contextMenu.lat], zoom: 15 },
                    });
                    flyTo(contextMenu.lon, contextMenu.lat, 15);
                    setContextMenu(null);
                  }}
                >
                  여기서 주변 보기
                </button>
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left text-ink hover:bg-surface-soft"
                  onClick={() => {
                    setRequestCoord({ lon: contextMenu.lon, lat: contextMenu.lat });
                    setContextMenu(null);
                  }}
                >
                  이 위치 장소 제안
                </button>
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left text-ink hover:bg-surface-soft"
                  onClick={() => {
                    void copyCoord(contextMenu.lat, contextMenu.lon);
                    setContextMenu(null);
                  }}
                >
                  좌표 복사
                </button>
              </div>
            </MapContextMenu>
          )}
        </div>
      </div>
      {requestCoord && (
        <FeatureRequestDialog
          coord={requestCoord}
          onClose={() => setRequestCoord(null)}
          onSubmitted={() => showHint('장소 제안이 접수됐습니다.')}
        />
      )}
      {viewModel.searchingMobility && (
        <MobilitySearch onClose={() => viewModel.setSearchingMobility(false)} />
      )}
    </div>
  );
}

/** 지도 왼쪽(모바일은 아래)에 여는 상세. 한 번에 하나만 열린다. */
function ExploreMapDetails({ viewModel }: { viewModel: FeatureMapViewView0Model }) {
  const { detailFeatureId, detailPlace, stationTrail, transport, searchingMobility } = viewModel;
  const { detail: shelter, select: selectShelter } = viewModel.shelters;
  const { selectedId } = transport;
  const selectedTransport = transport.points.find((point) => point.id === selectedId);
  const station = stationTrail.current;
  useRevealFromDetail(
    viewModel.mapRef,
    station?.featureId ?? detailFeatureId ?? selectedId ?? shelter?.id ?? null,
    detailFeatureId != null
      ? station
        ? station.lngLat
        : detailPlace?.point?.lngLat
      : (selectedTransport?.lngLat ?? (shelter?.coord && [shelter.coord.lon, shelter.coord.lat])),
  );
  return (
    <>
      {/* 상세를 뺀 지도 자리. 고른 장소를 이 자리에 보이게 옮긴다. */}
      <div
        className="pointer-events-none absolute inset-y-0 right-0 left-[calc(var(--map-inset)-12px)]"
        data-map-fit-area=""
      />
      <FeatureDetailModalController
        featureId={detailFeatureId}
        fallbackTitle={detailPlace?.point?.title}
        weatherForAnyKind
        trail={stationTrail}
        // 미리보기 팝업에서 열었으면 그 팝업으로 돌아간다(선택은 그대로다).
        onClose={() => {
          viewModel.trail.close();
          viewModel.setDetailPlace(null);
          if (detailPlace?.point) focusAfterClose(viewModel.getMap(), featureMarkerId(detailPlace));
        }}
      />
      {shelter && !searchingMobility && (
        <MobilityPanel
          item={shelter}
          onClose={() => {
            viewModel.trail.close();
            selectShelter(null);
          }}
        />
      )}
      <TransportDetailDialog
        target={transport.detail}
        onClose={() => {
          viewModel.trail.close();
          transport.closeDetail();
        }}
      />
    </>
  );
}

/** 그 장소 표식의 `data-interaction-id`. */
function featureMarkerId(place: { featureId?: string } | null) {
  return place?.featureId ? `feature:${place.featureId}` : null;
}

/** 상세가 하나라도 열려 있는지. */
function detailShown({ detailFeatureId, transport, shelters }: FeatureMapViewView0Model) {
  return detailFeatureId != null || transport.detail != null || shelters.detail != null;
}

function FeatureMapViewView0Part0({
  viewModel,
  basemapNotice,
}: {
  viewModel: FeatureMapViewView0Model;
  basemapNotice: ReactNode;
}) {
  const {
    handleSearchSelect,
    getSearchBias,
    error,
    mapRef,
    fetchInBounds,
    loading,
    notice,
    transport,
    openTransportDetail,
    myLocation,
    shownLocation,
    autoCenter,
    camera,
    filters,
    toggleKindFilter,
    toggleGroupFilter,
    selectAllPlaces,
    selectNoPlaces,
    selectRecommendations,
    selectForest,
    forestLabel,
    handleFilterQueryChange,
    savedRecommendations,
    chipStatus,
  } = viewModel;

  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {viewModel.mobileLayout && (
        <div
          className="pointer-events-auto absolute top-2 right-2 flex size-12 items-center justify-center rounded-full border border-hairline bg-canvas shadow-card sm:top-3 sm:right-3"
          data-map-overlay=""
        >
          <ShellProfile />
        </div>
      )}
      {/* 위쪽 오버레이 스택(둥근 검색창 → 분류 칩 줄 → 상태 → 켠 교통 레이어 상태). 소유자 요청 2026-11-29
          "상부 검색창과 분류 선택 ux". 모바일은 검색창과 프로필이 첫 줄을 나눠 쓴다. 데스크톱은 검색창(390px) 오른쪽으로 칩 줄이 화면
          끝까지 이어진다. 지도 단추는 오른쪽 아래에 쌓는다.
          스택 자체는 클릭을 통과시키고 카드·칩만 받는다(빈 틈으로 지도를 끌 수 있게).
          `data-map-overlay`는 실제로 보이는 상자(검색 줄·칩 줄·상태·카드)마다 단다 — 묶음 전체를 달면 선택
          popup이 빈 열까지 피해 지도를 쓸데없이 민다(popupClearance). */}
      <div
        className={
          viewModel.mobileLayout
            ? 'pointer-events-none absolute top-2 right-2 left-2 flex flex-col sm:top-3 sm:right-3 sm:left-3'
            : 'pointer-events-none absolute top-4 right-4 left-4 flex gap-2'
        }
        data-testid="feature-map-overlay-stack"
      >
        <div
          className={
            viewModel.mobileLayout
              ? 'pointer-events-auto mr-14 sm:mx-auto sm:w-full sm:max-w-[min(640px,calc(100%-7rem))]'
              : 'pointer-events-auto w-[390px] shrink-0 self-start'
          }
          data-map-overlay=""
        >
          <MapSearchBox
            variant="floating"
            onSelect={handleSearchSelect}
            allowFeatureDetail
            getBias={getSearchBias}
          />
        </div>
        {/* 데스크톱은 검색창 오른쪽 열에 칩과 상태를 세로로 둔다. */}
        <div className="flex min-w-0 flex-1 flex-col">
          <MapFilterChips
            arrows={!viewModel.mobileLayout}
            shelters={viewModel.shelters}
            onMobilitySearch={() => viewModel.openMobility(null)}
            filters={filters}
            onToggleKind={toggleKindFilter}
            onToggleGroup={toggleGroupFilter}
            onSelectAll={selectAllPlaces}
            onSelectNone={selectNoPlaces}
            savedRecommendations={savedRecommendations}
            onRecommendations={(ids) => handleFilterQueryChange(selectRecommendations(ids))}
            onForestGroups={(ids) => handleFilterQueryChange(selectForest(ids))}
            forestLabel={forestLabel}
            transport={transport}
            onToggleLayer={viewModel.toggleLayer}
            className={viewModel.mobileLayout ? 'mt-0.5' : ''}
          />
          {viewModel.shelters.status && (
            <div className="pointer-events-auto w-fit rounded-lg bg-canvas px-3 py-2 text-sm text-body">
              {viewModel.shelters.error ? (
                <button
                  type="button"
                  className="min-h-12 underline"
                  onClick={viewModel.shelters.reload}
                >
                  {viewModel.shelters.status}
                </button>
              ) : (
                viewModel.shelters.status
              )}
            </div>
          )}
          <MapTrailChip
            getMap={viewModel.getMap}
            trail={viewModel.trail}
            hidden={viewModel.mobileLayout && detailShown(viewModel)}
            // 눕힌 휴대전화는 칩 줄과 아래 탭 사이가 좁고 왼쪽에 지도 출처 단추가 있다.
            className="mt-2 self-start low-wide:mt-0 low-wide:ml-4"
          />
          <MapChipStatusLine status={chipStatus} />
          {/* 상태는 상시 표가 아니라 **일이 생겼을 때만** 뜬다(DESIGN.md 상태 UI). */}
          {error ? (
            <MapFeaturesError
              message={error}
              onRetry={() => {
                const map = mapRef.current;
                if (map) void fetchInBounds(map);
              }}
              className="pointer-events-auto mt-2 self-start rounded-sm px-2 py-1.5 text-xs shadow-card"
              testId="feature-map-error"
            />
          ) : loading ? (
            <p
              className="pointer-events-auto mt-2 self-start rounded-sm bg-surface-soft px-2 py-1 text-xs text-body shadow-card"
              role="status"
              aria-busy="true"
              data-map-overlay=""
              data-testid="feature-map-loading"
            >
              장소를 불러오는 중…
            </p>
          ) : null}
          {notice && (
            <p
              className="pointer-events-auto mt-2 self-start rounded-sm bg-surface-soft px-2 py-1 text-xs text-body shadow-card"
              data-map-overlay=""
            >
              {notice}
            </p>
          )}
          {/* 켠 교통 레이어의 상태 줄·돌발 목록(토글은 위 칩 줄). 켠 레이어가 없으면 그리지 않는다. 돌발 목록은
            여행 지도처럼 접혀 있다가 '교통 돌발' 줄(▾)로 편다 — 펼쳐도 지도 높이의 절반을 넘지 않고 안에서
            스크롤한다. */}
          <MapLayerStatusCard
            transport={transport}
            onOpenTransportDetail={openTransportDetail}
            className="sm:w-80"
          />
          {/* 공용 자리(지도 왼쪽 아래)는 장소 상세가 덮는다. 이 스택은 상세를 비켜 선다. */}
          {basemapNotice && (
            <div
              className="map-basemap-notice pointer-events-auto mt-2 max-w-[26rem] shrink-0"
              data-map-overlay=""
            >
              {basemapNotice}
            </div>
          )}
        </div>
      </div>
      <MyLocationControl
        state={myLocation}
        position={shownLocation}
        getMap={() => mapRef.current}
        zoom={!viewModel.mobileLayout}
      />
      {/* 자동 센터링 결정의 관측 창구. CI e2e에는 VWorld 키가 없어 실제 카메라를 볼 수 없으므로
                결정 자체를 노출해야 검증된다. 좌표는 4자리로 절사해 원좌표를 DOM에 싣지 않는다. */}
      <div
        className="sr-only"
        aria-hidden="true"
        data-testid="map-center-state"
        data-resolved={autoCenter.resolved ? 'true' : 'false'}
        data-source={autoCenter.source}
        data-reason={autoCenter.reason}
        data-consent={autoCenter.consent}
        data-permission={autoCenter.permission}
        data-center-lon={coarseCoordText(camera.center[0])}
        data-center-lat={coarseCoordText(camera.center[1])}
        data-zoom={String(camera.zoom)}
      />
    </div>
  );
}

interface PopupPartProps {
  viewModel: FeatureMapViewView0Model;
  /** 선택 popup이 피할 오버레이를 찾는 지도 화면 상자. */
  overlayRoot: HTMLElement | null;
}

function FeatureMapViewView0Part1({
  viewModel,
  overlayRoot,
  onClose,
}: PopupPartProps & { onClose: () => void }) {
  const { selected, detail, weather, detailLoading, detailError, setDetailPlace, getMap } =
    viewModel;
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  usePopupClearOfOverlays(
    getMap,
    content,
    overlayRoot,
    viewModel.mobileLayout ? selected?.lngLat : undefined,
  );
  if (selected == null) return null;
  const featureId = selected.featureId ?? null;
  return (
    <Popup
      key={selected.id}
      lngLat={selected.lngLat}
      maxWidth="272px"
      closeButton={false}
      className="pinvi-compact-popup"
      onClose={onClose}
    >
      <div
        ref={setContent}
        data-testid="feature-map-popup"
        data-feature-id={selected.featureId}
        data-detail-feature-id={detail?.feature_id}
      >
        <FeaturePopupCard
          testId="feature-map"
          name={selected.title}
          card={detail}
          loading={detailLoading}
          error={detailError}
          weather={weather}
          onClose={onClose}
          onOpenDetail={
            featureId ? () => setDetailPlace({ featureId, point: selected }) : undefined
          }
        />
      </div>
    </Popup>
  );
}

function FeatureMapViewView0Part2({ viewModel, overlayRoot }: PopupPartProps) {
  const { selectedWeatherMarker, setSelectedWeatherMarker, getMap } = viewModel;
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  usePopupClearOfOverlays(getMap, content, overlayRoot);
  const close = () => {
    viewModel.trail.close();
    // 다른 표식으로 바꾼 뒤에 온 닫힘은 새 팝업을 닫지 않는다.
    setSelectedWeatherMarker((current) =>
      current?.id === selectedWeatherMarker?.id ? null : current,
    );
    focusAfterClose(getMap());
  };
  const point = selectedWeatherMarker;
  return (
    <>
      <EscapeBackLayer open={point != null} onDismiss={close} />
      {point && (
        <Popup
          key={point.id}
          lngLat={point.lngLat}
          maxWidth="220px"
          closeButton={false}
          onClose={close}
        >
          <div ref={setContent} className="space-y-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-semibold text-ink">{point.title}</p>
              <button
                type="button"
                onClick={close}
                className="text-xs text-muted hover:text-ink"
                aria-label="닫기"
              >
                닫기
              </button>
            </div>
            <p className="text-xs text-body">현재 기온 {Math.round(point.temperatureC)}°C</p>
            {point.provider && (
              <p className="text-xs text-muted">출처: {providerLabel(point.provider)}</p>
            )}
          </div>
        </Popup>
      )}
    </>
  );
}

function FeatureMapViewView0Part3({ viewModel }: { viewModel: FeatureMapViewView0Model }) {
  const { points } = viewModel;
  const highlightedId = highlightedFeatureId(viewModel);
  return (
    <div className="sr-only" aria-hidden="true" data-testid="feature-map-marker-legend">
      {points.map((point) => (
        <span
          key={point.id}
          data-testid="feature-map-marker-style"
          data-feature-id={point.featureId ?? ''}
          data-kind={point.kind}
          data-marker-color={point.markerColor}
          data-marker-hex={point.color}
          data-marker-icon={point.icon}
          data-marker-source={point.markerSource}
          data-marker-size={point.kind === 'feature' ? EXPLORE_MARKER_SIZE : ''}
          data-marker-label={point.kind === 'feature' ? 'true' : 'false'}
          data-marker-selected={
            point.kind === 'feature' && point.featureId === highlightedId ? 'true' : 'false'
          }
          data-marker-count={point.count ?? ''}
        >
          {point.title}
        </span>
      ))}
    </div>
  );
}

function FeatureMapViewView0Part4({ viewModel }: { viewModel: FeatureMapViewView0Model }) {
  const { weatherPoints, selectedWeatherMarker } = viewModel;
  return (
    <div className="sr-only" aria-hidden="true" data-testid="feature-map-weather-marker-legend">
      {weatherPoints.map((point) => (
        <span
          key={point.id}
          data-testid="feature-map-weather-marker"
          data-location-id={point.locationId}
          data-temperature-c={point.temperatureC}
          data-condition={point.condition}
          data-provider={point.provider ?? ''}
          data-selected={point.locationId === selectedWeatherMarker?.locationId ? 'true' : 'false'}
        >
          {point.title}
        </span>
      ))}
    </div>
  );
}
