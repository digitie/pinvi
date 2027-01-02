'use client';

import { publicErrorText } from '@/lib/errorText';
import {
  ClusterLayer,
  MapFallback,
  MapLoadingSkeleton,
  Popup,
  UserLocationMarker,
  VWorldMap,
  type ClusterPoint,
  type MapLibreMap,
} from '@/components/map/vworldPrimitives';
import { apiClient } from '@/lib/api';
import { featureApi } from '@pinvi/api-client';
import type { FeatureCluster, FeatureSummary, TripWeatherCard } from '@pinvi/schemas';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type TouchEvent,
  type RefObject,
} from 'react';

import { CirclePlaceMarker } from '@/components/map/CirclePlaceMarker';
import { FeatureDetailModalController } from '@/components/map/FeatureDetailModalController';
import { tripCategoryLabel } from './tripCategoryLabel';
import { FeaturePopupCard } from '@/components/map/FeaturePopupCard';
import {
  ClientClusterBubble,
  ServerClusterBubbleLayer,
  type ServerClusterBubblePoint,
} from '@/components/map/ServerClusterBubble';
import { MapMarkerSkipLink, MapMarkerSkipTarget } from '@/components/map/MapMarkerKeyboard';
import { useClusterZoomAnnouncement } from '@/lib/useClusterZoomAnnouncement';
import { useFeatureDetailCard, type EnrichmentProvider } from '@/lib/useFeatureDetailCard';
import { useFeatureWeather } from '@/lib/useFeatureWeather';
import { bindMarkerTap } from '@/lib/markerTap';
import { usePopupClearOfOverlays } from '@/lib/popupClearance';
import { MakiIcon } from '@/components/map/MakiIcon';
import { MyLocationControl } from '@/components/map/MyLocationControl';
import { TransportDetailDialog } from '@/components/map/TransportDetailDialog';
import { MapFeaturesError } from '@/components/map/MapFeaturesError';
import { partialFeaturesMessage } from '@/lib/partialFeatures';
import { MapChipStatusLine, MapFilterChips } from '@/components/map/MapFilterChips';
import { MapLayerStatusCard } from '@/components/map/MapLayerStatusCard';
import { TransportMarkerLegend, TransportMarkers } from '@/components/map/TransportMarkers';
import { isAbortError } from '@/lib/abort';
import { splitUnclustered } from '@/lib/exploreMapPoints';
import {
  exploreFilterQueryKey,
  explorePointMatchesQuery,
  isExploreFilterEmpty,
  type ExploreCategoryGroup,
  type ExploreFilterQuery,
  type ExploreKindFilter,
} from '@/lib/exploreKindFilters';
import { usePlacePicker } from '@/components/map/usePlacePicker';
import { useExploreFilterChips, useRestoreRecommendations } from '@/lib/useExploreFilterChips';
import { syncMapSize, useMapBasemap } from '@kor-travel/ui/map-engine';
import { MAP_MARKERS } from '@kor-travel/ui/map-markers';
import {
  MARKER_CLUSTER_MAX_ZOOM,
  markerClusterZoom,
  revealIndividualMarkers,
} from '@/lib/mapMarkerZoom';
import { boundsToBbox, clampZoom } from '@/lib/featureBounds';
import {
  fitBottomRect,
  fitOverlayRect,
  fitPaddingForOverlay,
  fitPanelRect,
  pinBoxIntersects,
  fitBoundsClear,
  revealFocusedMarker,
  tightMiddleOffset,
  fitLeftInset,
  withLeftInset,
} from '@/lib/mapFitPadding';
import { makiIconName } from '@pinvi/domain';
import { MARKER_Z_BASE, markerZIndex } from '@/lib/markerStacking';
import { usePlaceWeather } from '@/components/map/PlaceWeatherGlyph';
import { viewportSearchBias } from '@/lib/searchBias';
import { EscapeBackLayer } from '@/lib/EscapeBackLayer';
import { HeritageZoneLayer } from '@/components/map/HeritageZoneLayer';
import { MapTrailChip, MapTrailLayers } from '@/components/map/MapTrail';
import { HeadingCone } from '@/components/sky/Heading';
import { SkyView } from '@/components/sky/SkyView';
import { useSky } from '@/components/sky/SkyContext';
import { focusAfterClose } from '@/lib/focusAfterClose';
import { noteUserMapMove } from '@/lib/heritageZones';
import { moveMap } from '@/lib/mapDestination';
import { useHoldWhileOpen, useMapBack } from '@/lib/useMapBack';
import { useTrailOwners } from '@/lib/useMapTrail';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';
import { useRevealFromDetail } from '@/lib/useRevealFromDetail';
import { stationFeature } from '@/lib/stationFeature';
import { useStationTrail, type TrailStation } from '@/lib/useStationTrail';
import { useTransportLayers, type TransportDetailTarget } from '@/lib/useTransportLayers';
import {
  dedupeTransportNearPoints,
  exploreSelectionAtZoom,
  featureResolutionNotice,
  isPlannedFeature,
  isRestAreaCategory,
  isStationCategory,
  pointsBounds,
  resolveMarkerStyle,
  routeSummaryLine,
  type TripMapPoint,
} from '@pinvi/domain';

// 전국이 보이는 기본 시점(POI 가 없을 때).
const DEFAULT_CENTER: [number, number] = [127.5, 36.5];

const DEFAULT_ZOOM = 7;
// 여행 장소는 공용 마커 크기를 쓰고 주변 추천 장소는 27px로 구분한다.
const TRIP_MAP_MARKER_SIZE = MAP_MARKERS.placeSize;
const TRIP_MAP_ICON_SIZE = MAP_MARKERS.placeIconSize;
// 맞춤 여백이 피할 "앵커 위로 솟는 높이" — 원 중심에서 선택 확대(1.18배) 원의 위 끝까지 + 여유.
const TRIP_MAP_PIN_HEIGHT = Math.ceil((TRIP_MAP_MARKER_SIZE * 1.18) / 2) + 8;
const FEATURE_MARKER_SIZE = 27;
const FEATURE_ICON_SIZE = 16.5;
const FEATURE_DEBOUNCE_MS = 250;
// 팝업 상세는 외부 enrichment 없이 — 참조가 렌더마다 바뀌지 않게 모듈 상수로 둔다.
const NO_ENRICHMENT: EnrichmentProvider[] = [];

function isKoreaCoord(coord: { lon: number; lat: number }): boolean {
  return coord.lon >= 124 && coord.lon <= 132 && coord.lat >= 33 && coord.lat <= 43;
}

function ignoreLongPressTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      '.maplibregl-marker, button, a, input, textarea, select, [role="button"], [role="menu"], [data-map-overlay]',
    ) != null
  );
}

type ItineraryPoint = TripMapPoint & { stopNumber?: number };
type MarkerPoint = ClusterPoint & { point: ItineraryPoint };
type FeaturePoint = ClusterPoint & {
  feature: FeatureSummary;
  color: string;
  icon: string;
  category: string | null;
};
/**
 * Map 서버 묶음(시도·시군구·읍면동 단위 개수). Map은 낮은 줌(z≤12 무렵)에서 고른 분류의 장소를 개별 항목이 아니라
 * 이 묶음으로만 준다 — 묶음을 버리면 장소가 있어도 지도가 비고 "고른 분류의 장소가 없습니다"가 뜬다(2026-12-03 prod:
 * 여행 지도 z8 휴게소 칩 → items 0·clusters 39, 휴게소 79곳). 칩으로 분류를 골랐을 때 탐색 지도(`toExplorePoints`)처럼
 * 묶음 거품(`ServerClusterBubbleLayer` — 탐색 지도와 같은 층, 개수 라벨이 늘 보인다)으로 그리고 누르면 확대한다. 장소 마커와
 * 한 `ClusterLayer`에 섞지 않는다. 화면에서 겹치는 서버 묶음끼리는 그 층이 장소 수 합으로 합친다.
 *
 * 묶음 개수는 Map이 센 것이라 **이미 여행에 넣은 장소도 포함될 수 있다**(개별 마커는 `hiddenFeatureIds`로 빼지만 묶음
 * 개수에서는 뺄 수 없다). 확대해 개별 장소가 되면 그 장소는 빠진다.
 */

export interface TripMapViewProps {
  apiKey?: string;
  points: ItineraryPoint[];
  selectedPoiId?: string | null;
  showFeatures?: boolean;
  hiddenFeatureIds?: ReadonlySet<string>;
  canAddFeature?: boolean;
  onSelectPoi?: (poiId: string | null) => void;
  /** 여행 장소의 팝업(거기서 연 상세 아래에 남은 것 포함)이 열려 있는지. 생략하면 고른 장소가 있을 때다. */
  poiPopupOpen?: boolean;
  /** 여행 장소의 상세가 열려 있는지. */
  poiDetailOpen?: boolean;
  /** 호출부가 여행 장소를 닫을 때 부를 함수를 넣어 준다. 열기 전의 지도로 함께 돌아간다. */
  closePoiRef?: RefObject<(toMap: boolean) => void>;
  /** 호출부가 주유소를 켤 때 부를 함수를 넣어 준다. 이미 켜져 있으면 그대로 둔다. */
  showFuelRef?: RefObject<() => void>;
  onPreviewPoi?: (poiId: string) => void;
  mobilePanelOpen?: boolean;
  /** 값이 바뀌면 지도에서 고른 장소와 교통의 상세를 닫는다. */
  detailCloseRequest?: number;
  onPreviewFeature?: () => void;
  poiPreview?: {
    user_note?: string | null;
    poi_id: string;
    feature_id: string | null;
    feature?: Record<string, unknown>;
  } | null;
  onMarkerContextMenu?: (poiId: string) => void;
  onAddFeature?: (feature: FeatureSummary) => void;
  onCreatePoiAtCoordinate?: (coord: { lon: number; lat: number }) => void;
  className?: string;
  chrome?: 'framed' | 'flush';
  showNavigationControls?: boolean;
  /**
   * 데스크톱에서 `overlayTopLeft`(검색칸)를 칩의 왼쪽에 둔다. `responsive`는 폭이 390px이고 1200px보다 좁으면 칩을
   * 아래 줄로 내린다. `auto`는 내용 폭이다. 없으면 칩을 아래로 쌓는다(휴대전화).
   */
  overlaySide?: 'responsive' | 'auto';
  /**
   * 교통 정보 레이어(ADR-076). `/transport/*`는 로그인 필요라 **비로그인 공유 화면에서는 켜지 않는다**
   * (401이 로그인 화면 이동을 부른다). 기본 꺼짐.
   */
  transportLayers?: boolean;
  /**
   * 지도 왼쪽 위에 얹는 호출부 오버레이(예: `TripDetail`의 둥근 장소 검색창). 분류·교통 칩 줄과 교통 상태 카드를
   * **같은 세로 스택의 아래**에 둔다 — 따로 `absolute left/top`에 두면 서로 덮는다(2026-11-02 prod e2e: 교통 정보
   * 패널이 검색창을 가려 입력란 왼쪽을 누를 수 없었다). 검색 결과 목록이 펼쳐지면 칩 줄이 그만큼 아래로 밀린다.
   * 640~1023px에서는 최대 640px로 가운데에 둔다.
   */
  overlayTopLeft?: ReactNode;
  /**
   * 오버레이 스택의 위치·폭 class(호출부 레이아웃이 정한다). 스택은 클릭을 통과시키고(`pointer-events-none`) 칩·카드만
   * 받는다. 모바일 칩 줄은 스택 여백(8px)만큼 바깥으로 나가 화면 끝까지 닿으므로 스택에 overflow를 두지 않는다.
   */
  overlayTopLeftClassName?: string;
  /**
   * 바탕지도 중단 안내를 호출부가 그릴 때 준다(`useMapBasemap`). 없으면 `overlayTopLeft`가 있는 화면은 그 스택 맨 아래,
   * 나머지는 공용 자리(지도 왼쪽 아래)에 나온다.
   */
  onBasemapStatus?: ComponentProps<typeof VWorldMap>['onBasemapStatus'];
  /** 지도 화면이 바뀔 때마다(로드·이동·줌) 그 bbox를 알린다 — 장소 검색 지역 편향의 화면 fallback. */
  onViewportBboxChange?: (bbox: string) => void;
  /**
   * 선택한 장소 마커 위 작은 제목 팝업. 호출부가 장소 정보 패널을 따로 띄우면 끈다(같은 정보 중복).
   * 기본 켜짐.
   */
  showSelectedPoiPopup?: boolean;
  /**
   * 마커 이름 옆 날씨 아이콘의 출처 — POI별 일자 날씨 카드(`placeWeatherCards`)와 일자별 날짜(`tripDayDates`).
   * 장소 목록과 같은 규칙(`weatherOnDay`)이고 새 요청은 만들지 않는다.
   */
  weatherCardsByPoiId?: Readonly<Record<string, TripWeatherCard>>;
  dayDates?: Readonly<Record<number, string | null>>;
  /**
   * "내 위치" 버튼(따라가기 모드). 위치 동의 API가 로그인을 요구하므로 비로그인 공유 화면에서는 켜지 않는다.
   */
  showMyLocation?: boolean;
  /**
   * 목록에서 장소를 고를 때마다 늘리는 값. 이미 선택된 장소를 목록에서 다시 눌러도(그 사이 지도를 끌어
   * 옮겼어도) 그 장소를 다시 지도 가운데로 가져온다 — `selectedPoiId`만으로는 값이 그대로라 이동이 없었다.
   */
  focusRequest?: number;
  /** 사용자가 날짜 또는 전체 일정을 고른 횟수. 자동 새로고침과 구분한다. */
  dayFocusRequest?: number;
  /** 여행 장소의 상세에서 옮겨 간 옆 역. 지도도 이 역을 보인다. */
  visitedStation?: TrailStation | null;
}

export function TripMapView(...args: Parameters<typeof useTripMapViewModel>) {
  const viewModel = useTripMapViewModel(...args);
  if (viewModel.renderBranch === 'render0') return <TripMapViewView0 viewModel={viewModel} />;
  return null;
}

function useTripFeatureSelection({
  selectedPoiId,
  mobilePanelOpen,
  hiddenFeatureIds,
}: Pick<TripMapViewProps, 'selectedPoiId' | 'mobilePanelOpen' | 'hiddenFeatureIds'>) {
  const [selectedFeature, setSelectedFeature] = useState<FeatureSummary | null>(null);

  // 여행 장소를 고르면 지도 feature 선택(팝업)을 닫는다 — 두 팝업이 함께 뜨지 않게.
  const [previousSelectedPoiId, setPreviousSelectedPoiId] = useState(selectedPoiId);
  if (previousSelectedPoiId !== selectedPoiId) {
    setPreviousSelectedPoiId(selectedPoiId);
    if (selectedPoiId != null && selectedFeature) setSelectedFeature(null);
  }

  // 패널을 다시 열면 그 뒤에 남은 주변 장소를 해제한다. 지도 이동은 선택을 바꾸지 않는다.
  if (mobilePanelOpen && selectedFeature) setSelectedFeature(null);

  // hiddenFeatureIds가 바뀌어 현재 선택된 feature가 숨겨지면 선택을 해제한다.
  const [prevHiddenFeatureIds, setPrevHiddenFeatureIds] = useState(hiddenFeatureIds);
  if (hiddenFeatureIds !== prevHiddenFeatureIds) {
    setPrevHiddenFeatureIds(hiddenFeatureIds);
    if (selectedFeature && isPlannedFeature(hiddenFeatureIds, selectedFeature)) {
      setSelectedFeature(null);
    }
  }

  return { selectedFeature, setSelectedFeature };
}

/**
 * 지도 장소(weather 제외)와 교통의 상세. 지도를 막지 않으므로 연 채로 다른 것을 고를 수 있다. 여행 장소를 고르거나 모바일
 * 일정을 열면 닫는다.
 */
function useTripMapDetail({
  mapRef,
  transport,
  selectedPoiId,
  mobilePanelOpen,
  visitedStation,
}: Pick<TripMapViewProps, 'selectedPoiId' | 'mobilePanelOpen' | 'visitedStation'> & {
  mapRef: RefObject<MapLibreMap | null>;
  transport: ReturnType<typeof useTransportLayers>;
}) {
  // 칩을 바꿔 고른 장소가 지도에서 빠져도 상세가 열려 있는 동안은 표식을 남긴다.
  const [detailFeature, setDetailFeature] = useState<FeatureSummary | null>(null);
  const detailFeatureId = detailFeature?.feature_id ?? null;
  const [shownPoiId, setShownPoiId] = useState(selectedPoiId);
  const poiPicked = shownPoiId !== selectedPoiId && selectedPoiId != null;
  if (shownPoiId !== selectedPoiId) setShownPoiId(selectedPoiId);
  if ((poiPicked || mobilePanelOpen) && (detailFeature != null || transport.detail != null)) {
    setDetailFeature(null);
    transport.closeDetail();
  }
  const { selectedId, points } = transport;
  const stationTrail = useStationTrail(detailFeatureId);
  const station = stationTrail.current ?? visitedStation;
  const coord = detailFeature?.coord;
  const placeLngLat: [number, number] | null | undefined =
    detailFeature != null
      ? coord && [coord.lon, coord.lat]
      : points.find((point) => point.id === selectedId)?.lngLat;
  useRevealFromDetail(
    mapRef,
    station?.featureId ?? detailFeatureId ?? selectedId,
    station ? station.lngLat : placeLngLat,
  );
  return { detailFeature, setDetailFeature, stationTrail, station };
}

function toFeaturePoint(feature: FeatureSummary): FeaturePoint | null {
  if (!feature.coord) return null;
  const style = resolveMarkerStyle({
    upstreamColor: feature.marker_color,
    upstreamIcon: feature.marker_icon,
    upstreamCategory: feature.category,
    upstreamKind: feature.kind,
  });
  return {
    id: feature.feature_id,
    lngLat: [feature.coord.lon, feature.coord.lat],
    feature,
    color: style.hex,
    icon: style.icon,
    category: style.category,
  };
}

/**
 * 보고 있는 역. 옮겨 간 역이 여행 장소이면 그 표식(`viewedPoi`)을, 아니면 지도 장소의 표식(`viewedStation`)을
 * 강조한다. 역 칩이 꺼졌거나 표식 목록에 없어도 그리고, 그 표식을 눌러 팝업만 열려 있는 동안에도 남긴다. 처음 고른 여행 장소는 `selectedPoiId`가 강조한다.
 */
function useViewedStation({
  station,
  detailFeature,
  selectedFeature,
  markerPoints,
  featurePoints,
}: {
  station: TrailStation | null | undefined;
  detailFeature: FeatureSummary | null;
  selectedFeature: FeatureSummary | null;
  markerPoints: MarkerPoint[];
  featurePoints: FeaturePoint[];
}): { viewedPoi: MarkerPoint | null; viewedStation: FeaturePoint | null } {
  return useMemo(() => {
    if (!station) {
      const root = detailFeature ?? selectedFeature;
      const shown =
        isStationCategory(root?.category) &&
        (detailFeature != null || !featurePoints.some(({ id }) => id === root?.feature_id));
      return { viewedPoi: null, viewedStation: shown && root ? toFeaturePoint(root) : null };
    }
    const viewedPoi = markerPoints.find(({ point }) => point.featureId === station.featureId);
    if (viewedPoi) return { viewedPoi, viewedStation: null };
    const listed = featurePoints.find(({ id }) => id === station.featureId);
    const feature = listed ? null : stationFeature(station);
    return { viewedPoi: null, viewedStation: listed ?? (feature && toFeaturePoint(feature)) };
  }, [detailFeature, featurePoints, markerPoints, selectedFeature, station]);
}

function useTripMapViewModel({
  apiKey = '',
  points,
  selectedPoiId = null,
  showFeatures = false,
  hiddenFeatureIds,
  canAddFeature = true,
  onSelectPoi,
  poiPopupOpen = selectedPoiId != null,
  poiDetailOpen = false,
  closePoiRef,
  showFuelRef,
  onPreviewPoi,
  mobilePanelOpen,
  detailCloseRequest = 0,
  onPreviewFeature,
  poiPreview,
  onMarkerContextMenu,
  onAddFeature,
  onCreatePoiAtCoordinate: createPoiAt,
  className,
  chrome = 'framed',
  showNavigationControls = true,
  overlaySide,
  transportLayers = false,
  overlayTopLeft,
  overlayTopLeftClassName = 'pointer-events-none absolute left-2 right-2 top-2 z-10',
  onBasemapStatus,
  onViewportBboxChange,
  showSelectedPoiPopup = true,
  weatherCardsByPoiId,
  dayDates,
  showMyLocation = false,
  focusRequest = 0,
  dayFocusRequest = 0,
  visitedStation,
}: TripMapViewProps) {
  // 해·달 화면을 보는 동안에는 길게 눌러도 장소를 더하지 않는다.
  const onCreatePoiAtCoordinate = useSky()?.target ? undefined : createPoiAt;
  const mapRef = useRef<MapLibreMap | null>(null);
  const overlayStackRef = useRef<HTMLDivElement | null>(null);
  const fitCleanupRef = useRef<(() => void) | null>(null);
  const featureAbortRef = useRef<AbortController | null>(null);
  const featureDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestFeatureRequestRef = useRef(0);
  // 묶음 확대 뒤 포커스(지도 캔버스)·알림(보이는 지점·묶음) — 탐색 지도와 같은 훅(#860).
  const {
    announcement: zoomAnnouncement,
    beginZoom: beginClusterZoom,
    requestToken: clusterZoomToken,
    settle: settleClusterZoom,
    cancel: cancelClusterZoom,
    clear: clearClusterZoom,
  } = useClusterZoomAnnouncement();
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStartRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const longPressCreatedAtRef = useRef(0);
  const [features, setFeatures] = useState<FeatureSummary[]>([]);
  const [featureClusters, setFeatureClusters] = useState<FeatureCluster[]>([]);
  // 지금 묶음이 휴게소만 센 것인가(묶음 응답에는 종류가 없다).
  const [restAreaClusters, setRestAreaClusters] = useState(false);
  const [forestTruncated, setForestTruncated] = useState(false);
  // 지금 확대 — 역·공항 칩 안내에 쓴다.
  const [mapZoom, setMapZoom] = useState<number | null>(null);
  const { selectedFeature, setSelectedFeature } = useTripFeatureSelection({
    selectedPoiId,
    mobilePanelOpen,
    hiddenFeatureIds,
  });
  const mobileLayout = useMobileWebLayout();
  const getMap = useCallback(() => mapRef.current, []);
  const userMovedRef = useRef(false);
  const markMoved = useCallback(() => {
    userMovedRef.current = true;
  }, []);
  const { trail, myLocation, beginMarkerMove } = useMapBack(getMap, markMoved);
  const { leave } = trail;
  // 따라가기와 지도 이동: 사용자가 고른 이동(목록에서 장소 선택)은 알려 따라가기를 끄고, 화면이 알아서 하는
  // 재맞춤(장소 목록 변경·패널 크기 변경)은 따라가는 동안 하지 않는다 — 둘이 지도를 번갈아 빼앗지 않게.
  const { notifyUserMove, isFollowing } = myLocation;
  // 여행 지도의 교통 레이어는 화면 범위가 아니라 여행 장소 반경(주유소 10 km·교통 돌발 20 km)이다.
  const transportNearPoints = useMemo(() => dedupeTransportNearPoints(points), [points]);
  const transport = useTransportLayers({
    active: transportLayers,
    nearPoints: transportNearPoints,
  });
  const transportVisible = transport.visible;
  const [closeRequest, setCloseRequest] = useState(detailCloseRequest);
  const closing = closeRequest !== detailCloseRequest;
  if (closing) setCloseRequest(detailCloseRequest);
  const { detailFeature, setDetailFeature, stationTrail, station } = useTripMapDetail({
    mapRef,
    transport,
    selectedPoiId,
    mobilePanelOpen: mobilePanelOpen || closing,
    visitedStation,
  });
  // fitToPoints가 읽는 값들 — 맞춤 함수가 바뀌어(=다시 맞춤) 사용자의 시점을 빼앗지 않게 ref로 둔다.
  const transportVisibleRef = useRef(transportVisible);
  const lastFitPointsRef = useRef<TripMapPoint[] | null>(null);
  const lastFitWithPanelRef = useRef(false);
  const { onViewportChange: transportViewportChange, openDetail: openTransportDetailRaw } =
    transport;
  // 분류 칩(탐색 지도와 같은 훅·칩 줄, 2026-12-01) — 지도 feature 레이어(`showFeatures`)의 in-bounds 조회만 거른다.
  // 여행 장소 마커는 칩과 상관없이 늘 보인다.
  const {
    filters,
    queryRef: filterQueryRef,
    savedRecommendations,
    restoreRecommendations,
    chipStatus,
    dismissChipHint,
    toggleKind,
    toggleGroup,
    selectRecommendations,
    selectForest,
    forestLabel,
    selectAll,
    selectNone,
  } = useExploreFilterChips(mapZoom, forestTruncated);
  // 지도 feature 조회 상태(칩 줄 아래 한 줄) — 탐색 지도의 불러오는 중·오류 줄과 같은 모양.
  const [featuresLoading, setFeaturesLoading] = useState(false);
  const [featuresError, setFeaturesError] = useState<string | null>(null);
  // 마지막으로 보낸(또는 받은) 조회의 키(zoom·bbox·실효 쿼리). 같은 화면·같은 칩이면 다시 부르지 않는다 — 맞춤이 낸
  // moveend·zoomend가 같은 범위를 거듭 부르거나, 오버레이 크기 변화가 조회를 되풀이하지 않게.
  const lastFeatureKeyRef = useRef<string | null>(null);
  // 여행 상세 지도는 가로로 돌린 휴대폰에서도 실제 열 높이를 따른다.
  const mapMinHeightClassName = chrome === 'flush' ? 'min-h-0' : 'min-h-[360px]';
  const surfaceClassName =
    chrome === 'flush'
      ? 'relative h-full min-h-0 overflow-hidden bg-canvas'
      : 'relative h-full min-h-[420px] overflow-hidden rounded-sm border border-hairline bg-canvas';

  const fetchFeaturesInBounds = useCallback(
    async (map: MapLibreMap, force = false) => {
      const query = filterQueryRef.current;
      if (query.empty) return;
      const zoom = clampZoom(map.getZoom());
      const bbox = boundsToBbox(map.getBounds(), zoom);
      const key = `${zoom}:${bbox}:${exploreFilterQueryKey(query)}`;
      if (!force && key === lastFeatureKeyRef.current) return;
      lastFeatureKeyRef.current = key;
      const requestId = latestFeatureRequestRef.current + 1;
      latestFeatureRequestRef.current = requestId;
      // 묶음 확대 알림 세대 — 누르기 전에 떠난 조회는 확대 뒤 화면을 알리지 않는다.
      const zoomToken = clusterZoomToken(map);
      featureAbortRef.current?.abort();

      const selection = exploreSelectionAtZoom(query, zoom);
      if (!selection) {
        // 고른 역·공항이 이 확대에서 모두 숨는다 — 조회하지 않고 비운다.
        setFeatures([]);
        setFeatureClusters([]);
        setFeaturesLoading(false);
        setFeaturesError(null);
        if (zoomToken) settleClusterZoom(zoomToken);
        return;
      }
      const { restAreaClusters: onlyRestAreas, ...categories } = selection;

      const controller = new AbortController();
      featureAbortRef.current = controller;
      setFeaturesLoading(true);
      try {
        const data = await featureApi(apiClient).inBounds(
          {
            bbox,
            zoom,
            limit: query.recommendations?.length || zoom === 12 || zoom === 13 ? 2000 : 300,
            ...(query.kinds.length > 0 ? { kinds: [...query.kinds] } : {}),
            ...(query.recommendations?.length ? { recommendations: query.recommendations } : {}),
            ...categories,
          },
          { signal: controller.signal },
        );
        if (requestId !== latestFeatureRequestRef.current) return;
        // 빠진 출처가 있으면 다음 이동에서 다시 부른다.
        if (data.degraded_sources?.length) lastFeatureKeyRef.current = null;
        setFeatures(data.items);
        setFeatureClusters(data.clusters);
        setRestAreaClusters(onlyRestAreas);
        setForestTruncated(!!data.forest_truncated);
        if (zoomToken) settleClusterZoom(zoomToken);
        setFeaturesError(partialFeaturesMessage(data));
      } catch (err) {
        if (isAbortError(err) || requestId !== latestFeatureRequestRef.current) return;
        // 실패 — 기다리던 확대 알림을 지워 나중의 보통 이동이 "확대됨"을 알리지 않게 한다.
        cancelClusterZoom(zoomToken);
        // 실패한 범위는 다음 이동에서 다시 부른다.
        lastFeatureKeyRef.current = null;
        // 지도 feature layer는 보조 정보라 실패해도 여행 지도 자체를 막지 않는다 — 비우고 한 줄로 알린다.
        setFeatures([]);
        setFeatureClusters([]);
        setFeaturesError(publicErrorText(err, '지도 장소를 불러오지 못했습니다.'));
      } finally {
        setFeaturesLoading((current) =>
          requestId === latestFeatureRequestRef.current ? false : current,
        );
      }
    },
    [cancelClusterZoom, clusterZoomToken, filterQueryRef, settleClusterZoom],
  );

  const includeFeatures = showFeatures && !isExploreFilterEmpty(filters);
  const scheduleFeatureFetch = useCallback(
    (map: MapLibreMap) => {
      // 칩을 모두 꺼 조회하지 않는 동안에도 안내는 지금 확대를 본다.
      setMapZoom(clampZoom(map.getZoom()));
      if (!includeFeatures) return;
      if (featureDebounceRef.current) clearTimeout(featureDebounceRef.current);
      featureDebounceRef.current = setTimeout(
        () => void fetchFeaturesInBounds(map),
        FEATURE_DEBOUNCE_MS,
      );
    },
    [fetchFeaturesInBounds, includeFeatures],
  );

  // includeFeatures가 꺼지면 feature 상태를 리셋한다.
  const [prevShowFeatures, setPrevShowFeatures] = useState(includeFeatures);
  if (includeFeatures !== prevShowFeatures) {
    setPrevShowFeatures(includeFeatures);
    if (!includeFeatures) {
      setFeatures([]);
      setFeatureClusters([]);
      setFeaturesLoading(false);
      setFeaturesError(null);
      setSelectedFeature(null);
    }
  }

  // ref(진행 중인 요청 취소)는 render 중에 접근할 수 없으므로 effect로 유지한다.
  useEffect(() => {
    if (!includeFeatures) {
      if (featureDebounceRef.current) clearTimeout(featureDebounceRef.current);
      latestFeatureRequestRef.current += 1;
      featureAbortRef.current?.abort();
      lastFeatureKeyRef.current = null;
    } else if (mapRef.current) {
      // 빈 상태에서 칩을 켜도 카메라는 그대로라 moveend를 기다릴 수 없다.
      scheduleFeatureFetch(mapRef.current);
    }
  }, [includeFeatures, scheduleFeatureFetch]);

  useEffect(() => {
    return () => {
      fitCleanupRef.current?.();
      featureAbortRef.current?.abort();
      if (featureDebounceRef.current) clearTimeout(featureDebounceRef.current);
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);

  const fitToPoints = useCallback(
    (map: MapLibreMap) => {
      lastFitPointsRef.current = points;
      // 내 위치를 따라가는 중에는 자동 맞춤을 하지 않는다(따라가기는 유지) — 따라가기를 끄면 다음 맞춤 계기부터
      // 다시 맞춘다. 이 목록은 맞춘 것으로 친다(따라가기를 끈 순간 지난 변경으로 지도를 빼앗지 않게).
      if (isFollowing()) return;
      // 맞춤이 시점을 새로 정했다 — 그 전의 사용자 이동은 더는 지킬 시점이 아니다.
      userMovedRef.current = false;
      const bounds = pointsBounds(points);
      if (!bounds) return;
      // 패널 크기 변경 직후에는 ResizeObserver보다 먼저 새 여백을 적용한다(#686).
      syncMapSize(map);
      // 위쪽 여백은 지도 위 장소 검색 줄 아래로 — 북쪽 핀이 그 밑에 숨지 않게. 여백은 핀
      // 앵커(아래 꼭짓점) 자리라 핀 머리 높이도 더한다. 기준 높이는 maplibre가 맞춤을 검사하는
      // 지도 컨테이너다.
      const container = map.getContainer().getBoundingClientRect();
      const stack = overlayStackRef.current;
      // 데스크톱은 왼쪽에 떠 있는 여행 패널·장소 상세만큼 왼쪽 여백을 더한다.
      const inset = fitLeftInset(map.getContainer());
      const padding = withLeftInset(
        fitPaddingForOverlay(container, fitOverlayRect(stack), TRIP_MAP_PIN_HEIGHT),
        container.width,
        inset,
      );
      const panel = fitPanelRect(stack);
      lastFitWithPanelRef.current = panel != null;
      const bottom = fitBottomRect(map.getContainer());
      const only = points[0];
      if (points.length === 1 && only) {
        // 핀 하나는 가운데에 두되, 위·아래 여백 차이의 절반만큼 내려 검색 줄과 겹치지 않게. 교통
        // 패널이 가운데 열까지 덮으면(모바일) 패널 아래를 기준으로 한다.
        const centerX = container.left + (inset + container.width) / 2;
        const half = TRIP_MAP_MARKER_SIZE / 2;
        const panelCoversCenter =
          panel != null && panel.left < centerX + half && panel.right > centerX - half;
        const singlePadding = fitPaddingForOverlay(
          container,
          panel && panelCoversCenter ? panel : fitOverlayRect(stack),
          TRIP_MAP_PIN_HEIGHT,
          bottom && bottom.left < centerX + half && bottom.right > centerX - half ? bottom : null,
        );
        moveMap(map, 'flyTo', {
          center: [only.lon, only.lat],
          zoom: 13,
          offset: [inset / 2, (singlePadding.top - singlePadding.bottom) / 2],
        });
        return;
      }
      const lngLatBounds: [[number, number], [number, number]] = [
        [bounds.west, bounds.south],
        [bounds.east, bounds.north],
      ];
      fitBoundsClear(map, lngLatBounds, padding, container.height);
      // 교통 정보 패널(왼쪽 열) 밑에 핀이 들어가면 패널 아래까지 한 번 더 맞춘다. animate:false라
      // fitBounds가 바로 적용돼 project가 맞춘 뒤 위치를 준다.
      let topOverlay = fitOverlayRect(stack);
      let bottomOverlay = null;
      // 한쪽을 피한 재맞춤이 반대쪽 핀을 옮길 수 있어 상하 제한을 누적한다.
      for (let pass = 0; pass < 2; pass += 1) {
        const overlaps = (rect: NonNullable<typeof panel>) =>
          points.some((point) => {
            const at = map.project([point.lon, point.lat]);
            return pinBoxIntersects(
              container.left + at.x,
              container.top + at.y,
              TRIP_MAP_MARKER_SIZE,
              TRIP_MAP_PIN_HEIGHT,
              rect,
            );
          });
        let changed = false;
        if (panel && topOverlay !== panel && overlaps(panel)) {
          topOverlay = panel;
          changed = true;
        }
        if (bottom && !bottomOverlay && overlaps(bottom)) {
          bottomOverlay = bottom;
          changed = true;
        }
        if (!changed) break;
        fitBoundsClear(
          map,
          lngLatBounds,
          withLeftInset(
            fitPaddingForOverlay(container, topOverlay, TRIP_MAP_PIN_HEIGHT, bottomOverlay),
            container.width,
            inset,
          ),
          container.height,
        );
      }
    },
    [points, isFollowing],
  );

  const fitToPointsRef = useRef(fitToPoints);
  useEffect(() => {
    fitToPointsRef.current = fitToPoints;
  }, [fitToPoints]);

  const onViewportBboxChangeRef = useRef(onViewportBboxChange);
  useEffect(() => {
    onViewportBboxChangeRef.current = onViewportBboxChange;
  }, [onViewportBboxChange]);
  const reportViewport = useCallback((map: MapLibreMap) => {
    onViewportBboxChangeRef.current?.(viewportSearchBias(map.getBounds()));
  }, []);

  const handleLoad = useCallback(
    (map: MapLibreMap) => {
      mapRef.current = map;
      fitCleanupRef.current?.();
      // moveend보다 먼저 기록해 드래그 도중 늦은 UI 응답이 시점을 되돌리지 않게 한다.
      const markUserMove = (event: { originalEvent?: unknown }) => {
        if (!event.originalEvent) return;
        noteUserMapMove();
        userMovedRef.current = true;
      };
      const unbindTap = bindMarkerTap(map);
      map.on('movestart', markUserMove);
      fitToPoints(map);
      const stack = overlayStackRef.current;
      let observer: ResizeObserver | null = null;
      let mutations: MutationObserver | null = null;
      if (stack && typeof ResizeObserver !== 'undefined') {
        let previousLayout = '';
        observer = new ResizeObserver(() => {
          if (userMovedRef.current || stack.querySelector('input')?.value.trim()) return;
          const anchor = fitOverlayRect(stack);
          const panel = fitPanelRect(stack);
          const bottom = fitBottomRect(map.getContainer());
          const container = map.getContainer().getBoundingClientRect();
          const layout = JSON.stringify([
            anchor?.bottom,
            panel?.left,
            panel?.right,
            panel?.top,
            panel?.bottom,
            bottom?.top,
            container.width,
            container.height,
          ]);
          if (layout === previousLayout) return;
          previousLayout = layout;
          fitToPointsRef.current(map);
        });
        const observed = new Set<Element>();
        const observePanels = () => {
          const targets = new Set<Element>([
            stack,
            map.getContainer(),
            ...stack.querySelectorAll('[data-map-fit-panel]'),
          ]);
          for (const element of observed) {
            if (!targets.has(element)) {
              observer?.unobserve(element);
              observed.delete(element);
            }
          }
          for (const element of targets) {
            if (!observed.has(element)) {
              observer?.observe(element);
              observed.add(element);
            }
          }
        };
        observePanels();
        // 스택 외곽이 max-height로 고정돼도 나중에 나타난 실제 패널을 관찰한다.
        mutations = new MutationObserver(observePanels);
        mutations.observe(stack, { childList: true, subtree: true });
      }
      fitCleanupRef.current = () => {
        observer?.disconnect();
        mutations?.disconnect();
        unbindTap();
        map.off('movestart', markUserMove);
      };
      scheduleFeatureFetch(map);
      transportViewportChange(map);
      reportViewport(map);
    },
    [fitToPoints, scheduleFeatureFetch, transportViewportChange, reportViewport],
  );

  const handleViewportChange = useCallback(
    (map: MapLibreMap, userMove: boolean) => {
      // **사용자가** 지도를 움직이면 보이는 죽은 탭 안내를 내린다(낭독기 전용 알림은 남긴다). 맞춤(fitBounds·flyTo —
      // originalEvent 없음)은 내리지 않는다 — 안내가 뜨며 오버레이가 자라 다시 맞춘 이동이 그 안내를 지우면 안 된다.
      if (userMove) dismissChipHint();
      // 맞춤 뒤에도 새 범위의 장소는 불러야 한다 — 같은 범위·같은 칩이면 fetchFeaturesInBounds가 거른다.
      scheduleFeatureFetch(map);
      transportViewportChange(map);
      reportViewport(map);
    },
    [dismissChipHint, scheduleFeatureFetch, transportViewportChange, reportViewport],
  );

  /** 칩이 실효 쿼리를 바꿨다(`useExploreFilterChips`) — 맞지 않게 된 feature popup을 닫고 곧바로 다시 조회한다. */
  const handleFilterQueryChange = useCallback(
    (query: ExploreFilterQuery | null) => {
      if (query == null) return;
      clearClusterZoom();
      const matches = (feature: FeatureSummary) =>
        explorePointMatchesQuery(
          {
            featureKind: feature.kind,
            category: feature.category,
            forestGroup: feature.forest_group,
          },
          query,
        );
      // 여행 지도의 feature popup은 늘 지도 마커에서 고른 것이다 — 새 선택에 맞지 않으면 닫는다('전체'는 닫는 근거가
      // 아니다). 여행 장소 선택은 칩과 상관없다.
      setSelectedFeature((current) => (current && !matches(current) ? null : current));
      // 새 응답 전까지 맞지 않는 마커를 바로 내리고, 이전 선택의 추천 건수를 숨긴다.
      setFeatures((current) => current.filter(matches));
      // 묶음은 개수뿐이라 새 선택에 맞는지 알 수 없다 — 새 응답이 다시 채운다.
      setFeatureClusters([]);
      // 디바운스 없이 바로 다시 조회한다 — 칩은 한 번 누르는 동작이다. 대기 중인 화면 이동 조회는 같은 값을 다시
      // 부르므로 거둔다.
      const map = mapRef.current;
      if (!map || !showFeatures || query.empty) return;
      if (featureDebounceRef.current) clearTimeout(featureDebounceRef.current);
      void fetchFeaturesInBounds(map);
    },
    [clearClusterZoom, fetchFeaturesInBounds, setSelectedFeature, showFeatures],
  );
  /** 오류 줄의 "다시 불러오기" — 같은 범위라도 다시 부른다. */
  const retryFeatures = useCallback(() => {
    const map = mapRef.current;
    if (map && includeFeatures) void fetchFeaturesInBounds(map, true);
  }, [fetchFeaturesInBounds, includeFeatures]);
  useRestoreRecommendations(restoreRecommendations, handleFilterQueryChange, showFeatures);
  const toggleKindFilter = useCallback(
    (kind: ExploreKindFilter) => handleFilterQueryChange(toggleKind(kind)),
    [handleFilterQueryChange, toggleKind],
  );
  const selectAllPlaces = useCallback(
    () => handleFilterQueryChange(selectAll()),
    [handleFilterQueryChange, selectAll],
  );
  const selectNoPlaces = useCallback(
    () => handleFilterQueryChange(selectNone()),
    [handleFilterQueryChange, selectNone],
  );

  const lastDayFocus = useRef(dayFocusRequest);
  // POI 목록이 바뀌면 경계 재조정. 교통 패널은 상태 조회 뒤에 나타나므로 보이게 되면 한 번 더
  // 맞추되, 그 사이 사용자가 지도를 움직였으면 시점을 빼앗지 않는다.
  useEffect(() => {
    transportVisibleRef.current = transportVisible;
    const map = mapRef.current;
    if (!map) return;
    const dayChosen = lastDayFocus.current !== dayFocusRequest;
    lastDayFocus.current = dayFocusRequest;
    if (dayChosen && points.length > 0) notifyUserMove();
    if (dayChosen || lastFitPointsRef.current !== points) {
      userMovedRef.current = false;
      fitToPoints(map);
    } else if (transportVisible && !lastFitWithPanelRef.current && !userMovedRef.current) {
      fitToPoints(map);
    }
  }, [dayFocusRequest, fitToPoints, notifyUserMove, points, transportVisible]);

  const markerPoints = useMemo<MarkerPoint[]>(
    () => points.map((p) => ({ id: p.poiId, lngLat: [p.lon, p.lat], point: p })),
    [points],
  );

  const featurePoints = useMemo<FeaturePoint[]>(
    () =>
      features.flatMap((feature) =>
        isPlannedFeature(hiddenFeatureIds, feature) ? [] : (toFeaturePoint(feature) ?? []),
      ),
    [features, hiddenFeatureIds],
  );
  const { viewedPoi, viewedStation } = useViewedStation({
    station,
    detailFeature,
    selectedFeature,
    markerPoints,
    featurePoints,
  });

  // 묶음은 칩으로 분류를 고른 때만 그린다 — 사용자가 그 분류를 보겠다고 한 것이다. '전체'의 지도 장소는 여행 장소 곁의
  // 보조 정보라 낮은 줌에서 묶음 거품으로 여행 지도를 덮지 않는다(지금까지와 같다).
  const chipFiltered = !filters.all;
  const shownFeatureClusters = useMemo(
    () => (chipFiltered ? featureClusters : []),
    [chipFiltered, featureClusters],
  );
  const featureClusterPoints = useMemo<ServerClusterBubblePoint[]>(
    () =>
      shownFeatureClusters.map((cluster) => ({
        id: `cluster:${cluster.cluster_key}`,
        lngLat: [cluster.coord.lon, cluster.coord.lat],
        count: cluster.feature_count,
        restArea: restAreaClusters,
      })),
    [restAreaClusters, shownFeatureClusters],
  );

  const toggleGroupFilter = useCallback(
    (group: ExploreCategoryGroup) =>
      handleFilterQueryChange(
        toggleGroup(group, () =>
          revealIndividualMarkers(
            mapRef.current,
            beginMarkerMove,
            isRestAreaCategory(group) ? [...featurePoints, ...featureClusterPoints] : undefined,
          ),
        ),
      ),
    [handleFilterQueryChange, toggleGroup, beginMarkerMove, featurePoints, featureClusterPoints],
  );

  /**
   * 묶음 거품(서버 묶음·일정 핀·지도 장소 클라이언트 묶음) → 그 자리로 확대(사용자가 고른 이동이라 따라가기를 끄고, 늦은 재맞춤이
   * 되돌리지 않게 한다). 누른 거품은 사라지므로 포커스는 지도 캔버스로, 새 상태를 알린다 — 지도 장소 층이 있으면 다음 조회에서,
   * 없으면 이동이 끝날 때 화면 안 일정 장소 수로(#860).
   */
  const zoomIntoCluster = useCallback(
    (lngLat: [number, number], expansionZoom: number | null) => {
      const map = mapRef.current;
      if (!map) return;
      beginMarkerMove();
      leave();
      setSelectedFeature(null);
      const zoom = markerClusterZoom(map.getZoom(), expansionZoom);
      moveMap(map, 'flyTo', beginClusterZoom(map, lngLat, zoom, !includeFeatures));
    },
    [beginClusterZoom, beginMarkerMove, includeFeatures, leave, setSelectedFeature],
  );

  const selected = useMemo(
    () => points.find((p) => p.poiId === selectedPoiId) ?? null,
    [points, selectedPoiId],
  );
  const selectedResolutionNotice = selected
    ? featureResolutionNotice(selected.featureResolutionState)
    : null;

  // 외부에서 POI 를 선택하면 해당 위치로 이동. 고른 장소·포커스 요청이 그대로인 재실행(장소 목록을 다시 받아
  // `selected` 참조만 바뀜, 일자를 숨겼다 다시 보여 고른 장소가 지도 목록에서 잠깐 빠졌다 돌아옴)은 사용자 선택이
  // 아니므로 따라가는 중이면 옮기지 않는다. 사용자 선택은 **선택 id(`selectedPoiId`)·포커스 요청**으로만 가른다.
  useTrailOwners(
    trail,
    selectedFeature != null || poiPopupOpen,
    detailFeature != null || transport.detail != null || poiDetailOpen,
  );
  useHoldWhileOpen(myLocation.holdWhileLocating, [
    selectedFeature?.feature_id,
    selectedPoiId,
    detailFeature?.feature_id,
    transport.selectedId,
  ]);
  const placeOpen = poiPopupOpen || poiDetailOpen;
  const previewing = mobileLayout && poiPreview?.poi_id === selectedPoiId;
  const lastFocusRef = useRef<{ poiId: string; focusRequest: number } | null>(null);
  const { close: closeSpot } = trail;
  useEffect(() => {
    if (!closePoiRef) return;
    closePoiRef.current = (toMap) => {
      closeSpot();
      if (toMap) focusAfterClose(mapRef.current, `poi:${selectedPoiId}`);
    };
  }, [closePoiRef, closeSpot, selectedPoiId]);
  const { show: showTransport } = transport;
  useEffect(() => {
    if (showFuelRef) showFuelRef.current = () => showTransport('fuel_station');
  }, [showFuelRef, showTransport]);
  useEffect(() => {
    // 사용자가 선택을 풀면 잊는다 — 같은 장소를 다시 고르는 것도 고른 이동이다. 목록 가시성 때문에 `selected`가
    // 잠깐 null이 되는 것은 선택 해제가 아니다.
    if (selectedPoiId == null) lastFocusRef.current = null;
  }, [selectedPoiId]);
  useEffect(() => {
    if (selected && mapRef.current) {
      const last = lastFocusRef.current;
      const chosen = last?.poiId !== selected.poiId || last.focusRequest !== focusRequest;
      lastFocusRef.current = { poiId: selected.poiId, focusRequest };
      if (chosen) notifyUserMove();
      else if (isFollowing()) return;
      // 사용자가 고른 장소로 가는 이동 — 늦게 나타난 교통 패널의 재맞춤이 되돌리지 않게.
      userMovedRef.current = true;
      // 측위 대기 중에도 선택 의도를 알리되 미리보기와, 닫은 뒤 강조만 남은 장소는 지금 지도를 유지한다.
      if (previewing || !placeOpen) return;
      const map = mapRef.current;
      const container = map.getContainer().getBoundingClientRect();
      const stack = overlayStackRef.current;
      // 왼쪽 패널들에 가려지지 않은 지도의 가운데로 옮긴다.
      const inset = fitLeftInset(map.getContainer());
      const centerX = container.left + (inset + container.width) / 2;
      const half = TRIP_MAP_MARKER_SIZE / 2;
      const panel = fitPanelRect(stack);
      const bottom = fitBottomRect(map.getContainer());
      const coversCenter = (rect: NonNullable<typeof panel>) =>
        rect.left < centerX + half && rect.right > centerX - half;
      const padding = fitPaddingForOverlay(
        container,
        panel && coversCenter(panel) ? panel : fitOverlayRect(stack),
        TRIP_MAP_PIN_HEIGHT,
        bottom && coversCenter(bottom) ? bottom : null,
      );
      moveMap(map, 'flyTo', {
        center: [selected.lon, selected.lat],
        offset: [
          inset / 2,
          (inset > 0 ? null : tightMiddleOffset(map.getContainer(), bottom)) ??
            (padding.top - padding.bottom) / 2,
        ],
      });
    }
  }, [selected, focusRequest, notifyUserMove, isFollowing, previewing, placeOpen]);

  const coordFromClientPoint = useCallback((clientX: number, clientY: number) => {
    const map = mapRef.current;
    if (!map) return null;
    const rect = map.getCanvas().getBoundingClientRect();
    const lngLat = map.unproject([clientX - rect.left, clientY - rect.top]);
    const coord = { lon: lngLat.lng, lat: lngLat.lat };
    return isKoreaCoord(coord) ? coord : null;
  }, []);

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  }, []);

  const handleTouchStart = useCallback(
    (event: TouchEvent<HTMLDivElement>) => {
      if (!onCreatePoiAtCoordinate || event.touches.length !== 1) return;
      if (ignoreLongPressTarget(event.target)) return;
      const touch = event.touches[0];
      if (!touch) return;

      clearLongPress();
      longPressStartRef.current = { clientX: touch.clientX, clientY: touch.clientY };
      longPressTimerRef.current = setTimeout(() => {
        const start = longPressStartRef.current;
        if (!start) return;
        const coord = coordFromClientPoint(start.clientX, start.clientY);
        if (coord) {
          longPressCreatedAtRef.current = Date.now();
          onCreatePoiAtCoordinate(coord);
        }
        clearLongPress();
      }, 650);
    },
    [clearLongPress, coordFromClientPoint, onCreatePoiAtCoordinate],
  );

  const handleTouchMove = useCallback(
    (event: TouchEvent<HTMLDivElement>) => {
      const start = longPressStartRef.current;
      const touch = event.touches[0];
      if (!start || !touch) return;
      const moved = Math.hypot(touch.clientX - start.clientX, touch.clientY - start.clientY);
      if (moved > 10) clearLongPress();
    },
    [clearLongPress],
  );

  const openCoordinatePoiDialog = useCallback(
    (coord: { lon: number; lat: number }) => {
      if (isKoreaCoord(coord)) onCreatePoiAtCoordinate?.(coord);
    },
    [onCreatePoiAtCoordinate],
  );

  const handleMouseDown = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (!onCreatePoiAtCoordinate || event.button !== 2) return;
      if (ignoreLongPressTarget(event.target)) return;
      const coord = coordFromClientPoint(event.clientX, event.clientY);
      if (!coord) return;
      event.preventDefault();
      longPressCreatedAtRef.current = Date.now();
      openCoordinatePoiDialog(coord);
    },
    [coordFromClientPoint, onCreatePoiAtCoordinate, openCoordinatePoiDialog],
  );

  // transport 상세를 열면 feature 팝업을 닫는다(팝업이 동시에 둘 뜨지 않게).
  const openTransportDetail = useCallback(
    (target: TransportDetailTarget) => {
      setSelectedFeature(null);
      setDetailFeature(null);
      onSelectPoi?.(null);
      openTransportDetailRaw(target);
    },
    [openTransportDetailRaw, onSelectPoi, setDetailFeature, setSelectedFeature],
  );

  return {
    renderBranch: 'render0' as const,
    trail,
    picked: [selectedPoiId, selectedFeature?.feature_id, focusRequest, dayFocusRequest].join(),
    beginMarkerMove,
    poiPopupOpen,
    poiDetailOpen,
    apiKey,
    canAddFeature,
    className,
    clearLongPress,
    detailFeature,
    station,
    viewedPoi,
    viewedStation,
    stationTrail,
    featurePoints,
    featureClusterPoints,
    shownFeatureClusters,
    zoomIntoCluster,
    zoomAnnouncement,
    handleLoad,
    handleMouseDown,
    handleTouchMove,
    handleTouchStart,
    handleViewportChange,
    longPressCreatedAtRef,
    mapMinHeightClassName,
    markerPoints,
    mobileLayout,
    onAddFeature,
    onCreatePoiAtCoordinate,
    onMarkerContextMenu,
    onSelectPoi,
    onPreviewPoi,
    onPreviewFeature,
    poiPreview,
    openCoordinatePoiDialog,
    overlayStackRef,
    overlayTopLeft,
    overlayTopLeftClassName,
    onBasemapStatus,
    points,
    selected,
    selectedFeature,
    selectedPoiId,
    selectedResolutionNotice,
    setDetailFeature,
    setSelectedFeature,
    showFeatures,
    showNavigationControls,
    overlaySide,
    showSelectedPoiPopup,
    surfaceClassName,
    transport,
    openTransportDetail,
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
    featuresLoading,
    featuresError,
    retryFeatures,
    userMovedRef,
    weatherCardsByPoiId,
    dayDates,
    getMap,
    myLocation,
    showMyLocation,
  };
}

type TripMapViewView0Model = Extract<
  ReturnType<typeof useTripMapViewModel>,
  { renderBranch: 'render0' }
>;
/** 여행 장소 하나의 표식. */
function TripPoiMarker({
  marker,
  highlighted,
  viewModel,
}: {
  marker: MarkerPoint;
  highlighted: boolean;
  viewModel: TripMapViewView0Model;
}) {
  const {
    onMarkerContextMenu,
    onPreviewPoi,
    onSelectPoi,
    setSelectedFeature,
    dayDates,
    weatherCardsByPoiId,
  } = viewModel;
  const resolutionNotice = featureResolutionNotice(marker.point.featureResolutionState);
  return (
    <CirclePlaceMarker
      lngLat={marker.lngLat}
      icon={
        <span className="relative flex items-center justify-center">
          <MakiIcon icon={marker.point.icon} size={TRIP_MAP_ICON_SIZE} />
          {marker.point.stopNumber && (
            <span
              data-testid="trip-stop-number"
              className="absolute -left-3 -top-3 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-canvas bg-ink px-0.5 text-xs font-bold tabular-nums text-canvas shadow-card"
            >
              {marker.point.stopNumber}
            </span>
          )}
        </span>
      }
      color={marker.point.color}
      size={TRIP_MAP_MARKER_SIZE}
      label={marker.point.title}
      weather={{
        card: weatherCardsByPoiId?.[marker.point.poiId],
        date: dayDates?.[marker.point.dayIndex],
      }}
      className="trip-map-marker"
      // 이름은 라벨로 늘 보인다 — hover 상자는 확인 필요 안내가 있을 때만 띄운다.
      title={resolutionNotice ? `${marker.point.title} (${resolutionNotice})` : undefined}
      selected={highlighted}
      zIndex={markerZIndex(highlighted)}
      highlighted={marker.point.featureResolutionState === 'missing'}
      ariaLabel={
        marker.point.stopNumber
          ? marker.point.title +
            ', ' +
            marker.point.dayIndex +
            '일차 ' +
            marker.point.stopNumber +
            '번째'
          : marker.point.title
      }
      interactionId={'poi:' + marker.point.poiId}
      onClick={() => {
        setSelectedFeature(null);
        if (onPreviewPoi) onPreviewPoi(marker.point.poiId);
        else onSelectPoi?.(marker.point.poiId);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onMarkerContextMenu?.(marker.point.poiId);
      }}
    />
  );
}

function TripMapViewView0({ viewModel }: { viewModel: TripMapViewView0Model }) {
  const {
    apiKey,
    className,
    clearLongPress,
    station,
    viewedPoi,
    viewedStation,
    featurePoints,
    featureClusterPoints,
    zoomIntoCluster,
    zoomAnnouncement,
    handleLoad,
    handleMouseDown,
    handleTouchMove,
    handleTouchStart,
    handleViewportChange,
    longPressCreatedAtRef,
    mapMinHeightClassName,
    markerPoints,
    onCreatePoiAtCoordinate,
    onSelectPoi,
    onPreviewFeature,
    openCoordinatePoiDialog,
    openTransportDetail,
    overlayTopLeft,
    onBasemapStatus,
    selectedFeature,
    selectedPoiId,
    setDetailFeature,
    setSelectedFeature,
    showFeatures,
    showNavigationControls,
    surfaceClassName,
    transport,
    userMovedRef,
    myLocation,
    showMyLocation,
  } = viewModel;
  const picker = usePlacePicker(
    featurePoints,
    (p) => p.feature.name,
    (p) => {
      onSelectPoi?.(null);
      setDetailFeature(null);
      transport.closeDetail();
      onPreviewFeature?.();
      myLocation.notifyUserMove();
      userMovedRef.current = true;
      setSelectedFeature(p.feature);
    },
    selectedFeature?.feature_id,
  );
  const basemap = useMapBasemap();
  const stackStatus = overlayTopLeft != null ? basemap.onBasemapStatus : undefined;
  const { clustered: clusteredFeaturePoints, single: singleFeaturePoints } = useMemo(
    () => splitUnclustered(featurePoints.filter((point) => point.id !== viewedStation?.id)),
    [featurePoints, viewedStation],
  );
  const clusteredPois = useMemo(
    () => (viewedPoi ? markerPoints.filter((marker) => marker !== viewedPoi) : markerPoints),
    [markerPoints, viewedPoi],
  );
  // 옆 역을 보는 동안 처음 고른 여행 장소를 강조하지 않는다.
  const highlightedPoiId = station ? viewedPoi?.point.poiId : selectedPoiId;
  const renderPoi = (marker: MarkerPoint) => (
    <TripPoiMarker
      key={marker.point.poiId}
      marker={marker}
      highlighted={marker.point.poiId === highlightedPoiId}
      viewModel={viewModel}
    />
  );
  const renderFeature = (marker: FeaturePoint) => (
    <CirclePlaceMarker
      key={marker.feature.feature_id}
      lngLat={marker.lngLat}
      icon={<MakiIcon icon={marker.icon} size={FEATURE_ICON_SIZE} />}
      color={marker.color}
      size={FEATURE_MARKER_SIZE}
      className="trip-map-feature-marker"
      zIndex={markerZIndex(!station && selectedFeature?.feature_id === marker.feature.feature_id)}
      // 터치 뒤에도 마우스 올림 상태가 남을 수 있다. 선택한 장소의 이름은 카드에서만 보여 준다.
      title={
        viewModel.mobileLayout || selectedFeature?.feature_id === marker.feature.feature_id
          ? undefined
          : picker.label(marker)
      }
      ariaLabel={picker.label(marker)}
      interactionId={'feature:' + marker.feature.feature_id}
      onClick={() => picker.choose(marker)}
      onContextMenu={(event) => event.preventDefault()}
    />
  );
  // 선택 popup이 비킬 오버레이(검색·교통 패널 등 `data-map-overlay`)를 찾는 지도 화면 상자.
  const [surfaceEl, setSurfaceEl] = useState<HTMLDivElement | null>(null);
  // 한 화면에 여행 지도가 둘일 수 있다(공유 보기 등) — 도착점 id를 겹치지 않게.
  const markerSkipTargetId = `trip-map-marker-skip-target-${useId().replace(/:/g, '')}`;
  return (
    <div className={className} data-testid="trip-map">
      <div
        ref={setSurfaceEl}
        className={surfaceClassName}
        data-testid="trip-map-surface"
        onMouseDownCapture={handleMouseDown}
        onFocus={(event) => revealFocusedMarker(viewModel.getMap(), event)}
        onContextMenuCapture={(event) => {
          if (onCreatePoiAtCoordinate && !ignoreLongPressTarget(event.target)) {
            event.preventDefault();
          }
        }}
        onTouchStartCapture={handleTouchStart}
        onTouchMoveCapture={handleTouchMove}
        onTouchEndCapture={clearLongPress}
        onTouchCancelCapture={clearLongPress}
      >
        {/* 지도 위 오버레이는 DOM에서 지도보다 **먼저** 둔다 — 키보드 Tab이 캔버스와 마커들을 다 지나야
            검색창에 닿지 않게(위치는 absolute·z-10이라 보이는 모습은 같다). `data-map-overlay`는 길게
            누르기/우클릭 "여기에 장소 추가" 제스처가 오버레이 위에서 시작되지 않게 한다. */}
        {/* 뒤로 가기의 단계 — 먼저 그린 것이 아래다. */}
        {picker.dialog}
        <MapTrailLayers trail={viewModel.trail} />
        <TripMapOverlayStack viewModel={viewModel} basemapNotice={basemap.notice} />
        {/* 지도 표식 건너뛰기(#860) — 표식 층 바로 앞, 도착점은 표식 층 바로 뒤. */}
        <MapMarkerSkipLink targetId={markerSkipTargetId} />
        <VWorldMap
          onBasemapStatus={onBasemapStatus ?? stackStatus}
          apiKey={apiKey}
          center={DEFAULT_CENTER}
          zoom={DEFAULT_ZOOM}
          traveler
          navigation={false}
          scale
          geolocate={false}
          animateCameraChanges
          onLoad={handleLoad}
          onMoveEnd={(event) => {
            // 사용자가 끌거나 휠로 움직인 것(originalEvent 있음) — 패널이 늦게 나타나도 다시 맞추지 않는다.
            if (event.originalEvent) userMovedRef.current = true;
            handleViewportChange(event.target as MapLibreMap, event.originalEvent != null);
          }}
          onZoomEnd={(event) => {
            if (event.originalEvent) userMovedRef.current = true;
            handleViewportChange(event.target as MapLibreMap, event.originalEvent != null);
          }}
          onContextMenu={
            onCreatePoiAtCoordinate
              ? (event, context) => {
                  event.preventDefault();
                  if (context.source !== 'map' || context.defaultPrevented) return;
                  if (Date.now() - longPressCreatedAtRef.current < 1000) return;
                  openCoordinatePoiDialog({ lon: event.lngLat.lng, lat: event.lngLat.lat });
                }
              : undefined
          }
          errorFallback={(state) => (
            <MapFallback state={state} minHeightClassName={mapMinHeightClassName} />
          )}
          loadingSkeleton={<MapLoadingSkeleton minHeightClassName={mapMinHeightClassName} />}
          className={`h-full ${mapMinHeightClassName}`}
          unsupportedTileFallback={{ label: 'VWorld tile' }}
        >
          <HeritageZoneLayer onMove={viewModel.beginMarkerMove} />
          <ClusterLayer
            points={clusteredPois}
            radius={28}
            maxZoom={MARKER_CLUSTER_MAX_ZOOM}
            renderCluster={(cluster, count, index) => (
              <ClientClusterBubble
                cluster={cluster}
                count={count}
                index={index}
                onZoomInto={zoomIntoCluster}
              />
            )}
            renderMarker={(clusterPoint) => renderPoi(clusterPoint as MarkerPoint)}
          />
          {viewedPoi && renderPoi(viewedPoi)}
          {viewedStation && (
            // 처음 고른 여행 장소와 같은 크기에 이름을 붙인다.
            <CirclePlaceMarker
              key={viewedStation.feature.feature_id}
              lngLat={viewedStation.lngLat}
              icon={<MakiIcon icon={viewedStation.icon} size={TRIP_MAP_ICON_SIZE} />}
              color={viewedStation.color}
              size={TRIP_MAP_MARKER_SIZE}
              label={viewedStation.feature.name}
              className="trip-map-feature-marker"
              selected
              zIndex={markerZIndex(true)}
              ariaLabel={viewedStation.feature.name}
              interactionId={'feature:' + viewedStation.feature.feature_id}
              onClick={() => picker.choose(viewedStation)}
              onContextMenu={(event) => event.preventDefault()}
            />
          )}
          {showFeatures && (
            <ClusterLayer
              points={clusteredFeaturePoints}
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
              renderMarker={(clusterPoint) => renderFeature(clusterPoint as FeaturePoint)}
            />
          )}
          {/* 역·공항은 묶지 않고 하나씩 그린다. */}
          {showFeatures && singleFeaturePoints.map(renderFeature)}
          {/* 서버 묶음 — 탐색 지도와 같은 층(장소 마커와 섞지 않고, 겹치는 묶음끼리는 장소 수 합으로 합친다). */}
          {showFeatures && (
            <ServerClusterBubbleLayer
              clusters={featureClusterPoints}
              onZoomInto={zoomIntoCluster}
            />
          )}
          <TripMapUserLocation viewModel={viewModel} />
          {transport.visible && (
            <TransportMarkers
              onZoomInto={zoomIntoCluster}
              points={transport.points}
              selectedId={transport.selectedId}
              onSelect={openTransportDetail}
            />
          )}
          <TripMapPopups
            viewModel={viewModel}
            overlayRoot={surfaceEl}
            onFeatureClosed={picker.closed}
          />
        </VWorldMap>
        <MapMarkerSkipTarget id={markerSkipTargetId} />
        <div data-testid="map-zoom-announcement">{zoomAnnouncement}</div>
        <TransportMarkerLegend points={transport.points} />
        <MyLocationControl
          state={myLocation}
          getMap={viewModel.getMap}
          // 휴대전화는 두 손가락으로 확대한다. 단추를 두면 바탕지도 안내와 겹친다.
          zoom={showNavigationControls && !viewModel.mobileLayout}
          hidden={!showMyLocation}
        />
        <TripMapViewView0Part3 viewModel={viewModel} />
        <TripMapFeatureLegend viewModel={viewModel} />
      </div>
      <TripMapFeatureDetail viewModel={viewModel} />
      <SkyView
        getMap={viewModel.getMap}
        picked={viewModel.picked}
        position={showMyLocation ? myLocation.position : null}
        trail={viewModel.trail}
        onMove={viewModel.beginMarkerMove}
      />
      <TransportDetailDialog
        target={transport.detail}
        onClose={() => {
          viewModel.trail.close();
          transport.closeDetail();
        }}
      />
    </div>
  );
}

function TripMapFeatureLegend({ viewModel }: { viewModel: TripMapViewView0Model }) {
  const { featurePoints, shownFeatureClusters } = viewModel;
  return (
    <div className="sr-only" aria-hidden="true" data-testid="trip-map-feature-legend">
      {featurePoints.map((point) => (
        <span
          key={point.feature.feature_id}
          data-testid="trip-map-feature-style"
          data-feature-id={point.feature.feature_id}
          data-marker-color={point.feature.marker_color}
          data-marker-icon={point.icon}
          data-marker-size={FEATURE_MARKER_SIZE}
          data-marker-category={point.category ?? ''}
          data-feature-kind={point.feature.kind}
        >
          {point.feature.name}
        </span>
      ))}
      {shownFeatureClusters.map((cluster) => (
        <span
          key={cluster.cluster_key}
          data-testid="trip-map-feature-cluster"
          data-cluster-key={cluster.cluster_key}
          data-feature-count={cluster.feature_count}
        >
          {cluster.feature_count}
        </span>
      ))}
    </div>
  );
}

function TripMapFeatureDetail({ viewModel }: { viewModel: TripMapViewView0Model }) {
  const { detailFeature, setDetailFeature, stationTrail } = viewModel;
  return (
    <FeatureDetailModalController
      featureId={detailFeature?.feature_id ?? null}
      fallbackTitle={detailFeature?.name}
      trail={stationTrail}
      // 팝업에서 열었으면 그 팝업으로 돌아간다(선택은 그대로다).
      onClose={() => {
        viewModel.trail.close();
        setDetailFeature(null);
        focusAfterClose(viewModel.getMap(), `feature:${detailFeature?.feature_id}`);
      }}
    />
  );
}

/**
 * 지도 왼쪽 위 오버레이 스택 — 호출부 검색창(둥근 floating) → 분류·교통 칩 줄 → 켠 교통 레이어 상태 카드 → 칩 상태 줄 →
 * 지도 장소 조회 상태(오류·불러오는 중). 탐색 지도(`FeatureMapView`)와 같은 모양이다(소유자 요청 2026-12-01
 * "여행 지도도 새 탐색 지도 UI로"). 순서만 다르다 — 잠깐 뜨는 줄을 맞춤 패널(상태 카드) 아래에 두어 다시 맞추지 않게 한다.
 *
 * - 스택 자체는 클릭을 통과시키고 카드·칩만 받는다(빈 틈으로 지도를 끌 수 있게). `data-map-overlay`는 실제로 보이는
 *   상자마다 단다 — 묶음 전체에 달면 선택 popup이 빈 열까지 피해 지도를 쓸데없이 민다(popupClearance). 길게 누르기/우클릭
 *   "여기에 장소 추가"도 이 상자들 위에서는 시작되지 않는다.
 * - 맞춤: 검색 줄과 칩 줄(`data-map-fit-anchor`)은 늘 피하고, 교통 상태 카드(`data-map-fit-panel`)는 밑에 핀이 들 때만
 *   피한다. 칩 상태 줄·조회 상태 줄·검색 결과는 잠깐 뜨는 것이라 맞춤이 피하지 않고, 맞춤 패널보다 아래에 있어 그 위치도
 *   바꾸지 않는다. 장소 조회 상태 줄은 칩으로 거를 때만 보인다('전체'의 지도 장소는 보조 정보라 조용히 둔다).
 */
const OVERLAY_DIRECTION = {
  // 일정이 열린 좁은 데스크톱은 한 줄에 칩 두 개도 다 들어가지 않는다. 칩을 검색칸 아래로 내린다.
  responsive: 'flex-col gap-1 min-[75rem]:flex-row min-[75rem]:gap-2',
  auto: 'gap-2',
  stacked: 'flex-col low-wide:flex-row low-wide:gap-2',
} as const;
const OVERLAY_SIDE_WIDTH = {
  responsive: 'w-[390px] max-w-full',
  auto: 'empty:hidden',
} as const;

function TripMapOverlayStack(props: {
  viewModel: TripMapViewView0Model;
  basemapNotice: ReactNode;
}) {
  const { overlayTopLeft, showFeatures, transport } = props.viewModel;
  if (overlayTopLeft == null && !showFeatures && !transport.visible && !props.basemapNotice)
    return <TripMapTrailChip viewModel={props.viewModel} className="absolute left-4 top-16 z-10" />;
  return <TripMapViewView0Part0 {...props} />;
}

function TripMapTrailChip({
  viewModel,
  className,
}: {
  viewModel: TripMapViewView0Model;
  className: string;
}) {
  const { trail, mobileLayout, detailFeature, transport, poiDetailOpen } = viewModel;
  const detailOpen = detailFeature != null || transport.detail != null || poiDetailOpen;
  return (
    <MapTrailChip
      trail={trail}
      getMap={viewModel.getMap}
      hidden={mobileLayout && detailOpen}
      className={className}
    />
  );
}

function TripMapStatusStack({
  viewModel,
  basemapNotice,
}: {
  viewModel: TripMapViewView0Model;
  basemapNotice: ReactNode;
}) {
  const {
    showFeatures,
    transport,
    openTransportDetail,
    filters,
    chipStatus,
    featuresLoading,
    featuresError,
    retryFeatures,
  } = viewModel;
  const filtered = showFeatures && !filters.all && !isExploreFilterEmpty(filters);
  const lineClass =
    'pointer-events-auto mt-2 shrink-0 self-start rounded-full border border-hairline px-3 py-1 text-xs shadow-card';
  return (
    <div className="ml-(--map-status-shift,0px) flex min-h-0 flex-col">
      <MapLayerStatusCard
        transport={transport}
        onOpenTransportDetail={openTransportDetail}
        fitPanel
        className="min-h-0 w-80 max-w-full shrink self-start"
      />
      {/* 왼쪽 패널을 접는 단추와 겹치지 않게 조금 들인다. */}
      <TripMapTrailChip
        viewModel={viewModel}
        className={`mt-2 self-start ${viewModel.overlaySide ? 'ml-4' : ''}`}
      />
      <MapChipStatusLine status={chipStatus} />
      {filtered && featuresError ? (
        <MapFeaturesError
          message={featuresError}
          onRetry={retryFeatures}
          className={lineClass}
          testId="trip-map-features-error"
        />
      ) : filtered && featuresLoading ? (
        <p
          className={`${lineClass} bg-surface-soft text-body`}
          role="status"
          aria-busy="true"
          data-map-overlay=""
          data-testid="trip-map-features-loading"
        >
          장소를 불러오는 중…
        </p>
      ) : null}
      {/* 공용 자리(지도 왼쪽 아래)는 여행 패널과 목록 시트가 덮는다. 이 스택은 늘 그 밖에 있다. */}
      {basemapNotice && (
        <div
          className="map-basemap-notice pointer-events-auto mt-2 w-[26rem] max-w-full shrink-0"
          data-map-overlay=""
        >
          {basemapNotice}
        </div>
      )}
    </div>
  );
}

function TripMapViewView0Part0({
  viewModel,
  basemapNotice,
}: {
  viewModel: TripMapViewView0Model;
  basemapNotice: ReactNode;
}) {
  const {
    overlayStackRef,
    overlayTopLeftClassName,
    overlayTopLeft,
    overlaySide,
    showFeatures,
    transport,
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
  } = viewModel;
  const showChips = showFeatures || transport.visible;
  return (
    // 스택은 지도 높이 안에 묶인다(호출부 max-h + flex-col). 검색 결과 목록과 상태 카드가 줄어들어(min-h-0) 지도 아래로
    // 잘리지 않는다. 스택 자체에는 overflow를 두지 않는다 — 모바일 칩 줄이 스택 여백 밖 화면 끝까지 나가야 한다.
    <div
      ref={overlayStackRef}
      className={`flex ${OVERLAY_DIRECTION[overlaySide ?? 'stacked']} ${overlayTopLeftClassName}`}
      data-testid="trip-map-overlay-stack"
    >
      {overlayTopLeft != null && (
        <div
          className={
            overlaySide
              ? `pointer-events-none flex min-h-0 shrink-0 flex-col ${OVERLAY_SIDE_WIDTH[overlaySide]}`
              : 'pointer-events-none flex min-h-0 shrink flex-col sm:mx-auto sm:w-full sm:max-w-[640px] low-wide:mx-0 low-wide:w-[240px] low-wide:shrink-0'
          }
        >
          <div className="pointer-events-auto flex min-h-0 flex-col" data-map-overlay="">
            {overlayTopLeft}
          </div>
        </div>
      )}
      <div
        className={
          overlaySide
            ? 'flex min-h-0 min-w-0 flex-1 flex-col'
            : 'contents low-wide:flex low-wide:min-w-0 low-wide:flex-1 low-wide:flex-col'
        }
      >
        {showChips && (
          // 칩 줄은 늘 지도 위에 있다 — 맞춤이 검색 줄과 함께 늘 피한다.
          <div
            className={`shrink-0 ${overlayTopLeft != null && !overlaySide ? 'mt-0.5' : ''}`}
            data-map-fit-anchor=""
          >
            <MapFilterChips
              arrows={overlaySide != null}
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
              categories={showFeatures}
            />
          </div>
        )}
        {/* 켠 교통 레이어의 상태 줄·돌발 목록(토글은 위 칩 줄). 돌발 목록은 접혀 있다가 사용자가 편다(#729). 맞춤이 피하는
          패널이라 칩 줄 **바로 아래**에 둔다 — 잠깐 뜨는 줄(칩 안내·조회 상태)을 이 위에 두면 그 줄이 뜰 때마다 카드가
          밀려 다시 맞추고, 그 이동이 줄을 지우고 카드가 돌아와 또 맞추는 고리가 생긴다. 짧은 지도에서는 줄어들어 안에서
          스크롤한다(min-h-0 shrink). */}
        <TripMapStatusStack viewModel={viewModel} basemapNotice={basemapNotice} />
      </div>
    </div>
  );
}

function TripMapViewView0Part2({
  viewModel,
  overlayRoot,
  onClose,
}: {
  viewModel: TripMapViewView0Model;
  overlayRoot: HTMLElement | null;
  onClose: () => void;
}) {
  const {
    selectedFeature,
    setSelectedFeature,
    setDetailFeature,
    canAddFeature,
    onAddFeature,
    getMap,
  } = viewModel;
  if (selectedFeature == null || selectedFeature.coord == null) return null;
  return (
    <TripMapFeaturePopup
      key={selectedFeature.feature_id}
      title={selectedFeature.name}
      featureId={selectedFeature.kind === 'weather' ? null : selectedFeature.feature_id}
      feature={selectedFeature}
      lngLat={[selectedFeature.coord.lon, selectedFeature.coord.lat]}
      onClose={onClose}
      onOpenDetail={() => setDetailFeature(selectedFeature)}
      canAdd={canAddFeature}
      getMap={getMap}
      overlayRoot={overlayRoot}
      onAdd={() => {
        onAddFeature?.(selectedFeature);
        setSelectedFeature(null);
      }}
    />
  );
}

/**
 * 주변 feature 팝업 — 상세 미리보기 카드(`FeaturePopupCard`). 상세·날씨는 팝업이 뜰 때 따로 읽는다(느린 날씨가
 * 상세를 기다리게 하지 않는다). 상세는 weather feature 말고 모두, 날씨는 장소(place)만 읽는다 — 길·행사·공지의
 * 날씨 한 줄은 뜻이 없다(적대 리뷰 B2). 둘 다 5분 캐시라 같은 장소를 다시 열어도 다시 받지 않는다. 팝업이
 * 검색·교통 패널을 덮으면 모바일은 카드만, 데스크톱은 지도가 비켜 서고(탐색 지도와 같은 `usePopupClearOfOverlays`), 지도 이동은 선택을 유지한다.
 */
function TripMapFeaturePopup({
  title,
  featureId: detailId,
  savedKind,
  savedCategory,
  savedNote,
  notice,
  feature,
  lngLat,
  onClose,
  onOpenDetail,
  canAdd,
  onAdd,
  getMap,
  overlayRoot,
}: {
  title: string;
  featureId: string | null;
  notice?: string | null;
  savedNote?: string | null;
  savedKind?: string | null;
  savedCategory?: string;
  feature?: FeatureSummary;
  lngLat: [number, number];
  onClose: () => void;
  onOpenDetail: () => void;
  canAdd?: boolean;
  onAdd?: () => void;
  getMap: () => MapLibreMap | null;
  overlayRoot: HTMLElement | null;
}) {
  const { card, loading, error } = useFeatureDetailCard(detailId, NO_ENRICHMENT, { cache: true });
  // 미리보기 카드가 자체 분류를 먼저 읽으므로 저장 장소의 최종 라벨을 카드에도 반영한다.
  const categoryLabel = savedCategory ?? tripCategoryLabel(feature?.category_label);
  const previewCard = card && {
    ...card,
    category_label: savedCategory ?? tripCategoryLabel(card.category_label) ?? null,
  };
  const weather = useFeatureWeather((feature?.kind ?? savedKind) === 'place' ? detailId : null, {
    lon: lngLat[0],
    lat: lngLat[1],
  });
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const mobileLayout = useMobileWebLayout();
  usePopupClearOfOverlays(getMap, content, overlayRoot, mobileLayout ? lngLat : undefined);
  return (
    <Popup
      lngLat={lngLat}
      onClose={onClose}
      maxWidth="272px"
      closeButton={false}
      className="pinvi-compact-popup"
    >
      <div ref={setContent}>
        <FeaturePopupCard
          testId="trip-map"
          name={title}
          savedNote={savedNote}
          savedTitle={feature ? undefined : title}
          categoryLabel={categoryLabel}
          extraLine={feature?.kind === 'route' ? routeSummaryLine(feature.route) : notice}
          card={previewCard}
          loading={loading}
          error={error}
          weather={weather}
          onClose={onClose}
          onOpenDetail={detailId || !feature ? onOpenDetail : undefined}
          onAdd={onAdd}
          addDisabled={!canAdd}
        />
      </div>
    </Popup>
  );
}

function TripMapViewView0Part3({ viewModel }: { viewModel: TripMapViewView0Model }) {
  const { points, selectedPoiId, station, weatherCardsByPoiId, dayDates } = viewModel;
  return (
    <div className="sr-only" aria-hidden="true" data-testid="trip-map-marker-legend">
      {points.map((point) => (
        <TripMapMarkerLegendRow
          key={point.poiId}
          point={point}
          selected={!station && point.poiId === selectedPoiId}
          card={weatherCardsByPoiId?.[point.poiId]}
          date={dayDates?.[point.dayIndex]}
        />
      ))}
    </div>
  );
}

function TripMapMarkerLegendRow({
  point,
  selected,
  card,
  date,
}: {
  point: ItineraryPoint;
  selected: boolean;
  card: TripWeatherCard | undefined;
  date: string | null | undefined;
}) {
  const weather = usePlaceWeather({ card, date });
  return (
    <span
      data-testid="trip-map-marker-style"
      data-poi-id={point.poiId}
      data-day-index={point.dayIndex}
      data-stop-number={point.stopNumber}
      data-marker-color={point.markerColor}
      data-marker-hex={point.color}
      data-marker-icon={point.icon}
      data-marker-rendered-icon={makiIconName(point.icon)}
      data-marker-size={TRIP_MAP_MARKER_SIZE}
      data-marker-source={point.markerSource}
      data-marker-selected={selected ? 'true' : 'false'}
      data-feature-resolution-state={point.featureResolutionState}
      data-marker-category={point.category ?? ''}
      data-marker-kind={point.kind ?? ''}
      data-marker-weather={weather?.condition ?? ''}
    >
      {point.title}
    </span>
  );
}

/**
 * 지도 위 선택 팝업들. 모바일은 탭하면 상세 시트가 바로 뜬다(ADR-056) — 시트가 열려 있으면 같은 장소를
 * 팝업으로 한 번 더 그리지 않는다(모바일 "장소가 두 번 보인다": 팝업 + 상세 시트). 여행 장소 이름은 마커
 * 라벨이 이미 보여 주므로 모바일에서는 연결 확인 안내가 있을 때만 이름 팝업을 띄운다.
 */
function TripMapPopups({
  viewModel,
  overlayRoot,
  onFeatureClosed,
}: {
  viewModel: TripMapViewView0Model;
  overlayRoot: HTMLElement | null;
  onFeatureClosed: (featureId: string) => void;
}) {
  const {
    detailFeature,
    mobileLayout,
    onSelectPoi,
    selected,
    selectedFeature,
    setSelectedFeature,
    selectedResolutionNotice,
    showSelectedPoiPopup,
  } = viewModel;
  const closeFeature = () => {
    viewModel.trail.close();
    setSelectedFeature(null);
    if (!selectedFeature) return;
    onFeatureClosed(selectedFeature.feature_id);
    focusAfterClose(viewModel.getMap(), `feature:${selectedFeature.feature_id}`);
  };
  const closePoi = () => {
    viewModel.trail.close();
    onSelectPoi?.(null);
    if (selected) focusAfterClose(viewModel.getMap(), `poi:${selected.poiId}`);
  };
  // 상세가 열려 있으면 같은 장소를 팝업으로 한 번 더 그리지 않는다.
  const popups = detailFeature == null;
  const showPoiPopup =
    popups &&
    showSelectedPoiPopup &&
    selected != null &&
    (!mobileLayout || selectedResolutionNotice != null);
  return (
    <>
      {/* 이 팝업에서 연 상세를 보는 동안에도 아래 단계로 남는다. */}
      <EscapeBackLayer open={selectedFeature != null} onDismiss={closeFeature} />
      {/* 상세가 따로 없는 화면(여행 목록·공유)은 고른 장소가 이 지도의 것이다. 휴대전화에서는 팝업이 없어도 뒤로 가기로 푼다. */}
      <EscapeBackLayer
        open={showSelectedPoiPopup && viewModel.poiPopupOpen && selected != null}
        onDismiss={closePoi}
      />
      {popups && selected && viewModel.poiPreview?.poi_id === selected.poiId && (
        <TripMapFeaturePopup
          key={selected.poiId}
          title={selected.title}
          featureId={viewModel.poiPreview.feature_id}
          savedKind={selected.kind}
          savedCategory={tripCategoryLabel(viewModel.poiPreview.feature?.category_label)}
          savedNote={viewModel.poiPreview.user_note}
          notice={selectedResolutionNotice}
          lngLat={[selected.lon, selected.lat]}
          onClose={closePoi}
          onOpenDetail={() => onSelectPoi?.(selected.poiId)}
          getMap={viewModel.getMap}
          overlayRoot={overlayRoot}
        />
      )}
      {showPoiPopup && selected && (
        <Popup
          key={selected.poiId}
          lngLat={[selected.lon, selected.lat]}
          maxWidth="240px"
          closeButton={false}
          onClose={closePoi}
        >
          <div className="space-y-1">
            <p className="text-sm font-semibold text-ink">{selected.title}</p>
            {selectedResolutionNotice && (
              <p className="text-xs text-error-text">{selectedResolutionNotice}</p>
            )}
          </div>
        </Popup>
      )}
      {popups && selectedFeature?.coord && (
        <TripMapViewView0Part2
          viewModel={viewModel}
          overlayRoot={overlayRoot}
          onClose={closeFeature}
        />
      )}
    </>
  );
}

function TripMapUserLocation({ viewModel }: { viewModel: TripMapViewView0Model }) {
  const { showMyLocation, myLocation } = viewModel;
  if (!showMyLocation || !myLocation.position) return null;
  // 내 위치는 보통 층 — 서버 묶음 거품(0~99)이 덮지 않는다.
  return (
    <>
      <HeadingCone lngLat={myLocation.position} getMap={viewModel.getMap} zIndex={MARKER_Z_BASE} />
      <UserLocationMarker
        lngLat={myLocation.position}
        zIndex={MARKER_Z_BASE}
        className="pinvi-my-place"
      />
    </>
  );
}
