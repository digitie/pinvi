import { Fragment, useEffect, type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaceSearchResult } from '@pinvi/schemas';

// 탐색 지도 분류 칩(2차, OR) — `docs/architecture/explore-map-category-chips.md` §2.2 시퀀스 ①~⑤와 popup 출처
// 규칙을 실제 FeatureMapView 배선으로 고정한다. 변화 감지는 상태로, 요청은 쿼리로 한다 — 같은 쿼리면 0건이다.
// 지도는 대역이고, 화면 범위를 조회마다 조금씩 옮겨 viewport 캐시가 요청을 가리지 않게 한다.

type InBoundsParams = {
  excludeCategoryGroups?: readonly string[];
  unclusteredCategoryGroups?: readonly string[];
  recommendations?: readonly string[];
  forestGroups?: readonly string[];
  kinds?: string[];
  categoryGroups?: readonly string[];
};

const h = vi.hoisted(() => ({
  map: null as unknown,
  transport: false,
  mobile: false,
  closeTransport: vi.fn(),
  onSearchSelect: null as ((result: unknown) => void) | null,
  requests: [] as InBoundsParams[],
  /** 확대에 따라 붙는 제외·묶지 않음 조건까지 담은 마지막 요청. */
  lastParams: null as InBoundsParams | null,
  zoom: 14,
  items: [] as unknown[],
  clusters: [] as unknown[],
  /** 응답에 더할 값(`degraded_sources`·`truncated`). */
  extra: {} as Record<string, unknown>,
  toggleTransport: vi.fn(),
  onMoveEnd: null as ((event: unknown) => void) | null,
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
    useEffect(() => {
      h.onMoveEnd = onMoveEnd ?? null;
    }, [onMoveEnd]);
    useEffect(() => {
      onLoad?.(h.map);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return <div>{children}</div>;
  },
  ClusterLayer: ({
    points,
    renderMarker,
  }: {
    points: { id: string }[];
    renderMarker: (point: unknown) => ReactNode;
  }) => (
    <div data-testid="cluster-layer">
      {points.map((point) => (
        <Fragment key={point.id}>{renderMarker(point)}</Fragment>
      ))}
    </div>
  ),
  Marker: ({ ariaLabel, children }: { ariaLabel?: string; children?: ReactNode }) => (
    <button type="button" aria-label={ariaLabel}>
      {children}
    </button>
  ),
  MakiMarker: () => null,
  MapContextMenu: () => null,
  MapFallback: () => null,
  MapLoadingSkeleton: () => null,
  Popup: () => <div data-testid="mock-popup" />,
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
    mode: 'idle',
    position: null,
    notifyUserMove: () => {},
    holdWhileLocating: () => {},
  }),
  MyLocationControl: () => null,
}));
vi.mock('@/components/map/ExploreFeatureMarker', () => ({
  ExploreFeatureMarker: ({
    point,
    onSelect,
    hideLabel,
  }: {
    point: { title: string };
    hideLabel?: boolean;
    onSelect: (point: unknown) => void;
  }) => (
    <button
      type="button"
      aria-label={`마커 ${point.title}`}
      data-label-hidden={hideLabel ? 'true' : 'false'}
      onClick={() => onSelect(point)}
    />
  ),
}));
vi.mock('@/components/map/TransportMarkers', () => ({
  TransportMarkers: () => null,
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
vi.mock('@/components/map/FeatureRequestDialog', () => ({ FeatureRequestDialog: () => null }));
vi.mock('@/lib/useTransportLayers', () => ({
  useTransportLayers: () => ({
    visible: h.transport,
    enabled: new Set(),
    toggle: h.toggleTransport,
    onViewportChange: () => {},
    openDetail: () => {},
    closeDetail: h.closeTransport,
    points: [],
    selectedId: null,
    detail: null,
  }),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/map' }));
vi.mock('@/lib/useMobileWebLayout', () => ({ useMobileWebLayout: () => h.mobile }));
vi.mock('@/lib/useFeatureDetailCard', () => ({
  useFeatureDetailCard: () => ({ card: null, loading: false, error: null }),
}));
vi.mock('@/lib/useAbortableLoad', () => ({ useAbortableLoad: () => {} }));
vi.mock('@/lib/popupClearance', () => ({ usePopupClearOfOverlays: () => {} }));
vi.mock('@/lib/locationAdapter', () => ({
  webLocationAdapter: { getPermissionState: async () => 'denied' },
}));
vi.mock('@/lib/locationConsent', () => ({ getLocationConsentState: async () => 'missing' }));
vi.mock('@pinvi/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pinvi/api-client')>();
  return {
    ...actual,
    featureApi: () => ({
      inBounds: async (params: InBoundsParams) => {
        h.lastParams = params;
        h.requests.push({
          ...(params.recommendations ? { recommendations: params.recommendations } : {}),
          ...(params.kinds ? { kinds: [...params.kinds] } : {}),
          ...(params.categoryGroups?.length ? { categoryGroups: [...params.categoryGroups] } : {}),
          ...(params.forestGroups ? { forestGroups: [...params.forestGroups] } : {}),
        });
        return {
          items: h.items,
          clusters: h.clusters,
          cluster_unit: 'individual',
          zoom: 14,
          bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
          ...h.extra,
        };
      },
      weather: async () => null,
    }),
    weatherApi: () => ({
      markersInBounds: async () => ({
        items: [],
        zoom: 14,
        bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
      }),
    }),
  };
});

import { AppShell } from '@/components/app/AppShell';
import { FeatureMapView } from '@/components/map/FeatureMapView';
import { CHIP_HINT_VISIBLE_MS } from '@/lib/useExploreFilterChips';

function fakeMap() {
  let shift = 0;
  return {
    getZoom: () => h.zoom,
    getCenter: () => ({ lng: 127, lat: 37.5 }),
    isMoving: () => false,
    project: (to: [number, number] | { lng: number; lat: number }) => {
      const [lng, lat] = Array.isArray(to) ? to : [to.lng, to.lat];
      return { x: lng * 1e4, y: -lat * 1e4 };
    },
    easeTo: vi.fn(({ zoom }: { zoom: number }) => {
      h.zoom = zoom;
      h.onMoveEnd?.({ target: h.map });
    }),
    // 조회마다 범위를 조금 옮긴다 — 같은 쿼리를 다시 보내도 viewport 캐시가 요청을 가리지 않는다.
    getBounds: () => {
      shift += 0.001;
      return {
        getWest: () => 126.9 + shift,
        getSouth: () => 37.4,
        getEast: () => 127.1 + shift,
        getNorth: () => 37.6,
      };
    },
    getContainer: () => document.createElement('div'),
    flyTo: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  };
}

const DEFAULT = {};
const chip = (testId: string) => screen.getByTestId(testId);
const kind = (k: string) => chip(`map-kind-chip-${k}`);
const group = (code: string) => chip(`map-group-chip-${code}`);
const RESTAURANT = '02010000';
const CAFE = '02020000';
const LODGING = '03000000';
const SIGHTS = '01000000';
/** 역 칩의 키(대표 코드 = 기차역). 쿼리에는 지하철역 06030200도 함께 실린다. */
const STATION = '06030300';
const AIRPORT = '06050000';

async function renderSettled() {
  render(<FeatureMapView apiKey="test" />);
  await waitFor(() => expect(h.requests).toHaveLength(1));
  expect(h.requests[0]).toEqual(DEFAULT);
}

/** 칩을 누르고 요청 수 변화를 돌려준다(요청은 칩 핸들러 안에서 동기로 시작된다). */
async function tap(element: HTMLElement): Promise<InBoundsParams[]> {
  const before = h.requests.length;
  await act(async () => {
    fireEvent.click(element);
  });
  return h.requests.slice(before);
}

beforeEach(() => {
  h.mobile = false;
  h.map = fakeMap();
  h.transport = false;
  h.closeTransport.mockClear();
  h.requests = [];
  h.lastParams = null;
  h.zoom = 14;
  h.items = [];
  h.clusters = [];
  h.extra = {};
  h.toggleTransport.mockClear();
});

afterEach(() => {
  h.onSearchSelect = null;
});

it.each([true, false])('탐색 지도에 프로필 메뉴가 한 개만 있다 (모바일 %s)', async (mobile) => {
  h.mobile = mobile;
  render(
    <AppShell>
      <FeatureMapView apiKey="test" />
    </AppShell>,
  );
  await waitFor(() => expect(h.requests).toHaveLength(1));
  const profile = screen.getByRole('button', { name: '프로필 메뉴' });
  if (mobile) {
    expect(screen.getByTestId('feature-map')).toContainElement(profile);
    expect(profile.closest('[data-map-overlay]')).not.toBeNull();
  } else {
    expect(screen.getByRole('banner')).toContainElement(profile);
  }
});

describe('FeatureMapView 분류 칩 — 고정 시퀀스(§2.2)', () => {
  it('① 장소가 켜진 채 음식점 탭: 상태 불변, 보이는 안내, 다시 누르면 다시 알린다 — 요청 0건', async () => {
    await renderSettled();
    expect(await tap(kind('place'))).toEqual([{ kinds: ['place'] }]);

    expect(await tap(group(RESTAURANT))).toEqual([]);
    expect(group(RESTAURANT)).toHaveAttribute('aria-pressed', 'false');
    expect(kind('place')).toHaveAttribute('aria-pressed', 'true');
    const status = screen.getByTestId('map-chip-status');
    expect(status).toHaveAttribute('role', 'status');
    const first = screen.getByTestId('map-chip-status-text');
    expect(first).toHaveAttribute('data-visible', 'true');
    expect(first).toBeVisible();
    expect(first).toHaveTextContent('장소에 포함된 분류입니다');

    // 같은 칩을 다시 누르면 문구 노드를 다시 붙여 다시 낭독되게 한다.
    expect(await tap(group(RESTAURANT))).toEqual([]);
    const second = screen.getByTestId('map-chip-status-text');
    expect(second).not.toBe(first);
    expect(Number(second.dataset.seq)).toBeGreaterThan(Number(first.dataset.seq));
    expect(second).toHaveTextContent('장소에 포함된 분류입니다');
  });

  it('② 분류 3개를 고른 뒤 장소 탭: 분류는 눌린 채 포함 표시 — 다시 장소 탭이면 분류 3개가 실효로 돌아온다', async () => {
    await renderSettled();
    await tap(group(RESTAURANT));
    await tap(group(CAFE));
    expect(await tap(group(LODGING))).toEqual([{ categoryGroups: [RESTAURANT, CAFE, LODGING] }]);

    expect(await tap(kind('place'))).toEqual([{ kinds: ['place'] }]);
    for (const code of [RESTAURANT, CAFE, LODGING]) {
      expect(group(code)).toHaveAttribute('aria-pressed', 'true');
      expect(group(code)).toHaveAttribute('aria-disabled', 'true');
    }
    expect(group(SIGHTS)).toHaveAttribute('aria-pressed', 'false');
    expect(within(group(SIGHTS)).getByTestId('map-chip-pill')).toHaveClass('bg-surface-strong');
    // 장소를 켜고 끄는 변화는 낭독기에 알린다(눈에는 포함 표시만 바뀐다).
    expect(screen.getByTestId('map-chip-status-text')).toHaveTextContent(
      '장소를 켰습니다 — 음식점·카페·숙박도 장소에 포함됩니다',
    );
    expect(screen.getByTestId('map-chip-status-text')).toHaveClass('sr-only');

    expect(await tap(kind('place'))).toEqual([{ categoryGroups: [RESTAURANT, CAFE, LODGING] }]);
    expect(group(RESTAURANT)).not.toHaveAttribute('aria-disabled');
  });

  it("③ kind 2개 + 음식점에서 장소 탭: kind 3개가 모두 눌리고 '전체'는 안 눌림 — 쿼리는 기본, 다시 탭이면 복원", async () => {
    await renderSettled();
    await tap(kind('event'));
    await tap(kind('notice'));
    await tap(group(RESTAURANT));

    expect(await tap(kind('place'))).toEqual([DEFAULT]);
    for (const k of ['place', 'event', 'notice']) {
      expect(kind(k)).toHaveAttribute('aria-pressed', 'true');
    }
    expect(kind('all')).toHaveAttribute('aria-pressed', 'false');
    expect(group(RESTAURANT)).toHaveAttribute('aria-pressed', 'true');
    expect(group(RESTAURANT)).toHaveAttribute('aria-disabled', 'true');

    expect(await tap(kind('place'))).toEqual([
      { kinds: ['event', 'notice'], categoryGroups: [RESTAURANT] },
    ]);
  });

  it('④ 장소 + 음식점에서 전체 → 장소 → 장소: 마지막 칩을 끄면 빈 상태이고 음식점은 돌아오지 않는다', async () => {
    await renderSettled();
    await tap(group(RESTAURANT));
    await tap(kind('place'));

    expect(await tap(kind('all'))).toEqual([DEFAULT]);
    expect(group(RESTAURANT)).toHaveAttribute('aria-pressed', 'false');
    expect(await tap(kind('place'))).toEqual([{ kinds: ['place'] }]);
    expect(await tap(kind('place'))).toEqual([]);
    expect(kind('all')).toHaveAttribute('aria-pressed', 'false');
    expect(group(RESTAURANT)).toHaveAttribute('aria-pressed', 'false');
  });

  it('⑤ kind 3개가 모두 눌린 상태에서 전체: 칩 모양은 바뀌고 새 요청은 0건', async () => {
    await renderSettled();
    for (const k of ['place', 'event']) await tap(kind(k));
    // 마지막 칩으로 3개가 되면 쿼리는 기본과 같다 — 칩은 눌린 채 남는다.
    expect(await tap(kind('notice'))).toEqual([DEFAULT]);
    expect(kind('all')).toHaveAttribute('aria-pressed', 'false');

    expect(await tap(kind('all'))).toEqual([]);
    for (const k of ['place', 'event', 'notice']) {
      expect(kind(k)).toHaveAttribute('aria-pressed', 'false');
    }
    expect(kind('all')).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('FeatureMapView 분류 칩 — 아무것도 고르지 않음', () => {
  const restaurant = {
    feature_id: 'f-1',
    kind: 'place',
    name: '을지로 식당',
    coord: { lon: 126.99, lat: 37.56 },
    category: '02010100',
    category_label: '한식',
    marker_color: 'P-01',
    marker_icon: 'restaurant',
  };
  const marker = () => screen.queryByRole('button', { name: '마커 을지로 식당' });

  it("마지막 칩을 끄거나 눌린 '전체'를 다시 누르면 조회 없이 비우고, 지도를 움직여도 비어 있다", async () => {
    h.items = [restaurant];
    await renderSettled();
    await waitFor(() => expect(marker()).not.toBeNull());

    expect(await tap(kind('all'))).toEqual([]);
    expect(kind('all')).toHaveAttribute('aria-pressed', 'false');
    expect(marker()).toBeNull();
    const before = h.requests.length;
    act(() => h.onMoveEnd?.({ target: h.map }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(h.requests).toHaveLength(before);

    expect(await tap(group(RESTAURANT))).toEqual([{ categoryGroups: [RESTAURANT] }]);
    await waitFor(() => expect(marker()).not.toBeNull());
    expect(await tap(group(RESTAURANT))).toEqual([]);
    expect(marker()).toBeNull();
    expect(await tap(kind('all'))).toEqual([DEFAULT]);
    await waitFor(() => expect(marker()).not.toBeNull());
  });

  it("'전체'에서 교통 칩을 켜면 교통만 남고, 늦게 온 추천 복원이 덮지 않는다", async () => {
    h.transport = true;
    h.items = [restaurant];
    let restore: (value: unknown) => void = () => {};
    prefs.readRecommendations.mockReturnValueOnce(new Promise((resolve) => (restore = resolve)));
    await renderSettled();
    await waitFor(() => expect(marker()).not.toBeNull());
    expect(await tap(chip('transport-layer-toggle-fuel_station'))).toEqual([]);
    expect(h.toggleTransport).toHaveBeenCalledWith('fuel_station');
    expect(kind('all')).toHaveAttribute('aria-pressed', 'false');
    expect(marker()).toBeNull();

    await act(async () => {
      restore({ selected: ['heritage'], active: true, account_id: 'user-a' });
    });
    expect(h.requests).toHaveLength(1);
    expect(marker()).toBeNull();
  });

  it('적용한 추천을 모두 풀면 비우고, 적용한 적이 없으면 보던 지도를 그대로 둔다', async () => {
    await renderSettled();
    const apply = async (name: string) => {
      await tap(chip('map-recommendations'));
      await tap(screen.getByRole('button', { name: '초기화' }));
      return tap(screen.getByRole('button', { name }));
    };
    expect(await apply('선택 지우기')).toEqual([]);
    expect(kind('all')).toHaveAttribute('aria-pressed', 'true');

    await tap(chip('map-recommendations'));
    await tap(screen.getByRole('checkbox', { name: /숲 여행/ }));
    expect(await tap(screen.getByRole('button', { name: '지도에 적용' }))).toEqual([
      { recommendations: ['forest'] },
    ]);
    expect(await apply('선택 지우기')).toEqual([]);
    expect(kind('all')).toHaveAttribute('aria-pressed', 'false');
    expect(chip('map-recommendations')).toHaveAttribute('aria-pressed', 'false');
  });

  it('숲·산은 편의시설만 빼고 골라져 있고, 적용하면 전체를 풀고 다른 분류와 함께 묻는다', async () => {
    await renderSettled();
    const apply = (name: string) => tap(screen.getByRole('button', { name }));
    await tap(chip('map-forest'));
    expect(screen.getByRole('checkbox', { name: /편의시설/ })).not.toBeChecked();
    const forestGroups = ['trail', 'forest', 'park', 'view'];
    expect(await apply('지도에 적용')).toEqual([{ forestGroups }]);
    expect(kind('all')).toHaveAttribute('aria-pressed', 'false');
    expect(chip('map-forest')).toHaveAttribute('aria-pressed', 'true');
    expect(await tap(group(RESTAURANT))).toEqual([{ categoryGroups: [RESTAURANT], forestGroups }]);

    await tap(chip('map-forest'));
    await tap(screen.getByRole('button', { name: '초기화' }));
    expect(await apply('선택 지우기')).toEqual([{ categoryGroups: [RESTAURANT] }]);
    expect(chip('map-forest')).toHaveAttribute('aria-pressed', 'false');
  });

  it('고른 숲·산 묶음이 이 확대에서 모두 숨으면 묻지 않고 확대하라고 알린다', async () => {
    h.zoom = 9;
    await renderSettled();
    await tap(chip('map-forest'));
    for (const name of [/숲·정원/, /국립공원 ·/, /볼거리/])
      await tap(screen.getByRole('checkbox', { name }));
    expect(await tap(screen.getByRole('button', { name: '지도에 적용' }))).toEqual([]);
    expect(screen.getByTestId('map-chip-status-text')).toHaveTextContent(
      '지도를 확대하면 고른 숲·산 장소가 보입니다',
    );
  });
});

describe('FeatureMapView — 확대에 따른 역·공항과 휴게소 묶음', () => {
  const station = (id: string, name: string, lon: number) => ({
    feature_id: id,
    kind: 'place',
    name,
    coord: { lon, lat: 37.55 },
    category: '06030200',
    category_label: '지하철역',
    marker_color: 'P-10',
    marker_icon: 'rail-metro',
  });

  it("낮은 확대의 '전체'는 역을 빼고 공항과 여객선터미널은 하나씩 받는다", async () => {
    h.zoom = 10;
    await renderSettled();
    expect(h.lastParams).toMatchObject({
      excludeCategoryGroups: ['06030300', '06030200'],
      unclusteredCategoryGroups: ['06050000', '06060000'],
    });
  });

  it('역만 골랐는데 기준보다 낮은 확대이면 조회하지 않고 확대하면 조회한다', async () => {
    h.zoom = 12;
    await renderSettled();
    expect(await tap(group(STATION))).toEqual([]);
    h.zoom = 13;
    act(() => h.onMoveEnd?.({ target: h.map }));
    await waitFor(() =>
      expect(h.requests.at(-1)).toEqual({ categoryGroups: ['06030300', '06030200'] }),
    );
  });

  const hint = () => screen.queryByTestId('map-chip-status-text');

  it('확대 안내는 낮은 확대에서 역·공항 칩을 켤 때만, 누른 칩만 잠깐 알린다', async () => {
    h.zoom = 8;
    await renderSettled();
    // 화면을 처음 열 때는 뜨지 않는다.
    expect(hint()).toBeNull();
    vi.useFakeTimers();
    try {
      await tap(group(STATION));
      expect(hint()).toHaveTextContent('지도를 확대하면 역이 보입니다');
      expect(screen.getByTestId('map-chip-status')).toHaveAttribute('role', 'status');
      // 저절로 사라지고 다시 뜨지 않는다.
      act(() => void vi.advanceTimersByTime(CHIP_HINT_VISIBLE_MS));
      expect(hint()).toBeNull();
      // 역이 켜져 있어도 공항을 누르면 공항만 알린다.
      await tap(group(AIRPORT));
      expect(hint()).toHaveTextContent('지도를 확대하면 공항이 보입니다');
      // 끌 때는 알리지 않고, 다시 켜면 다시 알린다.
      await tap(group(AIRPORT));
      expect(hint()).toBeNull();
      await tap(group(AIRPORT));
      expect(hint()).toHaveTextContent('지도를 확대하면 공항이 보입니다');
      // 숨지 않는 분류는 알리지 않는다.
      await tap(group('06040100'));
      expect(hint()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('낮은 확대에서 주유소 칩을 켤 때도 잠깐만 알리고, 끌 때는 알리지 않는다', async () => {
    h.transport = true;
    h.zoom = 10;
    await renderSettled();
    vi.useFakeTimers();
    try {
      await tap(screen.getByTestId('transport-layer-toggle-fuel_station'));
      expect(h.toggleTransport).toHaveBeenLastCalledWith('fuel_station');
      expect(hint()).toHaveTextContent('지도를 확대하면 주유소가 보입니다');
      act(() => void vi.advanceTimersByTime(CHIP_HINT_VISIBLE_MS));
      expect(hint()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('주유소가 보이는 확대에서는 칩을 켜도 확대 안내가 없다', async () => {
    h.transport = true;
    h.zoom = 11;
    await renderSettled();
    await tap(screen.getByTestId('transport-layer-toggle-fuel_station'));
    expect(h.toggleTransport).toHaveBeenLastCalledWith('fuel_station');
    expect(hint()).toBeNull();
  });

  it('보이던 역이 축소로 숨거나 숨은 채 지도를 움직여도 확대 안내를 띄우지 않는다', async () => {
    h.zoom = 13;
    await renderSettled();
    await tap(group(STATION));
    expect(hint()).toBeNull();
    for (const zoom of [12, 12, 10, 8]) {
      h.zoom = zoom;
      act(() => h.onMoveEnd?.({ target: h.map }));
      await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
      expect(hint()).toBeNull();
    }
  });

  it("장소가 켜져 있으면 역 칩을 눌러도 '장소에 포함' 안내만 뜬다", async () => {
    h.zoom = 8;
    await renderSettled();
    await tap(kind('place'));
    await tap(group(STATION));
    expect(screen.getAllByTestId('map-chip-status-text')).toHaveLength(1);
    expect(hint()).toHaveTextContent('장소에 포함된 분류입니다');
  });

  it('역은 묶음 층 밖에서 하나씩 그리고, 겹치는 이름만 숨긴다', async () => {
    h.items = [
      station('s1', '시청역', 126.977),
      // 줌 14에서 약 12px 옆 — 원이 앞 역의 이름과 겹친다.
      station('s2', '을지로입구역', 126.978),
      station('s3', '서울역', 126.95),
    ];
    await renderSettled();
    const first = await screen.findByRole('button', { name: '마커 시청역' });
    expect(first.closest('[data-testid="cluster-layer"]')).toBeNull();
    expect(first).toHaveAttribute('data-label-hidden', 'true');
    expect(screen.getByRole('button', { name: '마커 서울역' })).toHaveAttribute(
      'data-label-hidden',
      'false',
    );
  });

  it.each([
    [CAFE, 12.5],
    ['06060000', 8],
  ] as const)('%s 칩을 켜면 현재 중심에서 개별 마커 줌으로 바로 조회한다', async (code, zoom) => {
    h.zoom = zoom;
    await renderSettled();
    const map = h.map as ReturnType<typeof fakeMap>;
    await tap(group(code));
    expect(map.easeTo).toHaveBeenCalledExactlyOnceWith({ zoom: 13, duration: 0 });
    expect(h.lastParams).toMatchObject({ zoom: 13, categoryGroups: [code] });
    expect(hint()).toBeNull();

    // 직접 축소해도 다시 확대하지 않는다. 칩을 끌 때도 마찬가지다.
    h.zoom = 9;
    act(() => h.onMoveEnd?.({ target: h.map }));
    await waitFor(() => expect(h.lastParams).toMatchObject({ zoom: 9, categoryGroups: [code] }));
    await tap(group(code));
    expect(map.easeTo).toHaveBeenCalledTimes(1);
  });

  it('화면에 보이는 휴게소로만 확대하고 새 줌으로 한 번 조회한다', async () => {
    h.zoom = 8;
    h.items = [{ ...station('r', '솔빛휴게소', 127.08), category: '06040101' }];
    await renderSettled();
    await screen.findByRole('button', { name: '마커 솔빛휴게소' });
    const map = h.map as ReturnType<typeof fakeMap>;
    await tap(group('06040100'));
    expect(map.easeTo).toHaveBeenCalledExactlyOnceWith({
      center: [127.08, 37.55],
      zoom: 13,
      duration: 0,
    });
    expect(h.lastParams).toMatchObject({ zoom: 13, categoryGroups: ['06040100'] });
    expect(h.requests).toHaveLength(2);
  });

  it('다른 범위의 휴게소와 분류를 모르는 묶음은 확대 근거가 아니다', async () => {
    h.zoom = 8;
    h.items = [{ ...station('r', '먼 휴게소', 128), category: '06040101' }];
    h.clusters = [{ cluster_key: 'a', coord: { lon: 127, lat: 37.5 }, feature_count: 3 }];
    await renderSettled();
    await tap(group('06040100'));
    expect((h.map as ReturnType<typeof fakeMap>).easeTo).not.toHaveBeenCalled();
    expect(h.lastParams).toMatchObject({ zoom: 8, categoryGroups: ['06040100'] });
    await screen.findByRole('button', { name: '휴게소 3곳 — 눌러 확대' });
  });

  it('칩 확대 직후 이동 종료가 같은 분류를 두 번 조회하지 않는다', async () => {
    h.zoom = 8;
    await renderSettled();
    vi.useFakeTimers();
    try {
      await tap(group(CAFE));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(h.requests).toEqual([DEFAULT, { categoryGroups: [CAFE] }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('이미 확대한 시점과 장소에 포함돼 선택이 바뀌지 않는 탭은 그대로 둔다', async () => {
    h.zoom = 15.75;
    await renderSettled();
    await tap(group('06040100'));
    expect(h.zoom).toBe(15.75);
    await tap(kind('place'));
    h.zoom = 8;
    await tap(group(CAFE));
    expect((h.map as ReturnType<typeof fakeMap>).easeTo).not.toHaveBeenCalled();
  });

  it('휴게소만 고른 묶음은 개수 대신 아이콘이고, 다른 분류를 더하면 개수 거품이다', async () => {
    h.zoom = 9;
    await renderSettled();
    h.clusters = [{ cluster_key: '41463', coord: { lon: 127.11, lat: 37.27 }, feature_count: 2 }];
    await tap(group('06040100'));
    const icon = await screen.findByRole('button', { name: '휴게소 2곳 — 눌러 확대' });
    expect(icon).not.toHaveTextContent('2곳');
    expect(screen.getByTestId('rest-area-cluster')).toBeInTheDocument();
    await tap(group(RESTAURANT));
    expect(await screen.findByRole('button', { name: '2곳 묶음 — 눌러 확대' })).toHaveTextContent(
      '2곳',
    );
  });
});

describe('FeatureMapView 분류 칩 — 역·공항(코드 여럿인 칩)', () => {
  it('역은 기차역·지하철역 두 코드를, 공항은 06050000을 칩 순서로 보낸다', async () => {
    await renderSettled();
    expect(await tap(group(STATION))).toEqual([{ categoryGroups: ['06030300', '06030200'] }]);
    expect(group(STATION)).toHaveAttribute('aria-pressed', 'true');
    expect(await tap(group(AIRPORT))).toEqual([
      { categoryGroups: ['06030300', '06030200', '06050000'] },
    ]);
    // 칩 순서 고정 — 앞선 칩(숙박)을 나중에 골라도 쿼리는 칩 순서다.
    expect(await tap(group(LODGING))).toEqual([
      { categoryGroups: [LODGING, '06030300', '06030200', '06050000'] },
    ]);
    expect(await tap(group(STATION))).toEqual([{ categoryGroups: [LODGING, '06050000'] }]);
  });

  it('휴게소는 고속도로 휴게소 06040100 하나를 공항 뒤 칩 순서로 보낸다(2026-12-02)', async () => {
    await renderSettled();
    expect(await tap(group('06040100'))).toEqual([{ categoryGroups: ['06040100'] }]);
    expect(group('06040100')).toHaveAttribute('aria-pressed', 'true');
    expect(await tap(group(AIRPORT))).toEqual([{ categoryGroups: ['06050000', '06040100'] }]);
  });
});

describe('FeatureMapView 분류 칩 — 상태 줄 수명', () => {
  it('칩을 바꾸면 낭독기 전용 장소 토글 알림도 내린다(낡은 "…포함됩니다"가 남지 않는다)', async () => {
    await renderSettled();
    await tap(group(RESTAURANT));
    await tap(kind('place'));
    expect(screen.getByTestId('map-chip-status-text')).toHaveTextContent(
      '음식점도 장소에 포함됩니다',
    );
    await tap(kind('event'));
    expect(screen.queryByTestId('map-chip-status-text')).toBeNull();
  });

  it('보이는 죽은 탭 안내는 몇 초 뒤 스스로 내려가고, 다시 누르면 다시 뜬다', async () => {
    await renderSettled();
    await tap(kind('place'));
    vi.useFakeTimers();
    try {
      await tap(group(RESTAURANT));
      expect(screen.getByTestId('map-chip-status-text')).toBeVisible();
      act(() => {
        vi.advanceTimersByTime(4_000);
      });
      expect(screen.getByTestId('map-chip-status-text')).toBeVisible();
      act(() => {
        vi.advanceTimersByTime(1_000);
      });
      expect(screen.queryByTestId('map-chip-status-text')).toBeNull();
      await tap(group(RESTAURANT));
      expect(screen.getByTestId('map-chip-status-text')).toHaveTextContent(
        '장소에 포함된 분류입니다',
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('FeatureMapView 분류 칩 — popup 출처 규칙(§5.4)', () => {
  const restaurant = {
    feature_id: 'f-restaurant',
    kind: 'place',
    name: '을지로 식당',
    coord: { lon: 126.99, lat: 37.56 },
    category: '02010100',
    category_label: '한식',
    marker_color: 'P-01',
    marker_icon: 'restaurant',
  };

  it('교통 검색이 기존 팝업을 대체하고 닫아도 지도 위치와 선택을 되돌리지 않는다', async () => {
    h.transport = true;
    h.items = [restaurant];
    const { apiClient } = await import('@/lib/api');
    const request = vi.spyOn(apiClient, 'request').mockResolvedValue({
      dataset: 'parking',
      collected_at: '2026-01-01T15:12:00Z',
      items: [],
      has_more: false,
    });
    try {
      await renderSettled();
      await tap(await screen.findByRole('button', { name: '마커 을지로 식당' }));
      expect(screen.getByTestId('mock-popup')).toBeInTheDocument();
      const fly = (h.map as ReturnType<typeof fakeMap>).flyTo;
      fly.mockClear();
      await tap(screen.getByRole('button', { name: '주차·충전·뱃길 검색' }));
      expect(await screen.findByText('검색 결과가 없습니다.')).toBeInTheDocument();
      expect(h.closeTransport).toHaveBeenCalled();
      expect(screen.queryByTestId('mock-popup')).toBeNull();
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      await tap(screen.getByRole('button', { name: '닫기' }));
      expect(screen.queryByTestId('mock-popup')).toBeNull();
      expect(fly).not.toHaveBeenCalled();
    } finally {
      request.mockRestore();
    }
  });

  it('좌표가 같은 곳을 누르면 목록에서 다른 장소도 고를 수 있다', async () => {
    h.items = [restaurant, { ...restaurant, feature_id: 'second', name: '서울 식당' }];
    await renderSettled();
    await tap(await screen.findByRole('button', { name: '마커 을지로 식당' }));
    expect(screen.queryByTestId('mock-popup')).toBeNull();
    await tap(screen.getByRole('button', { name: '서울 식당' }));
    expect(screen.getByTestId('mock-popup')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '서울 식당' })).toBeNull();
  });

  it('지도 마커에서 고른 장소는 새 실효 선택에 맞지 않으면 닫고, 맞으면 남긴다', async () => {
    h.items = [restaurant];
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

  it("'전체'를 누르거나 종류를 모두 켠 채 화장실을 끄면 화장실 popup을 닫는다", async () => {
    h.items = [{ ...restaurant, name: '공중화장실', category: '05060000' }];
    await renderSettled();
    for (const off of ['all', 'chip']) {
      if (off === 'chip') for (const k of ['place', 'event', 'notice'] as const) await tap(kind(k));
      await tap(group('05060000'));
      fireEvent.click(await screen.findByRole('button', { name: '마커 공중화장실' }));
      expect(screen.getByTestId('mock-popup')).toBeInTheDocument();
      await tap(off === 'all' ? kind('all') : group('05060000'));
      expect(screen.queryByTestId('mock-popup')).toBeNull();
    }
  });

  it('검색으로 고른 장소는 칩을 바꿔도 남는다', async () => {
    await renderSettled();
    act(() =>
      h.onSearchSelect?.({
        source: 'feature',
        name: '을지로 식당',
        kind: 'place',
        coord: restaurant.coord,
        feature_id: restaurant.feature_id,
        category: restaurant.category,
        marker_color: 'P-01',
        marker_icon: 'restaurant',
      } as unknown as PlaceSearchResult),
    );
    expect(screen.getByTestId('mock-popup')).toBeInTheDocument();
    await tap(kind('event'));
    expect(screen.getByTestId('mock-popup')).toBeInTheDocument();
  });
});

describe('FeatureMapView 분류 칩 — 빈 결과 문구', () => {
  it('전체와 국가유산 방문자 여권 1·휴게소 조합 모두 빈 지도에 안내를 띄우지 않는다', async () => {
    await renderSettled();
    expect(
      screen.queryByText(/장소가 없습니다|지도를 움직여|0건 표시|일부 장소만 표시/),
    ).toBeNull();
    await tap(chip('map-recommendations'));
    await tap(screen.getByRole('checkbox', { name: /여권 1/ }));
    await tap(screen.getByRole('button', { name: '지도에 적용' }));
    expect(await tap(group('06040100'))).toEqual([
      { recommendations: ['campaign'], categoryGroups: ['06040100'] },
    ]);
    expect(screen.queryByTestId('feature-map-loading')).toBeNull();
    expect(
      screen.queryByText(/장소가 없습니다|지도를 움직여|0건 표시|일부 장소만 표시/),
    ).toBeNull();
    expect(screen.queryByTestId('map-result-summary')).toBeNull();
  });
});

describe('FeatureMapView — 한 출처만 답하지 않은 응답', () => {
  const restaurant = {
    feature_id: 'restaurant',
    name: '서울 식당',
    kind: 'place',
    category: '02010100',
    coord: { lon: 127, lat: 37.5 },
    marker_color: 'P-11',
    marker_icon: 'restaurant',
  };
  const still = () => ({
    getWest: () => 126.9,
    getSouth: () => 37.4,
    getEast: () => 127.1,
    getNorth: () => 37.6,
  });

  it('받은 장소를 보이면서 알리고, 기억하지 않아 다시 시도하면 새로 묻는다', async () => {
    h.map = { ...(h.map as object), getBounds: still };
    h.items = [restaurant];
    h.extra = { degraded_sources: ['features'] };
    await renderSettled();
    expect(await screen.findByTestId('feature-map-error')).toHaveTextContent(
      '일부 장소를 불러오지 못했습니다.',
    );
    expect(screen.getByRole('button', { name: '마커 서울 식당' })).toBeVisible();
    h.extra = {};
    expect(await tap(screen.getByRole('button', { name: '다시 시도' }))).toHaveLength(1);
    await waitFor(() => expect(screen.queryByTestId('feature-map-error')).toBeNull());
    // 다 받은 응답은 기억한다 — 같은 범위를 다시 봐도 묻지 않는다.
    const before = h.requests.length;
    act(() => h.onMoveEnd?.({ target: h.map }));
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(h.requests).toHaveLength(before);
  });

  it('개수만 줄인 응답(truncated)은 알리지 않는다', async () => {
    h.items = [restaurant];
    h.extra = { truncated: true, degraded_sources: [] };
    await renderSettled();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '마커 서울 식당' })).toBeVisible(),
    );
    expect(screen.queryByTestId('feature-map-error')).toBeNull();
  });
});

const prefs = vi.hoisted(() => ({
  readRecommendations: vi
    .fn()
    .mockResolvedValue({ selected: [], active: false, account_id: 'user-a' }),
  saveRecommendations: vi.fn(),
}));
vi.mock('@/lib/mapRecommendations', () => prefs);
it('추천을 분류와 교차하고 계정에서 복원한다. 전체를 눌러도 고른 항목은 남는다', async () => {
  prefs.saveRecommendations.mockClear();
  const first = render(<FeatureMapView apiKey="test" />);
  await waitFor(() => expect(h.requests).toHaveLength(1));
  await tap(chip('map-recommendations'));
  await tap(screen.getByRole('checkbox', { name: /여권 2/ }));
  await tap(screen.getByRole('checkbox', { name: /Concierge/ }));
  expect(prefs.saveRecommendations).not.toHaveBeenCalled();
  const recommendations = ['concierge', 'passport2'];
  expect(await tap(screen.getByRole('button', { name: '지도에 적용' }))).toEqual([
    { recommendations },
  ]);
  expect(prefs.saveRecommendations).toHaveBeenCalledWith(recommendations, true, 'user-a');
  expect(chip('map-recommendations')).toHaveAccessibleName('추천여행지');
  expect(screen.queryByTestId('map-result-summary')).toBeNull();
  expect(await tap(group(RESTAURANT))).toEqual([{ recommendations, categoryGroups: [RESTAURANT] }]);
  first.unmount();
  h.requests = [];
  prefs.readRecommendations.mockResolvedValue({
    selected: recommendations,
    active: true,
    account_id: 'user-a',
  });
  render(<FeatureMapView apiKey="test" />);
  await waitFor(() => expect(h.requests.at(-1)).toEqual({ recommendations }));
  await tap(kind('all'));
  expect(prefs.saveRecommendations).toHaveBeenLastCalledWith(recommendations, false, 'user-a');
  await tap(chip('map-recommendations'));
  expect(screen.getByRole('checkbox', { name: /여권 2/ })).toBeChecked();
  await tap(screen.getByRole('button', { name: '초기화' }));
  await tap(screen.getByRole('button', { name: '선택 지우기' }));
  expect(prefs.saveRecommendations).toHaveBeenLastCalledWith([], false, 'user-a');
});
