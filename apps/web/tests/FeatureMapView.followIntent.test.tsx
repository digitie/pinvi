import { Fragment, useEffect, type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlaceSearchResult } from '@pinvi/schemas';

// 탐색 지도 배선(2026-11-28 "dmz 자생" 보고, PR #816): 사용자가 고른 카메라 이동(검색 결과 선택·서버 묶음
// 마커·"여기서 주변 보기")은 옮기기 **직전에** 내 위치 따라가기에 알려야 한다 — 그래야 다음 위치 갱신이 지도를
// 내 위치로 되돌리지 않는다. CI에는 VWorld 키가 없어 지도를 대역으로 세운다.

const h = vi.hoisted(() => ({
  map: null as unknown,
  onContextMenu: null as ((event: unknown) => void) | null,
  onSearchSelect: null as ((result: unknown) => void) | null,
  notifyUserMove: vi.fn(),
  /** 지도 캔버스 대역 — 묶음 확대 뒤 포커스가 여기로 온다. */
  canvas: null as HTMLCanvasElement | null,
  /** 클라이언트 묶음(ClusterLayer)에 넘어간 point id — 서버 묶음은 여기 오면 안 된다. */
  clientClustered: [] as string[],
  /** 서버 묶음 층(`ServerClusterBubbleLayer`, 반경 44)에 넘어간 point id. */
  serverLayer: [] as string[],
  /** true면 서버 묶음 층의 점을 모두 한 거품으로 합쳐 그린다(화면 충돌 합치기 대역, 풀림 줌 12). */
  mergeServer: false,
  /** true면 장소 층(반경 48)의 점을 한 클라이언트 묶음(풀림 줌 13)으로 합쳐 그린다. */
  mergePlaces: false,
  inBoundsItems: [] as unknown[],
  inBoundsClusters: [
    { cluster_key: 'c-1', coord: { lon: 127.2, lat: 37.7 }, feature_count: 12 },
  ] as unknown[],
}));

vi.mock('@/components/map/vworldPrimitives', () => ({
  VWorldMap: ({
    onLoad,
    onContextMenu,
    children,
  }: {
    onLoad?: (map: unknown) => void;
    onContextMenu?: (event: unknown) => void;
    children?: ReactNode;
  }) => {
    h.onContextMenu = onContextMenu ?? null;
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
    points: { id: string; lngLat: [number, number] }[];
    renderMarker: (point: unknown) => ReactNode;
    renderCluster?: (cluster: unknown, count: number, index: unknown) => ReactNode;
    radius?: number;
  }) => {
    (radius === 44 ? h.serverLayer : h.clientClustered).push(...points.map((point) => point.id));
    if (radius === 36 && h.mergePlaces && renderCluster && points.length > 0) {
      const placeCluster = {
        properties: { cluster: true, cluster_id: 9, point_count: points.length },
        geometry: { type: 'Point', coordinates: [127.05, 37.3] },
      };
      const index = { getClusterExpansionZoom: () => 13, getLeaves: () => [] };
      return <>{renderCluster(placeCluster, points.length, index)}</>;
    }
    if (radius === 44 && h.mergeServer && renderCluster && points.length > 1) {
      const index = {
        getLeaves: () => points.map((point) => ({ properties: point })),
        getClusterExpansionZoom: () => 12,
      };
      const merged = {
        properties: { cluster: true, cluster_id: 7, point_count: points.length },
        geometry: { type: 'Point', coordinates: [127.12, 37.28] },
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
    <button type="button" aria-label={ariaLabel} data-z={zIndex} onClick={onClick}>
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
    ariaLabel?: string;
    label?: string;
    onClick?: () => void;
  }) => <button type="button" aria-label={ariaLabel} data-label={label} onClick={onClick} />,
  MapContextMenu: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  MapFallback: () => null,
  MapLoadingSkeleton: () => null,
  Popup: () => null,
  UserLocationMarker: () => null,
  WeatherMarker: () => null,
}));
vi.mock('@/components/map/MapSearchBox', () => ({
  MapSearchBox: ({ onSelect }: { onSelect: (result: unknown) => void }) => {
    h.onSearchSelect = onSelect;
    return null;
  },
}));
vi.mock('@/components/map/MyLocationControl', () => ({
  useMyLocationControl: () => ({
    mode: 'follow',
    position: null,
    notifyUserMove: h.notifyUserMove,
    holdWhileLocating: () => {},
  }),
  MyLocationControl: () => null,
}));
vi.mock('@/components/map/ExploreFeatureMarker', () => ({
  ExploreFeatureMarker: () => null,
}));
vi.mock('@/components/map/TransportMarkers', () => ({
  TransportMarkers: () => null,
  TransportMarkerLegend: () => null,
}));
vi.mock('@/components/map/TransportDetailDialog', () => ({ TransportDetailDialog: () => null }));
vi.mock('@/components/map/FeatureDetailModalController', () => ({
  FeatureDetailModalController: () => null,
}));
vi.mock('@/components/map/FeatureRequestDialog', () => ({ FeatureRequestDialog: () => null }));
vi.mock('@/lib/useTransportLayers', () => ({
  useTransportLayers: () => ({
    visible: false,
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
vi.mock('@/lib/useAbortableLoad', () => ({ useAbortableLoad: () => {} }));
vi.mock('@/lib/popupClearance', () => ({ usePopupClearOfOverlays: () => {} }));
// 자동 센터링은 권한이 없어 바로 끝난다 — 그 뒤 화면 범위 조회가 열린다.
vi.mock('@/lib/locationAdapter', () => ({
  webLocationAdapter: { getPermissionState: async () => 'denied' },
}));
vi.mock('@/lib/locationConsent', () => ({ getLocationConsentState: async () => 'missing' }));
vi.mock('@pinvi/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pinvi/api-client')>();
  return {
    ...actual,
    featureApi: () => ({
      inBounds: async () => ({
        items: h.inBoundsItems,
        clusters: h.inBoundsClusters,
        cluster_unit: 'grid',
        zoom: 9,
        bbox: { lng_min: 126.5, lat_min: 37.0, lng_max: 127.5, lat_max: 38.0 },
      }),
      weather: async () => null,
    }),
    weatherApi: () => ({
      markersInBounds: async () => ({
        items: [],
        zoom: 9,
        bbox: { lng_min: 126.5, lat_min: 37.0, lng_max: 127.5, lat_max: 38.0 },
      }),
    }),
  };
});

import { FeatureMapView } from '@/components/map/FeatureMapView';
import { MARKER_Z_CLIENT_CLUSTER } from '@/lib/markerStacking';

function fakeMap() {
  return {
    getZoom: () => 9,
    getCenter: () => ({ lng: 127, lat: 37.5 }),
    isMoving: () => false,
    project: (to: [number, number] | { lng: number; lat: number }) => {
      const [lng, lat] = Array.isArray(to) ? to : [to.lng, to.lat];
      return { x: lng * 1e4, y: -lat * 1e4 };
    },
    getBounds: () => ({
      getWest: () => 126.5,
      getSouth: () => 37.0,
      getEast: () => 127.5,
      getNorth: () => 38.0,
    }),
    getContainer: () => document.createElement('div'),
    getCanvas: () => {
      if (!h.canvas) {
        h.canvas = document.createElement('canvas');
        h.canvas.tabIndex = 0;
        document.body.appendChild(h.canvas);
      }
      return h.canvas;
    },
    stop: vi.fn(),
    once: vi.fn(),
    flyTo: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  };
}

function expectNotifiedBeforeFly(map: ReturnType<typeof fakeMap>) {
  expect(h.notifyUserMove).toHaveBeenCalledTimes(1);
  expect(map.flyTo).toHaveBeenCalledTimes(1);
  expect(h.notifyUserMove.mock.invocationCallOrder[0]!).toBeLessThan(
    map.flyTo.mock.invocationCallOrder[0]!,
  );
}

/** 렌더 뒤 자동 센터링·화면 범위 조회가 끝날 때까지 기다린다(묶음 마커가 보이면 끝). */
async function renderSettled() {
  render(<FeatureMapView apiKey="test" />);
  return waitFor(() => screen.getByRole('button', { name: '12곳 묶음 — 눌러 확대' }));
}

afterEach(() => {
  h.notifyUserMove.mockReset();
  h.onContextMenu = null;
  h.onSearchSelect = null;
  h.clientClustered = [];
  h.serverLayer = [];
  h.mergeServer = false;
  h.mergePlaces = false;
  h.inBoundsItems = [];
  h.inBoundsClusters = [
    { cluster_key: 'c-1', coord: { lon: 127.2, lat: 37.7 }, feature_count: 12 },
  ];
});

describe('FeatureMapView — 사용자가 고른 이동은 옮기기 직전에 따라가기에 알린다', () => {
  it('검색 결과 선택', async () => {
    const map = fakeMap();
    h.map = map;
    await renderSettled();
    const dmz = {
      source: 'feature',
      name: 'DMZ자생식물원',
      coord: { lon: 128.1306, lat: 38.2797 },
      feature_id: 'feat-dmz-garden',
      category: 'garden',
      marker_color: 'P-07',
      marker_icon: 'garden',
    } as unknown as PlaceSearchResult;
    act(() => h.onSearchSelect?.(dmz));
    expectNotifiedBeforeFly(map);
    expect(map.flyTo).toHaveBeenCalledWith({ center: [128.1306, 38.2797], zoom: 15 });
  });

  it('좌표 없는 검색 결과(상세만 연다)는 지도를 옮기지 않으므로 알리지 않는다', async () => {
    const map = fakeMap();
    h.map = map;
    await renderSettled();
    act(() =>
      h.onSearchSelect?.({ source: 'feature', name: '좌표 없음', coord: null, feature_id: 'f-x' }),
    );
    expect(h.notifyUserMove).not.toHaveBeenCalled();
    expect(map.flyTo).not.toHaveBeenCalled();
  });

  it.each([
    [360, 0, 180, 0],
    [0, 300, 0, -150],
    [360, 300, 180, -150],
  ])('묶음을 누르면 왼쪽 %i·아래 %i 픽셀을 피해 확대한다', async (left, bottom, x, y) => {
    const map = fakeMap();
    const boundary = document.createElement('div');
    boundary.dataset.mapFitBoundary = '';
    const container = map.getContainer();
    const area = document.createElement('div');
    const panel = document.createElement('div');
    area.dataset.mapFitArea = '';
    panel.dataset.mapFitBottom = '';
    boundary.append(container, area, panel);
    container.getBoundingClientRect = () => new DOMRect(0, 64, 900, 800);
    area.getBoundingClientRect = () => new DOMRect(left, 64, 900 - left, 800);
    // 시트가 없을 때 바닥에서 떨어진 내 위치 버튼은 확대 중심을 바꾸지 않는다.
    panel.getBoundingClientRect = () =>
      bottom ? new DOMRect(0, 864 - bottom, 900, bottom) : new DOMRect(844, 756, 44, 44);
    h.map = { ...map, getContainer: () => container, getBearing: () => 0 };
    fireEvent.click(await renderSettled());
    expectNotifiedBeforeFly(map);
    expect(map.flyTo).toHaveBeenCalledWith({ center: [127.2, 37.7], zoom: 13, offset: [x, y] });
    expect(document.activeElement).toBe(h.canvas);
  });

  it('서버 묶음 마커', async () => {
    const map = fakeMap();
    h.map = map;
    const cluster = await renderSettled();
    // 개수는 hover 없이도 보이는 라벨이다(휴대폰, #857 리뷰).
    expect(cluster).toHaveTextContent('12곳');
    fireEvent.click(cluster);
    expectNotifiedBeforeFly(map);
    expect(map.flyTo).toHaveBeenCalledWith({ center: [127.2, 37.7], zoom: 13 });
  });

  it('"여기서 주변 보기"', async () => {
    const map = fakeMap();
    h.map = map;
    await renderSettled();
    act(() =>
      h.onContextMenu?.({
        originalEvent: { clientX: 10, clientY: 20 },
        lngLat: { lng: 127.05, lat: 37.55 },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '여기서 주변 보기' }));
    expectNotifiedBeforeFly(map);
    expect(map.flyTo).toHaveBeenCalledWith({ center: [127.05, 37.55], zoom: 15 });
  });
});

// #857 후속: 탐색 지도도 여행 지도처럼 서버 묶음을 장소와 섞어 묶지 않는다(공용 `ServerClusterBubbleLayer`). 예전에는 묶음과 장소를 한 `ClusterLayer`에
// 섞어 이웃 시군구 묶음이 한 거품("2" — 묶음 수)으로 합쳐졌고, 그 거품은 라이브러리가 직접 확대해 따라가기 해제를 건너뛰었다.
describe('FeatureMapView — 서버 묶음은 장소와 섞지 않고 공용 서버 묶음 층으로 그린다', () => {
  const NEIGHBORS = [
    { cluster_key: '41463', coord: { lon: 127.11, lat: 37.27 }, feature_count: 4 },
    { cluster_key: '41465', coord: { lon: 127.13, lat: 37.29 }, feature_count: 3 },
  ];
  const bubbles = () => screen.getAllByRole('button', { name: /곳 묶음 — 눌러 확대$/ });

  it('서버 묶음은 장소와 다른 층(반경 44)으로 가고, 합쳐지지 않은 묶음은 묶음마다 거품 하나·라벨은 장소 수', async () => {
    h.map = fakeMap();
    h.inBoundsClusters = NEIGHBORS;
    h.inBoundsItems = [
      {
        feature_id: 'f-giheung',
        kind: 'place',
        name: '기흥휴게소',
        coord: { lon: 127.12, lat: 37.28 },
        marker_color: 'P-05',
        marker_icon: 'fuel',
      },
    ];
    render(<FeatureMapView apiKey="test" />);
    await waitFor(() => expect(bubbles()).toHaveLength(2));
    expect(bubbles().map((el) => el.textContent)).toEqual(['4곳', '3곳']);
    expect(h.clientClustered).toContain('f-giheung');
    expect(h.clientClustered.filter((id) => id === '41463' || id === '41465')).toEqual([]);
    expect(h.serverLayer).toEqual(expect.arrayContaining(['41463', '41465']));
    expect(h.serverLayer).not.toContain('f-giheung');
    // 숨은 범례(live 검사용)는 그대로 묶음도 나열한다.
    expect(
      screen
        .getAllByTestId('feature-map-marker-style')
        .filter((el) => el.dataset.kind === 'cluster')
        .map((el) => el.dataset.markerCount),
    ).toEqual(['4', '3']);
  });

  it('거품을 누르면 그 묶음 자리로 개별 마커까지 확대하고, 옮기기 직전에 따라가기에 알린다', async () => {
    const map = fakeMap();
    h.map = map;
    h.inBoundsClusters = NEIGHBORS;
    render(<FeatureMapView apiKey="test" />);
    await waitFor(() => expect(bubbles()).toHaveLength(2));
    fireEvent.click(bubbles()[1]!);
    expectNotifiedBeforeFly(map);
    expect(map.flyTo).toHaveBeenCalledWith({ center: [127.13, 37.29], zoom: 13 });
  });

  it('화면에서 겹쳐 합친 거품은 장소 수 합을 달고, 누르면 따라가기를 끈 뒤 개별 마커까지 확대한다', async () => {
    const map = fakeMap();
    h.map = map;
    h.inBoundsClusters = NEIGHBORS;
    h.mergeServer = true;
    render(<FeatureMapView apiKey="test" />);
    const merged = await screen.findByRole('button', { name: '7곳 묶음 — 눌러 확대' });
    expect(merged).toHaveTextContent('7곳');
    expect(bubbles()).toHaveLength(1);
    fireEvent.click(merged);
    expectNotifiedBeforeFly(map);
    // 줌 12에서 서버 거품이 풀려도 장소가 다시 묶이므로 줌 13까지 간다.
    expect(map.flyTo).toHaveBeenCalledWith({ center: [127.12, 37.28], zoom: 13 });
  });

  it('묶음만 온 범위에서는 빈 결과 문구가 없다', async () => {
    h.map = fakeMap();
    h.inBoundsClusters = NEIGHBORS;
    render(<FeatureMapView apiKey="test" />);
    await waitFor(() => expect(bubbles()).toHaveLength(2));
    expect(screen.queryByTestId('feature-map-empty')).toBeNull();
  });
});

// #860: 장소 클라이언트 묶음(라이브러리 기본 거품)은 스스로 flyTo해 따라가기를 끄지 못했다 — 따라가는 중이면 다음 위치 갱신이
// 시점을 되돌렸다. 이제 서버 묶음과 같은 길(notify → clusterFlyZoom)이고, 누른 거품이 사라져도 포커스는 지도 캔버스에 남는다.
describe('FeatureMapView — 장소 묶음 거품', () => {
  it('누르면 옮기기 직전에 따라가기에 알리고 max(+3, 풀림 줌)으로, 포커스는 지도 캔버스로 간다', async () => {
    const map = fakeMap();
    h.map = map;
    h.mergePlaces = true;
    h.inBoundsClusters = [];
    h.inBoundsItems = [
      {
        feature_id: 'f-a',
        kind: 'place',
        name: 'A',
        coord: { lon: 127.04, lat: 37.3 },
        marker_color: 'P-01',
        marker_icon: 'cafe',
      },
      {
        feature_id: 'f-b',
        kind: 'place',
        name: 'B',
        coord: { lon: 127.06, lat: 37.3 },
        marker_color: 'P-01',
        marker_icon: 'cafe',
      },
    ];
    render(<FeatureMapView apiKey="test" />);
    const bubble = await screen.findByRole('button', { name: '2곳 묶음 — 눌러 확대' });
    expect(Number(bubble.dataset.z)).toBe(MARKER_Z_CLIENT_CLUSTER);
    bubble.focus();
    fireEvent.click(bubble);
    expectNotifiedBeforeFly(map);
    // 지금 줌 9 → +3은 12, 묶음이 풀리는 줌 13이 더 크다.
    expect(map.flyTo).toHaveBeenCalledWith({ center: [127.05, 37.3], zoom: 13 });
    expect(document.activeElement).toBe(h.canvas);
  });

  it('"지도 표식 건너뛰기" 링크는 표식 층 앞, 도착점은 그 뒤 — 누르면 도착점으로 포커스', async () => {
    h.map = fakeMap();
    await renderSettled();
    const link = screen.getByRole('link', { name: '지도 표식 건너뛰기' });
    expect(link).toHaveAttribute('data-slot', 'map-marker-skip-link');
    const target = screen.getByText('지도 표식 끝');
    expect(target).toHaveAttribute('data-slot', 'map-marker-skip-target');
    expect(target).toHaveAttribute('tabindex', '-1');
    expect(link).toHaveAttribute('href', `#${encodeURIComponent(target.id)}`);
    const bubble = screen.getByRole('button', { name: '12곳 묶음 — 눌러 확대' });
    expect(link.compareDocumentPosition(bubble) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bubble.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(link);
    expect(document.activeElement).toBe(target);
  });
});
