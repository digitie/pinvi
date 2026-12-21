import { Fragment, useEffect, type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaceSearchResult } from '@pinvi/schemas';

// 탐색 지도 분류 칩(2차, OR) — `docs/architecture/explore-map-category-chips.md` §2.2 시퀀스 ①~⑤와 popup 출처
// 규칙을 실제 FeatureMapView 배선으로 고정한다. 변화 감지는 상태로, 요청은 쿼리로 한다 — 같은 쿼리면 0건이다.
// 지도는 대역이고, 화면 범위를 조회마다 조금씩 옮겨 viewport 캐시가 요청을 가리지 않게 한다.

type InBoundsParams = {
  recommendations?: readonly string[];
  kinds?: string[];
  categoryGroups?: readonly string[];
};

const h = vi.hoisted(() => ({
  map: null as unknown,
  transport: false,
  closeTransport: vi.fn(),
  onSearchSelect: null as ((result: unknown) => void) | null,
  requests: [] as InBoundsParams[],
  items: [] as unknown[],
}));

vi.mock('@/components/map/vworldPrimitives', () => ({
  VWorldMap: ({ onLoad, children }: { onLoad?: (map: unknown) => void; children?: ReactNode }) => {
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
    <>
      {points.map((point) => (
        <Fragment key={point.id}>{renderMarker(point)}</Fragment>
      ))}
    </>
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
  useMyLocationControl: () => ({ mode: 'idle', position: null, notifyUserMove: () => {} }),
  MyLocationControl: () => null,
}));
vi.mock('@/components/map/ExploreFeatureMarker', () => ({
  ExploreFeatureMarker: ({
    point,
    onSelect,
  }: {
    point: { title: string };
    onSelect: (point: unknown) => void;
  }) => <button type="button" aria-label={`마커 ${point.title}`} onClick={() => onSelect(point)} />,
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
    visible: h.transport,
    enabled: new Set(),
    onViewportChange: () => {},
    openDetail: () => {},
    closeDetail: h.closeTransport,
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
        h.requests.push({
          ...(params.recommendations ? { recommendations: params.recommendations } : {}),
          ...(params.kinds ? { kinds: [...params.kinds] } : {}),
          ...(params.categoryGroups ? { categoryGroups: [...params.categoryGroups] } : {}),
        });
        return {
          items: h.items,
          clusters: [],
          cluster_unit: 'individual',
          zoom: 14,
          bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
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

import { FeatureMapView } from '@/components/map/FeatureMapView';

function fakeMap() {
  let shift = 0;
  return {
    getZoom: () => 14,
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
  h.map = fakeMap();
  h.transport = false;
  h.closeTransport.mockClear();
  h.requests = [];
  h.items = [];
});

afterEach(() => {
  h.onSearchSelect = null;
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
    expect(group(SIGHTS)).toHaveClass('bg-surface-strong');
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

  it("④ 장소 + 음식점에서 전체 → 장소 → 장소: 마지막에 '전체'가 눌리고 음식점은 돌아오지 않는다", async () => {
    await renderSettled();
    await tap(group(RESTAURANT));
    await tap(kind('place'));

    expect(await tap(kind('all'))).toEqual([DEFAULT]);
    expect(group(RESTAURANT)).toHaveAttribute('aria-pressed', 'false');
    expect(await tap(kind('place'))).toEqual([{ kinds: ['place'] }]);
    expect(await tap(kind('place'))).toEqual([DEFAULT]);
    expect(kind('all')).toHaveAttribute('aria-pressed', 'true');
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
      await tap(screen.getByRole('button', { name: '주차·충전 검색' }));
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
