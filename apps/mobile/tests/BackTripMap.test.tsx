import { useState } from 'react';
import { screen, waitFor } from '@testing-library/react';
import { transportMarkerId } from '@pinvi/domain';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TripMapPanel, type TripSearch } from '../components/TripMap';
import type { ExploreState } from '../components/ExplorePlaces';
import type { TripTransportState } from '../lib/useTripTransport';
import type { VWorldTokenQuery } from '../lib/vworldToken';
import { closeApp, history, openApp, pressBack, shown, tap, type } from './backHarness';
import {
  dragMap,
  leaveAndReturn,
  mapView,
  pendingLocation,
  pressMarker,
  settleMap,
} from './fakeMap';

const server = vi.hoisted(() => ({ location: vi.fn() }));
vi.mock('expo-router', async () => (await import('./backHarness')).expoRouter);
vi.mock('../components/VWorldMap', async () => import('./fakeMap'));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => true }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: localStorage }));
vi.mock('../components/AddMapPlace', () => ({ default: () => null }));
vi.mock('../components/TransportInsights', () => ({ PlaceTransport: () => null }));
vi.mock('../components/TransportLayers', async () => {
  const { MapDetailSheet } = await import('../components/MapDetailSheet');
  return {
    TransportChips: ({ places }: { places: ExploreState }) => (
      <button onClick={places.selectAll}>주변 장소</button>
    ),
    TransportItemCard: ({ onClose }: { onClose: () => void }) => (
      <MapDetailSheet title="주유소 카드" onClose={onClose}>
        <p>휘발유</p>
      </MapDetailSheet>
    ),
  };
});
vi.mock('../lib/poiWeather', () => ({ usePoiWeatherPeekAll: () => () => null }));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ status: 'authenticated', user: { user_id: 'me' } }),
}));
vi.mock('../lib/location', () => ({
  expoLocationAdapter: { getCurrentPosition: server.location },
}));
const park = {
  feature_id: 'park',
  name: '공원',
  kind: 'place',
  marker_color: 'P-01',
  marker_icon: 'park',
  coord: { lon: 127.2, lat: 37.2 },
};
vi.mock('../lib/api', () => ({
  api: {
    user: {
      getConsents: async () =>
        ['lbs_tos', 'location_collection'].map((consent_type) => ({
          consent_type,
          withdrawn_at: null,
        })),
    },
  },
  apiClient: {
    request: async (path: string) => {
      if (path.startsWith('/features/in-bounds')) return { items: [park], clusters: [] };
      if (path.startsWith('/search?'))
        return {
          results: [{ ...park, feature_id: 'x', name: '서울숲', source: 'feature' }],
          degraded_sources: [],
        };
      return null;
    },
  },
}));

const fuelId = transportMarkerId('fuel_station', 'f');
const transport = {
  visible: false,
  enabled: new Set(),
  results: [],
  markers: [{ id: fuelId, coordinate: [127.4, 37.4], color: '#000000', ariaLabel: '주유소' }],
  itemForMarker: (id: string) =>
    id === fuelId ? { layer: 'fuel_station', feature_id: 'f' } : null,
} as unknown as TripTransportState;
const point = {
  poiId: 'p',
  featureId: null,
  dayIndex: 1,
  title: '경포대',
  lon: 127.6,
  lat: 37.6,
  color: '#000000',
  markerColor: 'P-02',
  labelColor: '#ffffff',
  markerSource: 'fallback',
  icon: 'cafe',
  category: null,
  kind: null,
  featureResolutionState: 'not_linked',
} as const;

function TripMapPage() {
  const [search, setSearch] = useState<TripSearch | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  return (
    <>
      <TripMapPanel
        tripId="t"
        fullscreen
        search={search}
        onSearch={setSearch}
        points={[point]}
        selectedPoiId={sheet}
        focus={null}
        onSelectPoi={setSheet}
        detailOpen={!!sheet}
        transport={transport}
        vworldToken={
          {
            isSuccess: true,
            data: { api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 },
          } as VWorldTokenQuery
        }
        collapsed={false}
        onToggleCollapsed={() => undefined}
        width={390}
        height={800}
      />
      {sheet && <button onClick={() => setSheet(null)}>장소 시트 닫기</button>}
    </>
  );
}
const start = { center: [127.3, 37.3] as [number, number], zoom: 16 };
beforeEach(async () => {
  vi.clearAllMocks();
  openApp({ index: () => <p>여행</p>, map: TripMapPage }, ['/', '/map']);
  await screen.findByTestId('map');
  await dragMap(start.center, start.zoom);
  await settleMap();
});
afterEach(closeApp);

it('주변 장소, 교통, 일정 장소를 닫으면 그 사이 옮긴 지도도 누르기 전으로 돌아간다', async () => {
  await tap('주변 장소');
  for (const [marker, close] of [
    ['공원', '닫기'],
    ['주유소', '닫기'],
    [/^표시 경포대/, '장소 시트 닫기'],
  ] as const) {
    await pressMarker(marker);
    await waitFor(() => expect(shown(close)).toBe(true));
    await dragMap([127.1, 37.1], 15);
    await settleMap();
    await tap(close);
    expect(shown(close), close).toBe(false);
    expect(mapView(), close).toEqual(start);
    expect(shown('이전 위치로'), close).toBe(false);
    await settleMap();
  }
  await pressBack();
  expect(history()).toEqual(['/']);
});

it('위치를 기다리는 동안 상세를 열면 늦게 온 위치는 지도를 옮기지 않는다', async () => {
  const arrive = pendingLocation(server.location);
  await tap('현재 위치로');
  await waitFor(() => expect(server.location).toHaveBeenCalled());
  await tap('장소·주소 검색');
  await type('장소·주소 검색', '서울');
  await tap('서울숲');
  await settleMap();
  const found = mapView();
  expect(found.zoom).toBe(15);
  await arrive(127.9, 37.9);
  expect(mapView()).toEqual(found);
  await tap('닫기');
  // 한 번에 상세가 닫히고 검색 결과와 누르기 전 지도가 돌아온다.
  expect(mapView()).toEqual(start);
  await waitFor(() => expect(shown('서울숲')).toBe(true));
  expect(screen.queryByLabelText('표시 서울숲')).toBeNull();
  await pressBack();
  expect(shown('이전 위치로')).toBe(false);

  const late = pendingLocation(server.location);
  await tap('현재 위치로');
  await waitFor(() => expect(server.location).toHaveBeenCalledTimes(2));
  await pressMarker('주유소');
  await late(127.9, 37.9);
  expect(mapView()).toEqual(start);
  await tap('닫기');
  expect(shown('이전 위치로')).toBe(false);
});

it('검색 결과의 상세를 연 채 묶음을 확대해도 한 번에 닫힌다', async () => {
  await tap('장소·주소 검색');
  await type('장소·주소 검색', '서울');
  await tap('서울숲');
  await dragMap([127.3, 37.3], 6);
  await settleMap();
  await pressMarker(/^표시 .*곳/);
  expect(mapView().zoom).toBeGreaterThan(6);
  await tap('닫기');
  expect(screen.queryByLabelText('표시 서울숲')).toBeNull();
  expect(mapView()).toEqual(start);
});

it('내 위치는 권한 창을 다녀와도 옮기고, 뒤로 가면 누르기 전으로 돌아간다', async () => {
  const arrive = pendingLocation(server.location);
  await tap('현재 위치로');
  await waitFor(() => expect(server.location).toHaveBeenCalled());
  await leaveAndReturn();
  await arrive(127.9, 37.9);
  expect(mapView()).toEqual({ center: [127.9, 37.9], zoom: 15 });
  await pressBack();
  expect(mapView()).toEqual(start);
  expect(history()).toEqual(['/', '/map']);
});
