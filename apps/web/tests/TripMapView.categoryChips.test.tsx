import { Fragment, useEffect, type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TripMapPoint } from '@pinvi/domain';

// 여행 지도 분류·교통 칩 줄(2026-12-01 소유자 요청 "여행 지도도 새 탐색 지도 UI로") — 탐색 지도와 같은 훅
// (`useExploreFilterChips`)·칩 줄을 실제 TripMapView 배선으로 고정한다. 칩은 지도 feature 레이어(`showFeatures`)의
// in-bounds 조회만 거르고 여행 장소 마커는 건드리지 않는다. 교통 칩은 같은 `useTransportLayers` 토글이다.

type InBoundsParams = {
  limit?: number;
  kinds?: string[];
  categoryGroups?: readonly string[];
};

const h = vi.hoisted(() => ({
  map: null as unknown,
  onMoveEnd: null as ((event: unknown) => void) | null,
  requests: [] as InBoundsParams[],
  items: [] as unknown[],
  clusters: [] as unknown[],
  /** 클라이언트 묶음(ClusterLayer)에 넘어간 point id — 서버 묶음은 여기 오면 안 된다. */
  clientClustered: [] as string[],
  /** 서버 묶음 층(`ServerClusterBubbleLayer`, 반경 44)에 넘어간 point id. */
  serverLayer: [] as string[],
  /** true면 장소·일정 핀 층(반경 ≠ 44)의 점을 한 클라이언트 묶음(풀림 줌 15)으로 합쳐 그린다. */
  mergeClient: false,
  /** 있으면 in-bounds 응답이 이 약속을 기다린다(응답 전 화면을 보려고). */
  gate: null as Promise<void> | null,
  /** 있으면 in-bounds가 이 오류로 실패한다. */
  fail: null as Error | null,
  /** 응답에 더할 값(`degraded_sources`·`truncated`). */
  extra: {} as Record<string, unknown>,
  transport: {
    visible: true,
    enabled: new Set<string>(),
    toggle: vi.fn(),
  },
}));

vi.mock('@/components/map/vworldPrimitives', () => ({
  VWorldMap: ({
    onLoad,
    onMoveEnd,
    children,
  }: {
    onLoad?: (map: unknown) => void;
    onMoveEnd?: (event: unknown) => void;
    children?: ReactNode;
  }) => {
    h.onMoveEnd = onMoveEnd ?? null;
    useEffect(() => {
      onLoad?.(h.map);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return <div>{children}</div>;
  },
  ClusterLayer: ({
    points,
    renderMarker,
    renderCluster,
    radius,
  }: {
    points: { id: string }[];
    renderMarker: (point: unknown) => ReactNode;
    renderCluster?: (cluster: unknown, count: number, index: unknown) => ReactNode;
    radius?: number;
  }) => {
    (radius === 44 ? h.serverLayer : h.clientClustered).push(...points.map((point) => point.id));
    if (radius !== 44 && h.mergeClient && renderCluster && points.length > 0) {
      const merged = {
        properties: { cluster: true, cluster_id: 5, point_count: points.length },
        geometry: { type: 'Point', coordinates: [127.0, 37.5] },
      };
      const index = {
        getClusterExpansionZoom: () => 15,
        getLeaves: () => points.map((point) => ({ properties: point })),
      };
      return <>{renderCluster(merged, points.length, index)}</>;
    }
    return (
      <>
        {points.map((point) => (
          <Fragment key={point.id}>{renderMarker(point)}</Fragment>
        ))}
      </>
    );
  },
  Marker: ({
    ariaLabel,
    zIndex,
    onClick,
    children,
  }: {
    ariaLabel?: string;
    zIndex?: number;
    onClick?: () => void;
    children?: ReactNode;
  }) => (
    <button
      type="button"
      aria-label={`묶음 ${ariaLabel}`}
      data-z={zIndex}
      data-testid="mock-cluster-bubble"
      onClick={onClick}
    >
      {children}
    </button>
  ),
  ClusterMarker: ({
    count,
    zIndex,
    onClick,
  }: {
    count: number;
    zIndex?: number;
    onClick?: () => void;
  }) => (
    <button
      type="button"
      aria-label={`${count}개 위치 묶음 펼치기`}
      data-z={zIndex}
      onClick={onClick}
    />
  ),
  MakiMarker: ({
    ariaLabel,
    label,
    onClick,
  }: {
    ariaLabel: string;
    label?: string;
    onClick?: () => void;
  }) => (
    <button
      type="button"
      aria-label={`묶음 ${ariaLabel}`}
      data-testid="mock-cluster-bubble"
      data-label={label}
      onClick={onClick}
    />
  ),
  Popup: ({ children }: { children: ReactNode }) => <div data-testid="mock-popup">{children}</div>,
  MapFallback: () => null,
  MapLoadingSkeleton: () => null,
  UserLocationMarker: () => null,
}));
vi.mock('@/components/map/CirclePlaceMarker', () => ({
  CirclePlaceMarker: ({
    ariaLabel,
    label,
    selected,
    onClick,
  }: {
    ariaLabel: string;
    label?: string;
    selected?: boolean;
    onClick?: () => void;
  }) => (
    <button
      type="button"
      aria-label={`마커 ${ariaLabel}`}
      data-label={label}
      data-selected={selected}
      onClick={onClick}
    />
  ),
  PlaceMarkerDot: () => <span data-testid="mock-place-dot" />,
}));
vi.mock('@/components/map/MakiIcon', () => ({ MakiIcon: () => null }));
vi.mock('@/components/map/PlaceWeatherGlyph', () => ({ usePlaceWeather: () => null }));
vi.mock('@/components/map/TransportMarkers', () => ({
  TransportMarkers: ({ onSelect }: { onSelect: (target: unknown) => void }) => (
    <button type="button" data-testid="transport-probe" onClick={() => onSelect({})}>
      교통 상세
    </button>
  ),
  TransportMarkerLegend: () => null,
}));
vi.mock('@/components/map/TransportDetailDialog', () => ({
  TransportDetailDialog: () => {
    return null;
  },
}));
vi.mock('@/components/map/FeatureDetailModalController', () => ({
  FeatureDetailModalController: () => {
    return null;
  },
}));
vi.mock('@/components/map/MyLocationControl', () => ({
  useMyLocationControl: () => ({
    mode: 'off',
    position: null,
    isFollowing: () => false,
    notifyUserMove: () => {},
    holdWhileLocating: () => {},
  }),
  MyLocationControl: () => null,
}));
vi.mock('@/lib/useTransportLayers', () => ({
  useTransportLayers: () => ({
    visible: h.transport.visible,
    status: { enabled: true, layers: [] },
    enabled: h.transport.enabled,
    hasMap: true,
    nearMode: true,
    radiusM: null,
    zoom: 12,
    results: [],
    receivedAt: 0,
    nowMs: 0,
    toggle: h.transport.toggle,
    onViewportChange: () => {},
    openDetail: () => {},
    closeDetail: () => {},
    points: [],
    selectedId: null,
    detail: null,
  }),
}));
vi.mock('@/lib/useMobileWebLayout', () => ({ useMobileWebLayout: () => false }));
vi.mock('@/lib/useFeatureDetailCard', () => ({
  useFeatureDetailCard: () => ({ card: null, loading: false, error: null }),
}));
vi.mock('@/lib/useFeatureWeather', () => ({ useFeatureWeather: () => null }));
vi.mock('@/lib/popupClearance', () => ({ usePopupClearOfOverlays: () => {} }));
vi.mock('@pinvi/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pinvi/api-client')>();
  return {
    ...actual,
    featureApi: () => ({
      inBounds: async (params: InBoundsParams) => {
        h.requests.push({
          limit: params.limit,
          ...(params.kinds ? { kinds: [...params.kinds] } : {}),
          ...(params.categoryGroups?.length ? { categoryGroups: [...params.categoryGroups] } : {}),
        });
        if (h.gate) await h.gate;
        if (h.fail) throw h.fail;
        return {
          items: h.items,
          clusters: h.clusters,
          cluster_unit: 'individual',
          zoom: 12,
          bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
          ...h.extra,
        };
      },
    }),
  };
});

import { MARKER_Z_CLIENT_CLUSTER } from '@/lib/markerStacking';
import { TripMapView } from '@/components/trips/TripMapView';

function fakeMap() {
  const container = document.createElement('div');
  return {
    getZoom: () => 12,
    getCenter: () => ({ lng: 127, lat: 37.5 }),
    isMoving: () => false,
    getBounds: () => ({
      getWest: () => 126.9,
      getSouth: () => 37.4,
      getEast: () => 127.1,
      getNorth: () => 37.6,
      contains: ([lon, lat]: [number, number]) =>
        lon >= 126.9 && lon <= 127.1 && lat >= 37.4 && lat <= 37.6,
    }),
    stop: vi.fn(),
    once: vi.fn(),
    getContainer: () => container,
    getCanvas: () => document.createElement('canvas'),
    resize: vi.fn(),
    fitBounds: vi.fn(),
    flyTo: vi.fn(),
    easeTo: vi.fn(),
    project: (to: [number, number] | { lng: number; lat: number }) => {
      const [lng, lat] = Array.isArray(to) ? to : [to.lng, to.lat];
      return { x: lng * 1e4, y: -lat * 1e4 };
    },
    on: vi.fn(),
    off: vi.fn(),
  };
}

const POI = {
  poiId: 'poi-1',
  featureId: 'f-poi',
  dayIndex: 1,
  title: '여행 장소',
  lon: 127,
  lat: 37.5,
  color: '#000',
  markerColor: 'P-07',
  labelColor: '#fff',
  markerSource: 'resolved',
  icon: 'monument',
  category: null,
  kind: null,
  featureResolutionState: 'found',
} as TripMapPoint;

const RESTAURANT_FEATURE = {
  feature_id: 'f-restaurant',
  kind: 'place',
  name: '을지로 식당',
  coord: { lon: 126.99, lat: 37.56 },
  category: '02010100',
  category_label: '한식',
  marker_color: 'P-01',
  marker_icon: 'restaurant',
};
const RESTAURANT = '02010000';
const EVENT_FEATURE = {
  ...RESTAURANT_FEATURE,
  feature_id: 'f-event',
  kind: 'event',
  name: '불꽃축제',
  coord: { lon: 127.02, lat: 37.52 },
  category: '01090000',
};
const legendIds = () =>
  screen.getAllByTestId('trip-map-feature-style', {}).map((el) => el.dataset.featureId);

/** 응답을 붙잡아 두는 문 — 열기 전까지 in-bounds가 끝나지 않는다. */
function holdResponses() {
  let open = () => {};
  h.gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  return async () => {
    h.gate = null;
    await act(async () => {
      open();
      await Promise.resolve();
    });
  };
}

const search = <div data-testid="search-slot">검색</div>;
const kind = (k: string) => screen.getByTestId(`map-kind-chip-${k}`);
const group = (code: string) => screen.getByTestId(`map-group-chip-${code}`);

async function renderSettled(props: Partial<Parameters<typeof TripMapView>[0]> = {}, limit = 2000) {
  const view = render(
    <TripMapView points={[POI]} showFeatures transportLayers overlayTopLeft={search} {...props} />,
  );
  await waitFor(() => expect(h.requests).toHaveLength(1));
  expect(h.requests[0]).toEqual({ limit });
  return view;
}

/** 칩을 누르고 그 사이 나간 in-bounds 요청을 돌려준다(요청은 칩 핸들러 안에서 바로 시작된다). */
async function tap(element: HTMLElement): Promise<InBoundsParams[]> {
  const before = h.requests.length;
  await act(async () => {
    fireEvent.click(element);
  });
  return h.requests.slice(before);
}

beforeEach(() => {
  h.map = fakeMap();
  h.requests = [];
  h.items = [];
  h.clusters = [];
  h.clientClustered = [];
  h.serverLayer = [];
  h.gate = null;
  h.fail = null;
  h.extra = {};
  h.transport.visible = true;
  h.transport.enabled = new Set();
  h.transport.toggle = vi.fn();
});

afterEach(() => {
  h.mergeClient = false;
  h.onMoveEnd = null;
});

describe('TripMapView 칩 줄 — 배치', () => {
  it('검색창 아래에 분류·교통 칩 줄을 두고, 오버레이 표시는 보이는 상자마다 단다', async () => {
    await renderSettled();
    const stack = screen.getByTestId('trip-map-overlay-stack');
    // 스택 전체가 아니라 상자마다 — popup이 빈 열까지 피하지 않게.
    expect(stack).not.toHaveAttribute('data-map-overlay');
    const slot = screen.getByTestId('search-slot').parentElement!;
    expect(slot).toHaveAttribute('data-map-overlay', '');
    const chips = screen.getByTestId('map-filter-chips');
    expect(chips).toHaveAttribute('data-map-overlay', '');
    // 맞춤은 검색 줄과 칩 줄을 늘 피한다.
    expect(chips.closest('[data-map-fit-anchor]')).not.toBeNull();
    // DOM 순서: 검색 → 칩 줄(키보드 Tab도 같은 순서), 둘 다 지도보다 먼저다.
    expect(slot.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('group', { name: '장소 분류' })).toBeInTheDocument();
    expect(screen.getByTestId('transport-layer-toggle-fuel_station')).toBeInTheDocument();
    // 옛 체크박스 패널은 없다.
    expect(screen.queryByTestId('map-layer-controls')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('장소 레이어를 그리지 않는 지도는 교통 칩만 두고 in-bounds를 부르지 않는다', async () => {
    render(<TripMapView points={[POI]} transportLayers overlayTopLeft={search} />);
    expect(screen.getByTestId('transport-layer-toggle-highway_incident')).toBeInTheDocument();
    expect(screen.queryByTestId('map-kind-chip-all')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(h.requests).toHaveLength(0);
  });

  it('교통 칩은 같은 교통 레이어 토글을 부르고, 켠 레이어가 있을 때만 상태 카드(맞춤 패널)를 보인다', async () => {
    const view = await renderSettled();
    expect(screen.queryByTestId('map-layer-status')).toBeNull();
    fireEvent.click(screen.getByTestId('transport-layer-toggle-fuel_station'));
    expect(h.transport.toggle).toHaveBeenCalledWith('fuel_station');
    // '전체'에서 켜면 교통만 남는다.
    expect(kind('all')).toHaveAttribute('aria-pressed', 'false');

    h.transport.enabled = new Set(['fuel_station']);
    view.rerender(
      <TripMapView points={[POI]} showFeatures transportLayers overlayTopLeft={search} />,
    );
    expect(screen.getByTestId('transport-layer-toggle-fuel_station')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const card = screen.getByTestId('map-layer-status');
    expect(card).toHaveAttribute('data-map-fit-panel', '');
    expect(card).toHaveAttribute('data-map-overlay', '');

    h.transport.enabled = new Set();
    view.rerender(
      <TripMapView points={[POI]} showFeatures transportLayers overlayTopLeft={search} />,
    );
    // 교통 칩을 꺼도 빈 상태다 — 장소를 다시 부르지 않는다.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(h.requests).toHaveLength(1);
    expect(await tap(kind('all'))).toEqual([{ limit: 2000 }]);
  });

  it("마지막 칩을 끄거나 눌린 '전체'를 누르면 장소만 비우고 여행 장소는 남긴다", async () => {
    h.items = [RESTAURANT_FEATURE];
    await renderSettled();
    await waitFor(() => expect(legendIds()).toEqual(['f-restaurant']));
    expect(await tap(kind('all'))).toEqual([]);
    expect(screen.queryAllByTestId('trip-map-feature-style')).toHaveLength(0);
    expect(screen.getByRole('button', { name: '마커 여행 장소' })).toBeInTheDocument();
    act(() => h.onMoveEnd?.({ target: h.map, originalEvent: new MouseEvent('mouseup') }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(h.requests).toHaveLength(1);

    expect(await tap(group(RESTAURANT))).toEqual([{ limit: 2000, categoryGroups: [RESTAURANT] }]);
    await waitFor(() => expect(legendIds()).toEqual(['f-restaurant']));
    expect(await tap(group(RESTAURANT))).toEqual([]);
    expect(screen.queryAllByTestId('trip-map-feature-style')).toHaveLength(0);
    expect(screen.queryByTestId('trip-map-features-loading')).toBeNull();
  });

  it('줌 12에서 역만 고르면 조회하지 않고 확대하라고 알린다', async () => {
    await renderSettled();
    expect(await tap(group('06030300'))).toEqual([]);
    expect(screen.getByTestId('map-chip-status-text')).toHaveTextContent(
      '지도를 확대하면 역이 보입니다',
    );
    expect(screen.queryByTestId('trip-map-features-loading')).toBeNull();
  });

  it('칩을 모두 꺼 둔 동안 바뀐 확대로 안내한다', async () => {
    await renderSettled();
    await tap(kind('all'));
    const zoomTo = (zoom: number) => {
      h.map = { ...fakeMap(), getZoom: () => zoom };
      act(() => h.onMoveEnd?.({ target: h.map, originalEvent: new MouseEvent('mouseup') }));
    };
    const hint = () => screen.queryByText(/확대하면 역이 보입니다/);
    zoomTo(15);
    await tap(group('06030300'));
    expect(hint()).toBeNull();
    await tap(group('06030300'));
    zoomTo(8);
    await tap(group('06030300'));
    expect(hint()).not.toBeNull();
  });
});

describe('TripMapView 칩 줄 — 지도 feature 조회', () => {
  it('칩을 누르면 디바운스 없이 고른 kind·분류로 다시 부르고, 여행 장소 마커는 그대로다', async () => {
    await renderSettled();
    expect(await tap(kind('event'))).toEqual([{ limit: 2000, kinds: ['event'] }]);
    expect(kind('event')).toHaveAttribute('aria-pressed', 'true');
    expect(kind('all')).toHaveAttribute('aria-pressed', 'false');
    expect(await tap(group(RESTAURANT))).toEqual([
      { limit: 2000, kinds: ['event'], categoryGroups: [RESTAURANT] },
    ]);
    // 여행 장소는 칩과 상관없다.
    expect(screen.getByRole('button', { name: '마커 여행 장소' })).toBeInTheDocument();
    expect(screen.getAllByTestId('trip-map-marker-style').map((el) => el.dataset.poiId)).toEqual([
      'poi-1',
    ]);

    expect(await tap(kind('all'))).toEqual([{ limit: 2000 }]);
    expect(kind('all')).toHaveAttribute('aria-pressed', 'true');
  });

  it('장소가 켜진 채 분류를 누르면 요청 없이 보이는 안내를 내고, 지도를 움직이면 내린다', async () => {
    await renderSettled();
    await tap(kind('place'));
    expect(await tap(group(RESTAURANT))).toEqual([]);
    const hint = screen.getByTestId('map-chip-status-text');
    expect(hint).toHaveAttribute('data-visible', 'true');
    expect(hint).toHaveTextContent('장소에 포함된 분류입니다');
    expect(hint).toHaveAttribute('data-map-overlay', '');

    // 맞춤(fitBounds·flyTo)이 낸 moveend는 사용자 이동이 아니다 — 안내를 지우지 않는다(리뷰: 안내가 뜨자 다시 맞춘
    // 이동이 그 안내를 지웠다).
    act(() => h.onMoveEnd?.({ target: h.map }));
    expect(screen.getByTestId('map-chip-status-text')).toHaveAttribute('data-visible', 'true');
    act(() => h.onMoveEnd?.({ target: h.map, originalEvent: new MouseEvent('mouseup') }));
    expect(screen.queryByTestId('map-chip-status-text')).toBeNull();
  });

  it('같은 화면·같은 칩이면 맞춤이 낸 moveend가 다시 부르지 않는다(조회 고리 없음)', async () => {
    await renderSettled();
    act(() => h.onMoveEnd?.({ target: h.map }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(h.requests).toHaveLength(1);
  });

  it('칩을 바꾸면 맞지 않는 마커를 응답 전에 내리고, 낡은 빈 결과 문구를 내지 않고 불러오는 중을 보인다', async () => {
    h.items = [RESTAURANT_FEATURE, EVENT_FEATURE];
    await renderSettled();
    await waitFor(() => expect(legendIds()).toEqual(['f-restaurant', 'f-event']));
    const release = holdResponses();
    await tap(kind('notice'));
    // 응답 전: 공지에 맞지 않는 두 마커가 바로 빠지고, 결과를 아직 모르므로 빈 결과 문구가 아니라 불러오는 중이다.
    expect(screen.queryAllByTestId('trip-map-feature-style')).toHaveLength(0);
    expect(screen.queryByTestId('trip-map-features-empty')).toBeNull();
    expect(screen.getByTestId('trip-map-features-loading')).toHaveTextContent('장소를 불러오는 중');
    h.items = [];
    await release();
    await waitFor(() => expect(screen.queryByTestId('trip-map-features-loading')).toBeNull());
    expect(
      screen.queryByText(/장소가 없습니다|지도를 움직여|0건 표시|일부 장소만 표시/),
    ).toBeNull();
  });

  it('칩으로 거른 조회가 실패하면 오류 줄과 다시 불러오기를 보이고, 다시 누르면 같은 범위라도 다시 부른다', async () => {
    await renderSettled();
    h.fail = new Error('boom');
    await tap(kind('event'));
    await waitFor(() =>
      expect(screen.getByTestId('trip-map-features-error')).toHaveTextContent(
        '지도 장소를 불러오지 못했습니다.',
      ),
    );
    h.fail = null;
    const before = h.requests.length;
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    });
    expect(h.requests.slice(before)).toEqual([{ limit: 2000, kinds: ['event'] }]);
    await waitFor(() => expect(screen.queryByTestId('trip-map-features-error')).toBeNull());
  });

  it('한 출처만 답하지 않으면 받은 장소를 남기고 알리며, 다시 시도하면 같은 범위도 다시 부른다', async () => {
    h.items = [EVENT_FEATURE];
    await renderSettled();
    h.extra = { degraded_sources: ['features'] };
    await tap(kind('event'));
    await waitFor(() =>
      expect(screen.getByTestId('trip-map-features-error')).toHaveTextContent(
        '일부 장소를 불러오지 못했습니다.',
      ),
    );
    expect(legendIds()).toEqual(['f-event']);
    h.extra = { truncated: true, degraded_sources: [] };
    expect(await tap(screen.getByRole('button', { name: '다시 시도' }))).toHaveLength(1);
    // 개수만 줄인 응답은 알리지 않는다.
    await waitFor(() => expect(screen.queryByTestId('trip-map-features-error')).toBeNull());
    expect(legendIds()).toEqual(['f-event']);
  });

  it('한 출처가 빠진 응답은 기억하지 않아 같은 범위라도 다음 이동에서 다시 묻는다', async () => {
    h.extra = { degraded_sources: ['features'] };
    await renderSettled();
    h.extra = {};
    act(() => h.onMoveEnd?.({ target: h.map }));
    await waitFor(() => expect(h.requests).toHaveLength(2));
    act(() => h.onMoveEnd?.({ target: h.map }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(h.requests).toHaveLength(2);
  });

  it('다른 번호로 담은 곳이면 그 번호를 대신하는 표시도 그리지 않는다', async () => {
    h.items = [EVENT_FEATURE, { ...RESTAURANT_FEATURE, same_feature_ids: ['f-other', 'f-saved'] }];
    await renderSettled({ hiddenFeatureIds: new Set(['f-saved']) });
    await tap(kind('event'));
    await waitFor(() => expect(legendIds()).toEqual(['f-event']));
  });

  it('일정에 넣어 숨긴 장소만 와도 빈 결과 안내를 띄우지 않는다', async () => {
    h.items = [EVENT_FEATURE];
    await renderSettled({ hiddenFeatureIds: new Set(['f-event']) });
    await tap(kind('event'));
    expect(screen.queryAllByTestId('trip-map-feature-style')).toHaveLength(0);
    expect(
      screen.queryByText(/장소가 없습니다|지도를 움직여|0건 표시|일부 장소만 표시/),
    ).toBeNull();
  });

  it('잠깐 뜨는 줄(칩 안내·조회 상태)은 맞춤 패널(상태 카드)보다 아래에 있다 — 떠도 카드를 밀지 않는다', async () => {
    h.transport.enabled = new Set(['fuel_station']);
    render(<TripMapView points={[POI]} showFeatures transportLayers overlayTopLeft={search} />);
    expect(h.requests).toHaveLength(0);
    await tap(kind('place'));
    await tap(group(RESTAURANT));
    const card = screen.getByTestId('map-layer-status');
    const hint = screen.getByTestId('map-chip-status-text');
    expect(card.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 짧은 지도에서는 카드가 줄어들어 안에서 스크롤한다.
    expect(card).toHaveClass('min-h-0', 'shrink', 'overflow-y-auto');
  });

  it('교통 상세를 열면 저장 장소 미리보기도 해제한다', async () => {
    const onSelectPoi = vi.fn();
    await renderSettled({
      selectedPoiId: POI.poiId,
      poiPreview: {
        poi_id: POI.poiId,
        feature_id: 'saved',
        feature: { category: '01040103', category_label: '전시관' },
      },
      showSelectedPoiPopup: false,
      onSelectPoi,
    });
    expect(screen.getByTestId('feature-popup-category')).toHaveTextContent('전시관');
    fireEvent.click(screen.getByTestId('transport-probe'));
    expect(onSelectPoi).toHaveBeenCalledWith(null);
  });

  it('고른 장소 popup은 새 선택에 맞지 않으면 닫고, 맞으면 남긴다', async () => {
    h.items = [RESTAURANT_FEATURE];
    await renderSettled();
    await waitFor(() => screen.getByRole('button', { name: '마커 을지로 식당' }));
    fireEvent.click(screen.getByRole('button', { name: '마커 을지로 식당' }));
    expect(screen.getByTestId('mock-popup')).toBeInTheDocument();

    // 음식점(0201)은 이 장소(02010100)를 포함한다 — 남는다.
    await tap(group(RESTAURANT));
    expect(screen.getByTestId('mock-popup')).toBeInTheDocument();
    // 축제·행사만 — 이 장소는 빠진다.
    await tap(group(RESTAURANT));
    await tap(kind('event'));
    expect(screen.queryByTestId('mock-popup')).toBeNull();
  });

  it('화장실을 끄면 조회에 실패해도 화장실의 마커와 popup이 남지 않는다', async () => {
    const toilet = {
      ...RESTAURANT_FEATURE,
      feature_id: 'f-toilet',
      name: '공중화장실',
      category: '05060000',
    };
    h.items = [toilet];
    await renderSettled();
    for (const off of ['all', 'chip']) {
      h.fail = null;
      if (off === 'chip') for (const k of ['place', 'event', 'notice']) await tap(kind(k));
      await tap(group('05060000'));
      fireEvent.click(await screen.findByRole('button', { name: '마커 공중화장실' }));
      expect(screen.getByTestId('mock-popup')).toBeInTheDocument();
      h.fail = new Error('boom');
      await tap(off === 'all' ? kind('all') : group('05060000'));
      expect(screen.queryByTestId('mock-popup')).toBeNull();
      expect(screen.queryByRole('button', { name: '마커 공중화장실' })).toBeNull();
    }
  });

  it('빈 결과여도 분류 선택을 유지하고 전체로 돌아올 수 있다', async () => {
    await renderSettled();
    await tap(kind('notice'));
    expect(kind('notice')).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.queryByText(/장소가 없습니다|지도를 움직여|0건 표시|일부 장소만 표시/),
    ).toBeNull();
    await tap(kind('all'));
    expect(kind('all')).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.queryByText(/장소가 없습니다|지도를 움직여|0건 표시|일부 장소만 표시/),
    ).toBeNull();
  });
});

describe('TripMapView 칩 줄 — 낮은 줌의 서버 묶음', () => {
  // 2026-12-03 prod: 여행 지도를 수도권~충청까지 줄인(z8) 화면에서 '휴게소' 칩을 누르면 Map이 items 0·clusters 39(휴게소
  // 79곳)를 줬는데 여행 지도가 묶음을 버려 "고른 분류(휴게소)의 장소가 없습니다"가 떴다.
  const REST_AREA = '06040100';
  const CLUSTERS = [
    { cluster_key: '41463', coord: { lon: 127.11, lat: 37.27 }, feature_count: 4 },
    { cluster_key: '43150', coord: { lon: 127.53, lat: 36.98 }, feature_count: 3 },
  ];

  it.each([
    [300, 0, 650, 300],
    [0, 240, 500, 180],
    [300, 240, 650, 180],
  ])(
    '음식점을 켜면 왼쪽 %i·아래 %i 픽셀을 뺀 화면 가운데를 유지한다',
    async (left, bottom, x, y) => {
      const map = h.map as ReturnType<typeof fakeMap>;
      let zoom = 8;
      map.getZoom = () => zoom;
      map.easeTo.mockImplementation((options) => {
        zoom = options.zoom;
      });
      const unproject = vi.fn(() => ({ lng: 127.1, lat: 37.4 }));
      Object.assign(map, { unproject });
      const container = map.getContainer();
      const boundary = document.createElement('div');
      boundary.dataset.mapFitBoundary = '';
      const area = document.createElement('div');
      area.dataset.mapFitArea = '';
      const sheet = document.createElement('div');
      sheet.dataset.mapFitBottom = '';
      boundary.append(container, area, sheet);
      container.getBoundingClientRect = () => new DOMRect(10, 60, 1000, 600);
      area.getBoundingClientRect = () => new DOMRect(10 + left, 60, 1000 - left, 600);
      sheet.getBoundingClientRect = () => new DOMRect(10, 660 - bottom, 1000, bottom);
      await renderSettled({ points: [] }, 300);
      await tap(group(RESTAURANT));
      expect(unproject).toHaveBeenCalledWith([x, y]);
      expect(map.easeTo).toHaveBeenCalledExactlyOnceWith({
        around: { lng: 127.1, lat: 37.4 },
        zoom: 13,
        duration: 0,
      });
      expect(h.requests.at(-1)).toEqual({ limit: 2000, categoryGroups: [RESTAURANT] });
    },
  );

  it('여행 지도에서 보이던 휴게소를 확대할 때 왼쪽 패널을 피한다', async () => {
    const map = h.map as ReturnType<typeof fakeMap>;
    map.getZoom = () => 8;
    const container = map.getContainer();
    const boundary = document.createElement('div');
    boundary.dataset.mapFitBoundary = '';
    const area = document.createElement('div');
    area.dataset.mapFitArea = '';
    boundary.append(container, area);
    container.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 600);
    area.getBoundingClientRect = () => new DOMRect(300, 0, 700, 600);
    h.items = [{ ...RESTAURANT_FEATURE, category: '06040101', name: '솔빛휴게소' }];
    await renderSettled({ points: [] }, 300);
    await tap(group(REST_AREA));
    expect(map.easeTo).toHaveBeenCalledExactlyOnceWith({
      center: [126.99, 37.56],
      offset: [150, 0],
      zoom: 13,
      duration: 0,
    });
  });

  it('묶음만 온 범위는 비었다고 하지 않고 묶음 거품을 그린다', async () => {
    await renderSettled();
    h.clusters = CLUSTERS;
    expect(await tap(group(REST_AREA))).toEqual([{ limit: 2000, categoryGroups: [REST_AREA] }]);
    await waitFor(() =>
      expect(
        screen.getAllByTestId('trip-map-feature-cluster').map((el) => el.dataset.featureCount),
      ).toEqual(['4', '3']),
    );
    expect(screen.queryByTestId('trip-map-features-empty')).toBeNull();
    // 휴게소만 센 묶음은 개수 대신 휴게소 아이콘이고, 개수는 접근 이름에 있다.
    expect(
      screen.getAllByTestId('mock-cluster-bubble').map((el) => el.getAttribute('aria-label')),
    ).toEqual(['묶음 휴게소 4곳 — 눌러 확대', '묶음 휴게소 3곳 — 눌러 확대']);
    expect(screen.getAllByTestId('rest-area-cluster')).toHaveLength(2);
    // 다른 분류가 섞이면 개수를 보이는 라벨로 준다(휴대폰에는 hover가 없다).
    await tap(group(RESTAURANT));
    await waitFor(() =>
      expect(screen.getAllByTestId('mock-cluster-bubble').map((el) => el.textContent)).toEqual([
        '4곳',
        '3곳',
      ]),
    );
    // 서버 묶음은 장소 마커와 섞어 묶지 않고 공용 서버 묶음 층(반경 44)으로 간다.
    expect(h.clientClustered.filter((id) => id.startsWith('cluster:'))).toEqual([]);
    expect(h.serverLayer).toEqual(expect.arrayContaining(['cluster:41463', 'cluster:43150']));
  });

  it("'전체'일 때는 묶음을 그리지 않는다 — 여행 지도의 보조 장소가 낮은 줌에서 지도를 덮지 않게", async () => {
    h.clusters = CLUSTERS;
    await renderSettled();
    // 첫 조회(전체)의 응답이 반영될 때까지 기다린 뒤 본다.
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryAllByTestId('trip-map-feature-cluster')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /묶음 — 눌러 확대$/ })).toBeNull();
    // 분류를 고르면 같은 응답의 묶음이 보인다.
    await tap(group(REST_AREA));
    await waitFor(() => expect(screen.getAllByTestId('trip-map-feature-cluster')).toHaveLength(2));
  });

  it.each([
    [8, 13],
    [12, 15],
    [18, 18],
  ])('줌 %i의 묶음을 누르면 그 자리로 이동하고 줌 %i을 적용한다', async (current, target) => {
    await renderSettled();
    h.clusters = CLUSTERS;
    await tap(group(REST_AREA));
    const bubble = await screen.findByRole('button', { name: '묶음 휴게소 3곳 — 눌러 확대' });
    const map = h.map as ReturnType<typeof fakeMap>;
    map.getZoom = () => current;
    map.flyTo.mockClear();
    fireEvent.click(bubble);
    expect(map.stop).toHaveBeenCalledBefore(map.flyTo);
    expect(map.flyTo).toHaveBeenLastCalledWith({ center: [127.53, 36.98], zoom: target });
  });

  it('칩을 바꾸면 낡은 묶음을 바로 내리고, 새 응답에도 장소·묶음이 없을 때만 비었다고 알린다', async () => {
    h.clusters = CLUSTERS;
    await renderSettled();
    await tap(group(REST_AREA));
    await waitFor(() => expect(screen.getAllByTestId('trip-map-feature-cluster')).toHaveLength(2));
    const release = holdResponses();
    await tap(kind('notice'));
    expect(screen.queryAllByTestId('trip-map-feature-cluster')).toHaveLength(0);
    h.clusters = [];
    await release();
    await waitFor(() => expect(screen.queryByTestId('trip-map-features-loading')).toBeNull());
    expect(
      screen.queryByText(/장소가 없습니다|지도를 움직여|0건 표시|일부 장소만 표시/),
    ).toBeNull();
  });
});

describe('TripMapView — 상세에서 옮겨 간 역', () => {
  const STATION = {
    featureId: 'f-cityhall',
    lineKey: null,
    name: '시청',
    lngLat: [127.01, 37.51] as [number, number],
  };
  const marker = (name: string) => screen.getAllByRole('button', { name: `마커 ${name}` });

  it('칩을 모두 꺼도 이름과 함께 강조하고, 처음 고른 여행 장소의 강조는 푼다', async () => {
    await renderSettled({ selectedPoiId: POI.poiId, visitedStation: STATION });
    await tap(kind('all'));
    const [station, ...rest] = marker('시청역');
    expect(rest).toEqual([]);
    expect(station).toHaveAttribute('data-label', '시청역');
    expect(station).toHaveAttribute('data-selected', 'true');
    expect(marker('여행 장소')[0]).toHaveAttribute('data-selected', 'false');
  });

  it('표식을 눌러 상세가 닫혀도 팝업이 열린 동안 표식이 남는다', async () => {
    const view = await renderSettled({ visitedStation: STATION });
    await tap(marker('시청역')[0]!);
    view.rerender(
      <TripMapView points={[POI]} showFeatures transportLayers overlayTopLeft={search} />,
    );
    expect(marker('시청역')).toHaveLength(1);
  });

  it('목록에 있는 역은 두 번 그리지 않는다', async () => {
    h.items = [
      { ...RESTAURANT_FEATURE, feature_id: 'f-cityhall', name: '시청역', category: '06030200' },
    ];
    await renderSettled({ visitedStation: STATION });
    await waitFor(() => expect(legendIds()).toEqual(['f-cityhall']));
    expect(marker('시청역')).toHaveLength(1);
    expect(marker('시청역')[0]).toHaveAttribute('data-selected', 'true');
  });

  it('여행에 넣은 역이면 그 여행 장소를 강조한다', async () => {
    await renderSettled({ visitedStation: { ...STATION, featureId: POI.featureId! } });
    expect(screen.queryByRole('button', { name: '마커 시청역' })).toBeNull();
    expect(marker('여행 장소')).toHaveLength(1);
    expect(marker('여행 장소')[0]).toHaveAttribute('data-selected', 'true');
  });
});

// #860: 일정 핀·지도 장소의 클라이언트 묶음도 라이브러리 기본 확대(따라가기 해제 없음) 대신 같은 확대 길을 탄다.
describe('TripMapView — 클라이언트 묶음 거품', () => {
  it('일정 핀 묶음을 누르면 풀림 줌으로 확대하고, 거품은 보통 층(z)이다', async () => {
    h.mergeClient = true;
    await renderSettled();
    const bubble = screen.getByRole('button', { name: '묶음 1곳 묶음 — 눌러 확대' });
    expect(Number(bubble.dataset.z)).toBe(MARKER_Z_CLIENT_CLUSTER);
    const map = h.map as ReturnType<typeof fakeMap>;
    map.flyTo.mockClear();
    fireEvent.click(bubble);
    expect(map.stop).toHaveBeenCalledBefore(map.flyTo);
    // 개별 마커 줌보다 더 확대해야 묶음이 풀리면 그 단계까지 간다.
    expect(map.flyTo).toHaveBeenLastCalledWith({ center: [127.0, 37.5], zoom: 15 });
  });

  it('"지도 표식 건너뛰기" 링크는 표식 층 앞에 있고, 누르면 표식 층 뒤 도착점으로 포커스를 옮긴다', async () => {
    h.mergeClient = true;
    await renderSettled();
    const link = screen.getByRole('link', { name: '지도 표식 건너뛰기' });
    expect(link).toHaveAttribute('data-slot', 'map-marker-skip-link');
    const target = screen.getByText('지도 표식 끝');
    expect(target).toHaveAttribute('data-slot', 'map-marker-skip-target');
    expect(target).toHaveAttribute('tabindex', '-1');
    expect(link).toHaveAttribute('href', `#${encodeURIComponent(target.id)}`);
    const marker = screen.getByRole('button', { name: '묶음 1곳 묶음 — 눌러 확대' });
    expect(link.compareDocumentPosition(marker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(marker.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(link);
    expect(document.activeElement).toBe(target);
  });
});
