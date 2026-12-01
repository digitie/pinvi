'use client';

import { apiClient } from '@/lib/api';
import { ApiError, featureApi, weatherApi } from '@pinvi/api-client';
import type {
  FeaturesInBoundsResponse,
  FeatureWeatherCard,
  PlaceSearchResult,
  WeatherMarkersInBoundsResponse,
} from '@pinvi/schemas';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

import { FeatureDetailModalController } from '@/components/map/FeatureDetailModalController';
import { FeaturePopupCard } from '@/components/map/FeaturePopupCard';
import { FeatureRequestDialog } from '@/components/map/FeatureRequestDialog';
import { EXPLORE_MARKER_SIZE, ExploreFeatureMarker } from '@/components/map/ExploreFeatureMarker';
import { MyLocationControl, useMyLocationControl } from '@/components/map/MyLocationControl';
import { MapSearchBox } from '@/components/map/MapSearchBox';
import { TransportDetailDialog } from '@/components/map/TransportDetailDialog';
import { MapFilterChips } from '@/components/map/MapFilterChips';
import { TransportLayerStatus } from '@/components/map/TransportLayerControls';
import { TransportMarkerLegend, TransportMarkers } from '@/components/map/TransportMarkers';
import {
  ClusterLayer,
  MakiMarker,
  MapContextMenu,
  MapFallback,
  MapLoadingSkeleton,
  Popup,
  UserLocationMarker,
  VWorldMap,
  WeatherMarker,
  type MapLibreEvent,
  type MapLibreMap,
  type MapMouseEvent,
} from '@/components/map/vworldPrimitives';
import { isAbortError } from '@/lib/abort';
import {
  explorePointFromSearch,
  toExplorePoints,
  type ExploreMapPoint,
} from '@/lib/exploreMapPoints';
import {
  EMPTY_EXPLORE_FILTER,
  exploreFilterLabels,
  exploreFilterQuery,
  exploreFilterQueryKey,
  exploreGroupLabels,
  explorePointMatchesQuery,
  isExploreFilterEmpty,
  sameExploreFilter,
  toggleExploreGroup,
  toggleExploreKind,
  type ExploreCategoryGroup,
  type ExploreFilterQuery,
  type ExploreFilterState,
  type ExploreKindFilter,
} from '@/lib/exploreKindFilters';
import { boundsToBbox, clampZoom } from '@/lib/featureBounds';
import { webLocationAdapter } from '@/lib/locationAdapter';
import { getLocationConsentState } from '@/lib/locationConsent';
import { markerZIndex } from '@/lib/markerStacking';
import { viewportSearchBias } from '@/lib/searchBias';
import { usePopupClearOfOverlays } from '@/lib/popupClearance';
import { useCloseOnMapDrag } from '@/lib/useCloseOnMapDrag';
import { useAbortableLoad } from '@/lib/useAbortableLoad';
import { useFeatureDetailCard } from '@/lib/useFeatureDetailCard';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';
import { useTransportLayers, type TransportDetailTarget } from '@/lib/useTransportLayers';
import { toWeatherPoints, type WeatherMapPoint } from '@/lib/weatherMapPoints';
import { providerLabel } from '@/lib/weatherProviderLabels';
import {
  coarseCoordText,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  resolveMapCenter,
  shouldAutoLocate,
  type AutoCenterSkipReason,
  type LocationConsentState,
  type LocationPermissionState,
} from '@pinvi/domain';

const DEFAULT_CENTER: [number, number] = [...DEFAULT_MAP_CENTER] as [number, number];
const DEFAULT_ZOOM = DEFAULT_MAP_ZOOM;
/** 자동 센터링 결정이 늦어도 지도가 빈 채로 남지 않도록 in-bounds 조회를 여는 상한. */
const AUTO_CENTER_TIMEOUT_MS = 2_000;

/**
 * 세션당 1회(`docs/architecture/user-location.md` §1) — 모듈 스코프 in-memory 캐시.
 * 좌표를 localStorage/sessionStorage/쿠키/서버 어디에도 남기지 않는다(§7). 탭을 새로 열면 초기화된다.
 */
let autoCenterSession: { done: true; coord: { lon: number; lat: number } | null } | null = null;
const DEBOUNCE_MS = 250;
/** 죽은 탭 안내가 보이는 시간. 지도를 움직이거나 칩을 바꾸면 더 일찍 내린다. */
const CHIP_HINT_VISIBLE_MS = 4_500;
/** '전체'(아무것도 고르지 않음)의 실효 쿼리 — 서버 기본. */
const EMPTY_EXPLORE_QUERY = exploreFilterQuery(EMPTY_EXPLORE_FILTER);
const VIEWPORT_CACHE_MAX = 32;
const VIEWPORT_CACHE_TTL_MS = 60_000;
/**
 * 도시/지역 스케일부터 weather marker를 표시한다(T-368). 전국 스케일(zoom<8)에서는
 * `kor-travel-weather`의 반경 상한(500km)을 bbox 한 번으로 못 덮어 서버가 항상 빈
 * 목록을 돌려준다 — 클라이언트에서도 같은 문턱으로 미리 걸러 무의미한 호출을 줄인다.
 */
const MIN_WEATHER_MARKER_ZOOM = 8;

type MapPoint = ExploreMapPoint;

/** T-368 — feature가 아니라 `kor-travel-weather`의 location을 직접 노출한다. */
/** 지도 재생성/언마운트 시 동일 이벤트 핸들러를 해제한다. */
function bindUserInteraction(
  map: MapLibreMap,
  listener: (event?: { originalEvent?: unknown }) => void,
) {
  const events = ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const;
  for (const event of events) map.on(event, listener);
  return () => {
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

export function FeatureMapView(...args: Parameters<typeof useFeatureMapViewModel>) {
  const viewModel = useFeatureMapViewModel(...args);
  if (viewModel.renderBranch === 'render0') return <FeatureMapViewView0 viewModel={viewModel} />;
  return null;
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
  const [weatherPoints, setWeatherPoints] = useState<WeatherMapPoint[]>([]);
  const [selectedWeatherMarker, setSelectedWeatherMarker] = useState<WeatherMapPoint | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<MapPoint | null>(null);
  // F5: feature 상세 풀스크린 모달(weather 제외). null이면 닫힘.
  const [detailFeatureId, setDetailFeatureId] = useState<string | null>(null);
  const mobileLayout = useMobileWebLayout();
  const [weather, setWeather] = useState<FeatureWeatherCard | null>(null);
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
  });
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

  // 최소 1회 조회가 끝났는지 — 조회 전에는 "표시할 장소가 없습니다"라고 단언하지 않는다
  // (지도 키 미설정·초기화 실패 시 지도 fallback과 모순되는 문구가 겹쳐 떴다, T-316 리뷰 P2).
  const [loaded, setLoaded] = useState(false);

  // 분류 칩(2026-11-29 kind, 2026-12-01 장소 세부 분류 — OR). 상태는 {kinds, groups}이고, 조회는 그 실효 쿼리로 한다
  // (`exploreFilterQuery`). 조회 콜백은 안정 참조라 최신 값을 ref로 읽는다 — 칩을 누른 이벤트 핸들러가 ref를 먼저
  // 갱신하고 곧바로 다시 조회한다. 변화 감지는 상태로, 요청은 쿼리로 한다(같은 쿼리면 다시 부르지 않는다).
  const [filters, setFilters] = useState<ExploreFilterState>(EMPTY_EXPLORE_FILTER);
  const filtersRef = useRef<ExploreFilterState>(EMPTY_EXPLORE_FILTER);
  const filterQueryRef = useRef<ExploreFilterQuery>(EMPTY_EXPLORE_QUERY);
  // 칩 줄 아래 상태 줄 — 죽은 탭 안내(보인다)와 장소 칩 토글 알림(낭독기만). `seq`로 문구 노드를 다시 붙여 같은 문구도
  // 다시 낭독되게 한다.
  const [chipStatus, setChipStatus] = useState<{
    text: string;
    seq: number;
    visible: boolean;
  } | null>(null);

  const fetchInBounds = useCallback(async (map: MapLibreMap) => {
    const zoom = clampZoom(map.getZoom());
    const bbox = boundsToBbox(map.getBounds(), zoom);
    const query = filterQueryRef.current;
    const cacheKey = `${zoom}:${bbox}:${exploreFilterQueryKey(query)}`;
    const requestId = latestRequest.current + 1;
    latestRequest.current = requestId;
    // 직전 in-flight 요청을 취소해 빠른 pan에서 superseded viewport 검색이 백엔드에
    // 쌓이지 않게 한다 (kor-travel-concierge #111 — abort 미전파 패턴 예방).
    inBoundsAbort.current?.abort();

    const cached = cachedViewport(viewportCache.current, cacheKey);
    if (cached) {
      setPoints(toExplorePoints(cached));
      setError(null);
      setLoading(false);
      setLoaded(true);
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
          ...(query.kinds.length > 0 ? { kinds: [...query.kinds] } : {}),
          ...(query.categoryGroups.length > 0 ? { categoryGroups: query.categoryGroups } : {}),
        },
        { signal: controller.signal },
      );
      if (requestId !== latestRequest.current) return;
      rememberViewport(viewportCache.current, cacheKey, data);
      setPoints(toExplorePoints(data));
      setError(null);
      setLoaded(true);
    } catch (err) {
      if (isAbortError(err) || requestId !== latestRequest.current) return;
      setError(err instanceof ApiError ? err.message : '지도 데이터를 불러오지 못했습니다.');
    } finally {
      setLoading((current) => (requestId === latestRequest.current ? false : current));
    }
  }, []);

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
      debounceTimer.current = setTimeout(() => {
        void fetchInBounds(map);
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
    userInteractedRef.current = true;
  }, []);

  const handleMapLoad = useCallback(
    (map: MapLibreMap) => {
      mapRef.current = map;
      // 확대/축소 버튼 묶음도 선택 popup이 피할 오버레이다(모바일에서는 칩 줄 아래로 내려와 popup 자리와 가깝다).
      map
        .getContainer()
        .querySelector('.maplibregl-ctrl-top-right')
        ?.setAttribute('data-map-overlay', '');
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
      openTransportDetailRaw(target);
    },
    [openTransportDetailRaw],
  );

  const handleViewportChange = useCallback(
    (event: MapLibreEvent) => {
      // 지도를 움직이면 보이는 죽은 탭 안내를 내린다(낭독기 전용 알림은 남긴다).
      setChipStatus((current) => (current?.visible ? null : current));
      scheduleFetch(event.target as MapLibreMap);
    },
    [scheduleFetch],
  );
  // 보이는 죽은 탭 안내는 잠시 뒤 스스로 내린다. 같은 칩을 다시 누르면 `seq`가 바뀌어 다시 뜨고 시계도 다시 잰다.
  const visibleChipSeq = chipStatus?.visible ? chipStatus.seq : null;
  useEffect(() => {
    if (visibleChipSeq == null) return;
    const timer = setTimeout(
      () => setChipStatus((current) => (current?.seq === visibleChipSeq ? null : current)),
      CHIP_HINT_VISIBLE_MS,
    );
    return () => clearTimeout(timer);
  }, [visibleChipSeq]);

  const announceChipStatus = useCallback((text: string, visible: boolean) => {
    setChipStatus((current) => ({ text, visible, seq: (current?.seq ?? 0) + 1 }));
  }, []);

  const applyFilters = useCallback(
    (next: ExploreFilterState) => {
      const previous = filtersRef.current;
      if (sameExploreFilter(previous, next)) return;
      filtersRef.current = next;
      setFilters(next);
      // 칩이 바뀌면 상태 줄(죽은 탭 안내·지난 장소 토글 알림)을 모두 내린다 — 낡은 "…포함됩니다"가 남지 않게.
      // 장소 토글 알림은 아래에서 새로 낸다.
      setChipStatus(null);
      // 장소를 켜고 끌 때 고른 분류가 있으면 그 변화를 알린다(눌림 모양은 그대로라 눈으로는 포함 표시만 바뀐다).
      const placeOn = next.kinds.has('place');
      if (placeOn !== previous.kinds.has('place') && next.groups.size > 0) {
        const labels = exploreGroupLabels(next.groups);
        announceChipStatus(
          placeOn
            ? `장소를 켰습니다 — ${labels}도 장소에 포함됩니다`
            : `장소를 껐습니다 — 고른 분류(${labels})만 봅니다`,
          false,
        );
      }
      // 요청은 실효 쿼리로 한다 — 같은 쿼리면(예: kind 4개 → '전체') 칩만 다시 그리고 부르지 않는다.
      const query = exploreFilterQuery(next);
      if (exploreFilterQueryKey(query) === exploreFilterQueryKey(filterQueryRef.current)) return;
      filterQueryRef.current = query;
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
    [announceChipStatus, fetchInBounds],
  );
  // ref가 정본이다 — 다시 그리기 전에 칩을 연달아 눌러도 앞의 선택을 잃지 않는다.
  const toggleKindFilter = useCallback(
    (kind: ExploreKindFilter) => applyFilters(toggleExploreKind(filtersRef.current, kind)),
    [applyFilters],
  );
  const toggleGroupFilter = useCallback(
    (group: ExploreCategoryGroup) => {
      const current = filtersRef.current;
      const next = toggleExploreGroup(current, group);
      if (next === current) {
        // 죽은 탭 — 장소가 켜져 있어 분류는 장소에 포함된다. 보이는 안내를 내고, 다시 누르면 다시 알린다.
        announceChipStatus(
          '장소에 포함된 분류입니다 — 장소를 끄면 고른 분류만 볼 수 있습니다.',
          true,
        );
        return;
      }
      applyFilters(next);
    },
    [announceChipStatus, applyFilters],
  );
  const clearFilters = useCallback(() => applyFilters(EMPTY_EXPLORE_FILTER), [applyFilters]);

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
  const [prevSelectedFeatureId, setPrevSelectedFeatureId] = useState(selectedFeatureId);
  if (selectedFeatureId !== prevSelectedFeatureId) {
    setPrevSelectedFeatureId(selectedFeatureId);
    setWeather(null);
  }

  // 선택된 feature 의 상세·날씨를 **따로** 로드한다 — 상세(~0.1 s)가 느린 날씨(최대 4 s)를 기다리지
  // 않게. 선택이 바뀌면 직전 요청을 **취소**한다(느린 날씨 응답이 브라우저 연결을 붙잡아 다른 요청을
  // 줄 세우지 않게). 실패는 팝업 제목만으로 degrade.
  const {
    card: detail,
    loading: detailLoading,
    error: detailError,
  } = useFeatureDetailCard(detailFeatureId ? null : selectedFeatureId);
  useAbortableLoad(
    selectedFeatureId,
    (featureId, signal) => featureApi(apiClient).weather(featureId, {}, { signal }),
    setWeather,
  );

  // "내 위치" 버튼 — 여행 지도와 같은 따라가기 모드(누르면 이동·따라가기, 손으로 끌면 해제, 다시 누르면 복귀).
  // 동의는 버튼을 누를 때마다 서버에서 다시 확인한다(위치정보법 제16조, `useMyLocationControl`).
  const getMap = useCallback(() => mapRef.current, []);
  const myLocation = useMyLocationControl(getMap);
  // 사용자가 고른 이동(검색 선택·묶음 펼치기·"여기서 주변 보기")은 옮기기 직전에 알려 따라가기를 끈다 — 그러지
  // 않으면 다음 위치 갱신이 지도를 내 위치로 되돌려 고른 장소가 사라진다(2026-11-28 "dmz 자생" 보고).
  const { notifyUserMove } = myLocation;

  const flyTo = useCallback((lon: number, lat: number, zoom?: number) => {
    mapRef.current?.flyTo(zoom != null ? { center: [lon, lat], zoom } : { center: [lon, lat] });
  }, []);

  const handlePointClick = useCallback(
    (point: MapPoint) => {
      if (point.kind === 'cluster') {
        const map = mapRef.current;
        if (map) {
          notifyUserMove();
          flyTo(point.lon, point.lat, Math.min(map.getZoom() + 2, 17));
        }
        return;
      }
      setSelected(point);
      // feature/weather marker 팝업은 동시에 두 개가 뜨면 안 된다(T-368).
      setSelectedWeatherMarker(null);
      // 모바일도 작은 미리보기 팝업이 먼저다 — 상세 시트는 팝업의 "상세보기"로 연다(ADR-056 개정, 2026-11-30).
    },
    [flyTo, notifyUserMove],
  );

  // 검색 결과(feature/my_poi/address/kakao/naver)로 지도를 이동. feature source면 마커도 선택.
  const handleSearchSelect = useCallback(
    (result: PlaceSearchResult) => {
      userInteractedRef.current = true;
      const coord = result.coord;
      if (!coord) {
        // 위치를 만들지 않고 실제 feature 상세로 연결한다.
        if (result.feature_id) {
          setSelected(null);
          setSelectedWeatherMarker(null);
          setDetailFeatureId(result.feature_id);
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
      flyTo(coord.lon, coord.lat, 15);
    },
    [flyTo, notifyUserMove],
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
      if (autoCenterSession?.done) {
        const cachedCoord = autoCenterSession.coord;
        if (cachedCoord && !userInteractedRef.current) {
          const outcome = resolveMapCenter({ deviceCoord: cachedCoord });
          if (outcome.source === 'device') {
            setCamera({ center: outcome.center, zoom: outcome.zoom });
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
        autoCenterSession = { done: true, coord: outcome.source === 'device' ? loc.coord : null };
        if (outcome.source === 'device') {
          if (!userInteractedRef.current) {
            setCamera({ center: outcome.center, zoom: outcome.zoom });
          }
          setUserLocation([loc.coord.lon, loc.coord.lat]);
          finish({ reason: 'located', source: 'device', permission, consent });
          return;
        }
        // 국내 범위 밖이면 센터링도 마커도 하지 않고 이유만 알린다(ADR-018).
        setNotice('현재 위치가 국내 서비스 범위 밖이라 기본 위치(서울)를 표시합니다.');
        finish({ reason: 'out-of-area', permission, consent });
      } catch {
        if (!alive) return;
        // 자동 경로는 재시도하지 않는다 — 5초 뒤 카메라를 빼앗는 편이 더 나쁘다. 버튼은 언제든 쓸 수 있다.
        autoCenterSession = { done: true, coord: null };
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
    // 마운트 1회만 — 의존성을 늘리면 재측위가 반복된다.
  }, []);

  const copyCoord = useCallback(async (lat: number, lon: number) => {
    const text = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
    try {
      await navigator.clipboard?.writeText(text);
      setNotice(`좌표 복사됨: ${text}`);
    } catch {
      setNotice(`좌표: ${text}`);
    }
  }, []);

  return {
    renderBranch: 'render0' as const,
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
    handleViewportChange,
    loaded,
    loading,
    mapRef,
    myLocation,
    notifyUserMove,
    notice,
    openTransportDetail,
    points,
    requestCoord,
    selected,
    selectedWeatherMarker,
    setContextMenu,
    setDetailFeatureId,
    setNotice,
    setRequestCoord,
    setSelected,
    setSelectedWeatherMarker,
    transport,
    userLocation,
    weather,
    weatherPoints,
    mobileLayout,
    filters,
    toggleKindFilter,
    toggleGroupFilter,
    clearFilters,
    chipStatus,
  };
}

type FeatureMapViewView0Model = Extract<
  ReturnType<typeof useFeatureMapViewModel>,
  { renderBranch: 'render0' }
>;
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
    openTransportDetail,
    points,
    requestCoord,
    selected,
    selectedWeatherMarker,
    setContextMenu,
    setDetailFeatureId,
    setNotice,
    setRequestCoord,
    setSelected,
    setSelectedWeatherMarker,
    transport,
    userLocation,
    myLocation,
    notifyUserMove,
    weatherPoints,
    mobileLayout,
  } = viewModel;
  // 따라가기 중이면 그 위치, 아니면 자동 센터링이 잡은 위치.
  const shownLocation = myLocation.position ?? userLocation;
  // 모바일 상세 시트가 열려 있으면 지도 위 팝업은 같은 장소의 중복 표시다.
  const sheetOpen = mobileLayout && detailFeatureId != null;
  // 지도 화면 상자 — 선택 popup이 피할 오버레이(`[data-map-overlay]`)를 이 안에서 찾는다.
  const [frameEl, setFrameEl] = useState<HTMLDivElement | null>(null);
  return (
    // 높이는 셸이 흘려보낸다 — 바깥 래퍼까지 flex 사슬을 이어야 `h-full`이 실제로 해소된다
    // (사슬이 끊기면 content 높이로 붕괴한다, T-316 리뷰 P1).
    // 전체 화면 지도(소유자 요청 2026-11-17 "지도도 전체화면으로"): 테두리·둥근 모서리·최소 높이 상자 없이
    // 셸이 내준 자리를 지도가 다 쓰고, 검색·레이어·내 위치는 지도 위 오버레이다.
    <div className={`flex min-h-0 flex-col ${className ?? ''}`} data-testid="feature-map">
      <div
        className="flex min-h-0 flex-1 flex-col overflow-hidden bg-canvas"
        data-testid="feature-map-frame"
      >
        <div ref={setFrameEl} className="relative min-h-0 flex-1">
          <FeatureMapViewView0Part0 viewModel={viewModel} />

          {/* 지도는 상자를 **절대 위치로** 채운다 — 부모 높이가 min-height로만 정해지면 `h-full`이 풀리지
              않아 360px(min-h)에서 멈췄다(2026-11-02 prod e2e: 데스크톱 지도 아래 절반 이상이 비었다).
              absolute inset-0은 flex로 정해진 실제 상자 크기를 따른다. */}
          {/* 모바일: 확대/축소 버튼(오른쪽 위 컨트롤 묶음)을 검색창·칩 줄 아래로 내린다 — 칩 줄이 화면 끝까지
              닿고 버튼과 겹치지 않는다(검색 48px + 간격 8px + 칩 44px + 위 여백 8px = 108px, 컨트롤 자체 여백 10px).
              `!`(important): MapLibre CSS는 layer 밖이라 Tailwind utilities layer의 규칙을 특이도와 무관하게 이긴다. */}
          <div className="absolute inset-0 max-sm:[&_.maplibregl-ctrl-top-right]:top-[6.75rem]!">
            <VWorldMap
              apiKey={apiKey}
              center={camera.center}
              zoom={camera.zoom}
              layerType="Base"
              navigation
              scale
              geolocate={false}
              animateCameraChanges
              onLoad={handleMapLoad}
              onMoveEnd={handleViewportChange}
              onZoomEnd={handleViewportChange}
              onContextMenu={handleContextMenu}
              fallback={(info) => <MapFallback info={info} />}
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
              <ClusterLayer
                points={points}
                radius={48}
                maxZoom={15}
                renderMarker={(point) => {
                  const mapPoint = point as MapPoint;
                  const isSelected =
                    mapPoint.featureId != null && mapPoint.featureId === selected?.featureId;
                  if (mapPoint.kind === 'feature') {
                    // 여행 지도 장소 마커와 같은 컴포넌트·모양(원 + 상자 없는 이름 라벨) — 소유자 요청
                    // 2026-11-17 "탐색지도의 마커도 여행과 동일하게". 묶음 거품은 그대로다.
                    return (
                      <ExploreFeatureMarker
                        key={mapPoint.id}
                        point={mapPoint}
                        selected={isSelected}
                        onSelect={handlePointClick}
                      />
                    );
                  }
                  return (
                    <MakiMarker
                      key={mapPoint.id}
                      lngLat={mapPoint.lngLat}
                      icon={mapPoint.icon}
                      color={mapPoint.color}
                      title={mapPoint.title}
                      selected={isSelected}
                      zIndex={markerZIndex(isSelected)}
                      ariaLabel={mapPoint.title}
                      onClick={() => handlePointClick(mapPoint)}
                    />
                  );
                }}
              />
              {/* T-368 — kor-travel-weather 직접 조회. feature와 완전히 분리된 별도 layer다. */}
              <ClusterLayer
                points={weatherPoints}
                radius={48}
                maxZoom={15}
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
                        setSelectedWeatherMarker(weatherPoint);
                        // feature/weather marker 팝업은 동시에 두 개가 뜨면 안 된다(T-368).
                        setSelected(null);
                      }}
                    />
                  );
                }}
              />
              <TransportMarkers
                points={transport.points}
                selectedId={transport.selectedId}
                onSelect={openTransportDetail}
              />
              {shownLocation && <UserLocationMarker lngLat={shownLocation} />}
              {selected && !sheetOpen && (
                <FeatureMapViewView0Part1 viewModel={viewModel} overlayRoot={frameEl} />
              )}
              {/* T-368 — weather marker는 feature가 아니므로 상세보기가 없다. 값은 marker 자체
                  (`selectedWeatherMarker`)에 이미 있어 선택 시 별도 fetch가 필요 없다. */}
              {selectedWeatherMarker && (
                <FeatureMapViewView0Part2 viewModel={viewModel} overlayRoot={frameEl} />
              )}
            </VWorldMap>
          </div>
          <FeatureMapViewView0Part3 viewModel={viewModel} />
          {/* T-368 — VWorld 키 없는 CI에서도 weather marker 데이터를 검증할 수 있게 노출한다. */}
          <FeatureMapViewView0Part4 viewModel={viewModel} />

          <TransportMarkerLegend points={transport.points} />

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
          onSubmitted={() => setNotice('장소 제안이 접수됐습니다.')}
        />
      )}
      <FeatureDetailModalController
        featureId={detailFeatureId}
        fallbackTitle={selected?.title}
        onClose={() => {
          setDetailFeatureId(null);
          // 모바일은 시트를 열 때 팝업을 내렸다 — 시트를 닫으면 팝업을 다시 띄우지(다시 읽지) 않고 선택을 끝낸다.
          if (mobileLayout) setSelected(null);
        }}
      />
      <TransportDetailDialog target={transport.detail} onClose={transport.closeDetail} />
    </div>
  );
}

/**
 * 칩 상태 줄(`docs/architecture/explore-map-category-chips.md` §2.2) — 영역은 늘 두고 문구 노드만 `seq`로 다시 붙여 같은
 * 문구도 다시 낭독되게 한다. 죽은 탭 안내는 보이고, 장소 칩 토글 알림은 낭독기만 읽는다.
 */
function ChipStatusLine({
  status,
  className,
}: {
  status: { text: string; seq: number; visible: boolean } | null;
  className: string;
}) {
  return (
    <div role="status" className="flex flex-col" data-testid="map-chip-status">
      {status && (
        <p
          key={status.seq}
          className={
            status.visible
              ? `pointer-events-auto mt-2 self-start rounded-sm bg-surface-soft px-2 py-1 text-xs text-body shadow-card ${className}`
              : 'sr-only'
          }
          data-map-overlay={status.visible ? '' : undefined}
          data-testid="map-chip-status-text"
          data-visible={status.visible ? 'true' : 'false'}
          data-seq={status.seq}
        >
          {status.text}
        </p>
      )}
    </div>
  );
}

function FeatureMapViewView0Part0({ viewModel }: { viewModel: FeatureMapViewView0Model }) {
  const {
    handleSearchSelect,
    getSearchBias,
    error,
    mapRef,
    fetchInBounds,
    loading,
    loaded,
    points,
    notice,
    transport,
    openTransportDetail,
    myLocation,
    autoCenter,
    camera,
    filters,
    toggleKindFilter,
    toggleGroupFilter,
    clearFilters,
    chipStatus,
  } = viewModel;
  const transportStatusShown = transport.visible && transport.enabled.size > 0;
  // 칩 줄 아래 상태·교통 카드는 모바일에서 오른쪽 확대/축소 버튼 열(칩 줄 아래로 내려온다)을 비운다.
  const belowChips = 'max-sm:mr-[3.25rem]';
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {/* 위쪽 오버레이 스택(둥근 검색창 → 분류 칩 줄 → 상태 → 켠 교통 레이어 상태). 소유자 요청 2026-11-29
          "상부 검색창과 분류 선택 ux". 모바일은 검색창·칩 줄이 화면 폭을 다 쓰고 확대/축소 버튼은 칩 줄 아래로
          내려간다(지도 상자의 `maplibregl-ctrl-top-right`). 데스크톱은 왼쪽 위 열(검색 33rem, 칩 줄은 46rem까지 — 칩 11개는
          데스크톱에서도 한 줄 가로 스크롤이다)이고 버튼은 오른쪽 위 그대로.
          스택 자체는 클릭을 통과시키고 카드·칩만 받는다(빈 틈으로 지도를 끌 수 있게).
          `data-map-overlay`는 실제로 보이는 상자(검색 줄·칩 줄·상태·카드)마다 단다 — 묶음 전체를 달면 선택
          popup이 빈 열까지 피해 지도를 쓸데없이 민다(popupClearance). */}
      <div
        className="pointer-events-none absolute top-2 right-2 left-2 flex flex-col sm:top-3 sm:right-auto sm:left-3 sm:w-[46rem] sm:max-w-[calc(100%-4.5rem)]"
        data-testid="feature-map-overlay-stack"
      >
        <div className="pointer-events-auto sm:w-[33rem] sm:max-w-full" data-map-overlay="">
          <MapSearchBox
            variant="floating"
            onSelect={handleSearchSelect}
            allowFeatureDetail
            getBias={getSearchBias}
          />
        </div>
        <MapFilterChips
          filters={filters}
          onToggleKind={toggleKindFilter}
          onToggleGroup={toggleGroupFilter}
          onClear={clearFilters}
          transport={transport}
          className="mt-2"
        />
        <ChipStatusLine status={chipStatus} className={belowChips} />
        {/* 상태는 상시 표가 아니라 **일이 생겼을 때만** 뜬다(DESIGN.md 상태 UI). */}
        {error ? (
          <p
            role="alert"
            className={`pointer-events-auto mt-2 flex flex-wrap items-center gap-2 self-start rounded-sm bg-error-bg px-2 py-1.5 text-xs text-error-text shadow-card ${belowChips}`}
            data-map-overlay=""
            data-testid="feature-map-error"
          >
            <span className="min-w-0">{error}</span>
            <button
              type="button"
              onClick={() => {
                const map = mapRef.current;
                if (map) void fetchInBounds(map);
              }}
              className="focus-ring shrink-0 rounded-sm border border-error-text px-2 py-0.5 font-semibold"
            >
              다시 불러오기
            </button>
          </p>
        ) : loading ? (
          <p
            className={`pointer-events-auto mt-2 self-start rounded-sm bg-surface-soft px-2 py-1 text-xs text-body shadow-card ${belowChips}`}
            role="status"
            aria-busy="true"
            data-map-overlay=""
            data-testid="feature-map-loading"
          >
            장소를 불러오는 중…
          </p>
        ) : loaded && points.length === 0 ? (
          <p
            className={`pointer-events-auto mt-2 self-start rounded-sm bg-surface-soft px-2 py-1 text-xs text-body shadow-card ${belowChips}`}
            role="status"
            data-map-overlay=""
            data-testid="feature-map-empty"
          >
            {!isExploreFilterEmpty(filters)
              ? `이 범위에 고른 분류(${exploreFilterLabels(filters)})의 장소가 없습니다 — '전체'를 누르거나 지도를 움직여 보세요.`
              : '이 범위에 표시할 장소가 없습니다 — 지도를 움직이거나 확대해 보세요.'}
          </p>
        ) : null}
        {notice && (
          <p
            className={`pointer-events-auto mt-2 self-start rounded-sm bg-surface-soft px-2 py-1 text-xs text-body shadow-card ${belowChips}`}
            data-map-overlay=""
          >
            {notice}
          </p>
        )}
        {/* 켠 교통 레이어의 상태 줄·돌발 목록(토글은 위 칩 줄). 켠 레이어가 없으면 그리지 않는다. 돌발 목록은
            여행 지도처럼 접혀 있다가 '교통 돌발' 줄(▾)로 편다 — 펼쳐도 지도 높이의 절반을 넘지 않고 안에서
            스크롤한다. */}
        {transportStatusShown && (
          <section
            aria-label="교통 레이어 상태"
            className={`pointer-events-auto mt-2 max-h-[50dvh] overflow-y-auto rounded-md border border-hairline bg-canvas px-3 py-2 text-xs text-ink shadow-card sm:w-80 ${belowChips}`}
            data-map-overlay=""
            data-testid="map-layer-status"
          >
            <TransportLayerStatus
              state={transport}
              onOpenDetail={openTransportDetail}
              collapseIncidents
            />
          </section>
        )}
      </div>
      {/* 오른쪽 아래, 축척 막대·출처 표기(아래 ~80px) 위 — 여행 지도와 같은 자리(구글·네이버 지도의 내 위치 버튼).
          전체 화면에서 bottom-4/10이면 축척 막대와 겹쳤다. */}
      <MyLocationControl state={myLocation} className="absolute bottom-24 right-3" />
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

function FeatureMapViewView0Part1({ viewModel, overlayRoot }: PopupPartProps) {
  const {
    selected,
    setSelected,
    detail,
    weather,
    detailLoading,
    detailError,
    setDetailFeatureId,
    getMap,
    mobileLayout,
  } = viewModel;
  // 모바일은 지도를 끌면 팝업을 닫는다(다른 곳 탭은 popup closeOnClick).
  useCloseOnMapDrag(getMap, mobileLayout && selected != null, () => setSelected(null));
  // popup이 날씨·상세가 붙으며 자라 왼쪽 위 검색·레이어 패널을 덮으면 지도를 밀어 비킨다(NEAR-005 mobile).
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  usePopupClearOfOverlays(getMap, content, overlayRoot);
  if (selected == null) return null;
  const featureId = selected.featureId ?? null;
  return (
    <Popup
      key={selected.id}
      lngLat={selected.lngLat}
      maxWidth="240px"
      closeButton={false}
      className="pinvi-compact-popup"
      onClose={() => setSelected((current) => (current?.id === selected.id ? null : current))}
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
          onClose={() => setSelected(null)}
          onOpenDetail={featureId ? () => setDetailFeatureId(featureId) : undefined}
        />
      </div>
    </Popup>
  );
}

function FeatureMapViewView0Part2({ viewModel, overlayRoot }: PopupPartProps) {
  const { selectedWeatherMarker, setSelectedWeatherMarker, getMap } = viewModel;
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  usePopupClearOfOverlays(getMap, content, overlayRoot);
  if (selectedWeatherMarker == null) return null;
  return (
    <Popup
      key={selectedWeatherMarker.id}
      lngLat={selectedWeatherMarker.lngLat}
      maxWidth="220px"
      closeButton={false}
      onClose={() =>
        setSelectedWeatherMarker((current) =>
          current?.id === selectedWeatherMarker.id ? null : current,
        )
      }
    >
      <div ref={setContent} className="space-y-1">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold text-ink">{selectedWeatherMarker.title}</p>
          <button
            type="button"
            onClick={() => setSelectedWeatherMarker(null)}
            className="text-xs text-muted hover:text-ink"
            aria-label="닫기"
          >
            닫기
          </button>
        </div>
        <p className="text-xs text-body">
          현재 기온 {Math.round(selectedWeatherMarker.temperatureC)}°C
        </p>
        {selectedWeatherMarker.provider && (
          <p className="text-xs text-muted">
            출처: {providerLabel(selectedWeatherMarker.provider)}
          </p>
        )}
      </div>
    </Popup>
  );
}

function FeatureMapViewView0Part3({ viewModel }: { viewModel: FeatureMapViewView0Model }) {
  const { points, selected } = viewModel;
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
            point.kind === 'feature' && point.featureId === selected?.featureId ? 'true' : 'false'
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
