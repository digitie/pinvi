import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { Keyboard } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import MapScreen from '../app/(app)/map';
import SkyPage from '../app/(app)/sky';
import { setHeadingOn, useHeading } from '../lib/heading';
import {
  closeApp,
  DISCARD,
  expectAsks,
  go,
  history,
  openApp,
  pressBack,
  shown,
  tap,
  type,
} from './backHarness';
import {
  dragMap,
  leaveAndReturn,
  mapView,
  pendingLocation,
  pressMarker,
  settleMap,
} from './fakeMap';

const server = vi.hoisted(() => ({
  suggest: vi.fn(),
  location: vi.fn(),
  zoomed: false,
  weather: false,
}));
vi.mock('expo-router', async () => (await import('./backHarness')).expoRouter);
vi.mock('../components/VWorldMap', async () => import('./fakeMap'));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => true }));
vi.mock('../components/ProfileMenu', () => ({ ProfileMenu: () => null }));
vi.mock('../components/TransportInsights', () => ({ PlaceTransport: () => null }));
const compass = vi.hoisted(() => ({ watch: vi.fn(), remove: vi.fn() }));
vi.mock('expo-location', () => ({ watchHeadingAsync: compass.watch }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: localStorage }));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ status: 'authenticated', user: { user_id: 'me' } }),
}));
const consent = vi.hoisted(() => ({ status: 'granted', grant: vi.fn(async () => undefined) }));
vi.mock('../lib/consents', () => ({ useLocationConsent: () => consent }));
vi.mock('../lib/location', () => ({
  expoLocationAdapter: {
    getPermissionState: async () => 'denied',
    getCurrentPosition: server.location,
  },
}));
vi.mock('react-native', async (original) => {
  const rn = await original<typeof import('react-native')>();
  return {
    ...rn,
    AccessibilityInfo: { ...rn.AccessibilityInfo, sendAccessibilityEvent: vi.fn() },
    // 지도 라이브러리가 길게 누르기를 올려 보내는 것을 단추로 대신한다.
    View: ({
      onLongPress,
      ...props
    }: React.ComponentProps<typeof rn.View> & { onLongPress?: (event: object) => void }) => (
      <>
        {onLongPress && (
          <button onClick={() => onLongPress({ nativeEvent: { lngLat: [127.2, 37.2] } })}>
            지도 길게 누르기
          </button>
        )}
        <rn.View {...props} />
      </>
    ),
  };
});
const places = ['솔숲', '호수', '공원'].map((name, index) => ({
  feature_id: String(index),
  name,
  kind: 'place',
  marker_color: 'P-01',
  marker_icon: 'park',
  coord: { lon: 127, lat: index === 2 ? 37.1 : 37 },
}));
const lot = {
  provider_id: '1',
  name: '공영 주차장',
  address: '서울',
  longitude: 127,
  latitude: 37,
  capacity: 10,
};
const day = (index: number) => ({ day_index: index, pois: [] });
vi.mock('../lib/api', () => ({
  api: {
    trips: {
      get: async (id: string) => ({
        trip: { trip_id: id, owner_user_id: 'me', title: '가을 여행' },
        companions: [],
        days: [day(1)],
      }),
      listPage: async () => ({
        items: [
          { trip_id: 't', title: '가을 여행', owner_user_id: 'me' },
          { trip_id: 's', title: '봄 여행', owner_user_id: 'me' },
        ],
        has_more: false,
      }),
    },
    pois: { create: vi.fn() },
  },
  apiClient: {
    request: async (path: string) => {
      if (path === '/mobile/vworld/token')
        return { api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 };
      if (path === '/transport/status') return { enabled: true, layers: [] };
      if (path === '/features/requests') return server.suggest();
      if (path.startsWith('/weather/'))
        return {
          items: server.weather
            ? [
                {
                  location_id: 'w',
                  name: '서울 날씨',
                  coord: { lon: 127, lat: 37.2 },
                  temperature_c: 3,
                  condition: 'sunny',
                },
              ]
            : [],
        };
      if (path.startsWith('/features/in-bounds'))
        return server.zoomed
          ? { items: places, clusters: [] }
          : {
              items: [],
              clusters: [{ cluster_key: 'c', feature_count: 5, coord: { lon: 127.3, lat: 37.3 } }],
            };
      if (path.startsWith('/search?'))
        return {
          results: [
            { ...places[0], feature_id: 'x', name: '서울숲', source: 'feature' },
            { name: '도로명 주소', source: 'address', coord: { lon: 128, lat: 38 } },
          ],
          degraded_sources: [],
        };
      if (path.startsWith('/transport/mobility') || path.includes('parking'))
        return { dataset: 'parking', items: [lot], collected_at: '2026-01-02T01:00:00Z' };
      if (path.startsWith('/geo')) return { candidates: [] };
      return null;
    },
  },
}));

const start = { center: [126.7, 37.4] as [number, number], zoom: 11 };
const pages = {
  index: () => <p>홈</p>,
  map: MapScreen,
  sky: SkyPage,
  settings: () => <p>설정</p>,
};
async function open(path = '/map') {
  openApp(pages, ['/', path]);
  await screen.findByTestId('map');
  await dragMap(start.center, start.zoom);
}
beforeEach(() => {
  vi.clearAllMocks();
  server.zoomed = true;
  server.weather = false;
  vi.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
});
afterEach(closeApp);

it('다른 화면에 다녀와도 보던 자리와 고른 장소가 그대로 보인다', async () => {
  await open();
  await settleMap();
  await pressMarker('공원');
  await waitFor(() => expect(shown('일정에 추가')).toBe(true));
  await go((router) => router.push('/settings'));
  expect(screen.queryByTestId('map')).toBeNull();
  await pressBack();
  expect(mapView()).toEqual(start);
  await waitFor(() => expect(shown('일정에 추가')).toBe(true));
  await pressBack();
  expect(shown('일정에 추가')).toBe(false);
  expect(history()).toEqual(['/', '/map']);
});

it('현재 위치와 묶음 확대를 한 단계씩 되돌리고, 손으로 옮긴 것은 남기지 않는다', async () => {
  server.zoomed = false;
  server.location.mockResolvedValue({
    coord: { lon: 127.5, lat: 37.5 },
    accuracy_m: 5,
    acquired_at: Date.now(),
  });
  await open();
  await settleMap();
  expect(shown('이전 위치로')).toBe(false);
  await tap('현재 위치로');
  await waitFor(() => expect(mapView().center).toEqual([127.5, 37.5]));
  await settleMap();
  const located = mapView();
  await pressMarker(/^표시 .*5/);
  expect(mapView().center).toEqual([127.3, 37.3]);
  await pressBack();
  expect(mapView()).toEqual(located);
  await tap('이전 위치로');
  expect(mapView()).toEqual(start);
  expect(shown('이전 위치로')).toBe(false);
  await pressBack();
  expect(history()).toEqual(['/']);
});

it('위치를 기다리는 동안 무엇이든 열면 늦게 온 위치는 점만 찍는다', async () => {
  server.weather = true;
  const opens: [string, () => Promise<void>, string | RegExp][] = [
    ['장소 상세', () => pressMarker('공원'), '일정에 추가'],
    ['날씨', () => pressMarker(/서울 날씨/), '서울 날씨'],
    ['지도 정보', () => tap('지도 정보'), '장소 제안'],
    [
      '위치 고르기',
      async () => {
        await tap('지도 정보');
        await tap('장소 제안');
      },
      '이 위치 장소 제안',
    ],
    ['주차·충전·뱃길 검색', () => tap('주차·충전·뱃길 검색'), '전국 주차·충전·뱃길 검색'],
    ['장소 검색', () => tap('장소·주소 검색'), '닫기'],
  ];
  await open();
  await settleMap();
  for (const [name, openIt, label] of opens) {
    const arrive = pendingLocation(server.location);
    await tap('현재 위치로');
    await openIt();
    await arrive(127.5, 37.5);
    expect(mapView(), name).toEqual(start);
    expect(screen.getByLabelText('표시 내 위치'), name).toBeTruthy();
    expect(shown(label), name).toBe(true);
    await pressBack();
    expect(shown(label), name).toBe(false);
    expect(mapView(), name).toEqual(start);
    expect(shown('이전 위치로'), name).toBe(false);
  }
  expect(history()).toEqual(['/', '/map']);
});

it('위치를 기다리는 동안 겹친 장소 목록을 열어도 목록만 닫힌다', async () => {
  await open();
  await dragMap([127, 37], 18);
  await settleMap();
  const arrive = pendingLocation(server.location);
  await tap('현재 위치로');
  await pressMarker('솔숲');
  await arrive(127.5, 37.5);
  expect(mapView()).toEqual({ center: [127, 37], zoom: 18 });
  await pressBack();
  expect(shown('같은 위치의 장소 2곳')).toBe(false);
  expect(shown('이전 위치로')).toBe(false);
});

it('검색 결과의 상세는 늦은 위치나 묶음 확대가 있어도 한 번에 닫힌다', async () => {
  for (const close of [pressBack, () => tap('닫기')]) {
    await open();
    await settleMap();
    const arrive = pendingLocation(server.location);
    await tap('현재 위치로');
    await tap('장소·주소 검색');
    await type('장소·주소 검색', '서울');
    await tap('서울숲');
    await waitFor(() => expect(shown('일정에 추가')).toBe(true));
    await settleMap();
    const found = mapView();
    await arrive(127.5, 37.5);
    expect(mapView()).toEqual(found);
    await close();
    expect(shown('일정에 추가')).toBe(false);
    expect(mapView()).toEqual(start);
    await waitFor(() => expect(shown('도로명 주소')).toBe(true));
    closeApp();
  }
});

it('검색 결과의 상세를 연 채 묶음을 확대해도 한 번에 검색 결과로 돌아간다', async () => {
  await open();
  await settleMap();
  await tap('장소·주소 검색');
  await type('장소·주소 검색', '서울');
  await tap('서울숲');
  await waitFor(() => expect(shown('일정에 추가')).toBe(true));
  await dragMap([127, 37], 9);
  await settleMap();
  await pressMarker(/^표시 .*(곳|개)/);
  expect(mapView().zoom).toBeGreaterThan(9);
  await tap('닫기');
  expect(shown('일정에 추가')).toBe(false);
  expect(mapView()).toEqual(start);
  await waitFor(() => expect(shown('도로명 주소')).toBe(true));
  await pressBack();
  expect(shown('이전 위치로')).toBe(false);
  expect(history()).toEqual(['/', '/map']);
});

it('지도 정보를 펼친 채 내 위치로 옮겨도 뒤로 가기는 지도 정보부터 닫는다', async () => {
  await open();
  await settleMap();
  await tap('지도 정보');
  const arrive = pendingLocation(server.location);
  await tap('현재 위치로');
  await arrive(127.5, 37.5);
  expect(mapView().center).toEqual([127.5, 37.5]);
  await pressBack();
  expect(shown('장소 제안')).toBe(false);
  expect(mapView().center).toEqual([127.5, 37.5]);
  await pressBack();
  expect(mapView()).toEqual(start);
});

it('내 위치를 다시 눌러 몇 걸음만 움직이면 단계를 남기지 않는다', async () => {
  await open();
  await settleMap();
  for (const lat of [37.5, 37.50004]) {
    const arrive = pendingLocation(server.location);
    await tap('현재 위치로');
    await arrive(127.5, lat);
    await settleMap();
    expect(mapView().center).toEqual([127.5, lat]);
  }
  await pressBack();
  expect(mapView()).toEqual(start);
  expect(shown('이전 위치로')).toBe(false);
});

it('권한 창을 다녀온 뒤에도 내 위치로 옮긴다', async () => {
  await open();
  await settleMap();
  const arrive = pendingLocation(server.location);
  await tap('현재 위치로');
  await leaveAndReturn();
  await arrive(127.5, 37.5);
  expect(mapView().center).toEqual([127.5, 37.5]);
  await pressBack();
  expect(mapView()).toEqual(start);
});

it('검색 결과의 장소와 주소에서 뒤로 가면 검색 결과와 전 위치로 돌아간다', async () => {
  await open();
  await settleMap();
  for (const name of ['서울숲', '도로명 주소']) {
    await tap('장소·주소 검색');
    await type('장소·주소 검색', '서울');
    await tap(name);
    expect(mapView().zoom).toBe(15);
    await pressBack();
    expect(mapView()).toEqual(start);
    await waitFor(() => expect(shown('도로명 주소')).toBe(true));
    await pressBack();
    expect(shown('도로명 주소')).toBe(false);
    expect(history()).toEqual(['/', '/map']);
    await settleMap();
  }
});

it('같은 자리의 장소를 고른 뒤 뒤로 가면 목록으로 돌아간다', async () => {
  await open();
  // 가까이 보면 묶지 않고 자리가 같은 표시를 따로 그린다.
  await dragMap([127, 37], 18);
  await settleMap();
  await pressMarker('솔숲');
  expect(shown('같은 위치의 장소 2곳')).toBe(true);
  await tap('호수');
  await waitFor(() => expect(shown('일정에 추가')).toBe(true));
  await pressBack();
  expect(shown('같은 위치의 장소 2곳')).toBe(true);
  await pressBack();
  expect(shown('같은 위치의 장소 2곳')).toBe(false);
  expect(history()).toEqual(['/', '/map']);
});

it('지도 정보와 장소 제안을 한 단계씩 닫고, 적은 것은 묻고, 보내는 중에는 닫지 않는다', async () => {
  let finish!: (value: unknown) => void;
  server.suggest.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await open();
  await tap('지도 정보');
  expect(shown('장소 제안')).toBe(true);
  await pressBack();
  expect(shown('장소 제안')).toBe(false);
  await tap('지도 정보');
  await tap('장소 제안');
  await dragMap([127, 37], 12);
  await tap('이 위치 장소 제안');
  await type('이름', '전망대');
  await pressBack();
  await expectAsks('이름', '전망대');
  expect(shown('이 위치 장소 제안')).toBe(true);
  await tap('이 위치 장소 제안');
  await type('이름', '전망대');
  await tap('제안 등록');
  await pressBack();
  expect(shown(DISCARD)).toBe(false);
  expect(shown('이름')).toBe(true);
  await act(async () => finish(null));
  await waitFor(() => expect(shown('장소 제안이 접수됐습니다.')).toBe(true));
});

it('크게 펼친 장소 상세는 뒤로 가기로 먼저 줄이고, X는 바로 닫는다', async () => {
  await open();
  await settleMap();
  await pressMarker('공원');
  await tap('장소 정보 펼치기');
  await pressBack();
  expect(shown('장소 정보 펼치기')).toBe(true);
  await tap('장소 정보 펼치기');
  await tap('닫기');
  expect(shown('일정에 추가')).toBe(false);
  expect(history()).toEqual(['/', '/map']);
});

it('상세를 닫으면 손으로 옮긴 지도도 처음 누르기 전으로 돌아간다', async () => {
  server.weather = true;
  await open();
  await settleMap();
  await pressMarker(/서울 날씨/);
  await dragMap([126.9, 37.3], 12);
  await settleMap();
  expect(shown('서울 날씨')).toBe(true);
  await pressBack();
  expect(shown('서울 날씨')).toBe(false);
  expect(mapView()).toEqual(start);
  // 연 채로 다른 장소로 바꿔도 상세는 하나로 본다.
  await settleMap();
  await pressMarker(/서울 날씨/);
  await dragMap([126.9, 37.3], 12);
  await settleMap();
  await pressMarker('공원');
  await waitFor(() => expect(shown('일정에 추가')).toBe(true));
  await tap('닫기');
  expect(shown('일정에 추가')).toBe(false);
  expect(shown('서울 날씨')).toBe(false);
  expect(mapView()).toEqual(start);
  expect(shown('이전 위치로')).toBe(false);
  await pressBack();
  expect(history()).toEqual(['/']);
});

it('제안 링크로 연 창은 닫은 뒤 화면에 다시 와도 열리지 않는다', async () => {
  openApp(pages, ['/', '/map?suggest=127,37']);
  await waitFor(() => expect(shown('이름')).toBe(true));
  await pressBack();
  expect(shown('이름')).toBe(false);
  await go((router) => router.push('/settings'));
  await pressBack();
  await screen.findByTestId('map');
  expect(shown('이름')).toBe(false);
});

it('주차 상세는 뒤로와 X 모두 검색 목록으로 돌아간다', async () => {
  await open();
  for (const back of [pressBack, () => tap('닫기')]) {
    await tap('주차·충전·뱃길 검색');
    await tap('공영 주차장');
    expect(shown('목록으로')).toBe(true);
    await back();
    expect(shown('목록으로')).toBe(false);
    expect(shown('전국 주차·충전·뱃길 검색')).toBe(true);
    await pressBack();
    expect(shown('전국 주차·충전·뱃길 검색')).toBe(false);
  }
});

it('일정에 추가에서 날짜 다음 뒤로는 여행 고르기로 돌아간다', async () => {
  await open();
  await settleMap();
  await pressMarker('공원');
  await tap('일정에 추가');
  await tap('가을 여행');
  await waitFor(() => expect(shown('선택한 일차에 추가')).toBe(true));
  await pressBack();
  expect(shown('선택한 일차에 추가')).toBe(false);
  expect(shown('봄 여행')).toBe(true);
  await pressBack();
  expect(shown('봄 여행')).toBe(false);
  expect(shown('일정에 추가')).toBe(true);
});

it('지도에서 직접 추가할 때 여행 고르기로 돌아가도 입력을 지키고, 버리기 전에 묻는다', async () => {
  await open();
  await act(async () => {
    fireEvent.click(screen.getByText('지도 길게 누르기'));
  });
  await tap('가을 여행');
  await type('장소 이름', '전망대');
  await pressBack();
  expect(shown('장소 이름')).toBe(false);
  await tap('봄 여행');
  await waitFor(() => expect(shown('장소 이름')).toBe(true));
  expect((screen.getByLabelText('장소 이름') as HTMLInputElement).value).toBe('전망대');
  await tap('취소');
  await expectAsksOnce();
  expect(shown('장소 이름')).toBe(false);
  expect(screen.getByTestId('map')).toBeTruthy();
});
async function expectAsksOnce() {
  expect(shown(DISCARD)).toBe(true);
  await tap('버리기');
}

it('탐색 상세에서 연 해·달 화면은 뒤로 가기 한 번에 보던 상세와 지도로 돌아간다', async () => {
  await open();
  await dragMap([127.1, 37.2], 15);
  await pressMarker(/공원/);
  // 빠르게 두 번 눌러도 한 겹만 쌓인다.
  const link = screen.getByRole('button', { name: /해와 달 방향 보기/ });
  await act(async () => {
    fireEvent.click(link);
    fireEvent.click(link);
  });
  expect(history()).toHaveLength(3);
  expect(shown('해 방향')).toBe(true);
  await pressBack();
  expect(history()).toEqual(['/', '/map']);
  await waitFor(() => expect(shown(/해와 달 방향 보기/)).toBe(true));
  expect(mapView()).toMatchObject({ center: [127.1, 37.2], zoom: 15 });
  // 돌아온 뒤에는 다시 열 수 있다.
  await tap(/해와 달 방향 보기/);
  await tap('해·달 방향 닫기');
  expect(history()).toEqual(['/', '/map']);
  await pressBack();
  expect(shown(/해와 달 방향 보기/)).toBe(false);
  expect(screen.getByTestId('map')).toBeTruthy();
});

it('넓은 구역 때문에 지도가 넓어진 상세도 해·달 화면에 다녀오면 그대로 열려 있다', async () => {
  await open();
  await pressMarker(/공원/);
  // 국가유산 구역이 모두 들어오게 넓어져 연 장소가 묶음에 들어갔다.
  server.zoomed = false;
  await dragMap([127, 37.2], 11);
  await waitFor(() => expect(shown(/해와 달 방향 보기/)).toBe(true));
  await tap(/해와 달 방향 보기/);
  expect(shown('해 방향')).toBe(true);
  await pressBack();
  await waitFor(() => expect(shown(/해와 달 방향 보기/)).toBe(true));
  expect(mapView()).toMatchObject({ zoom: 11 });
});

it('보는 방향은 내 위치를 찾아 켜고, 끄거나 화면을 떠나면 센서를 끈다', async () => {
  let send: (value: object) => void = () => undefined;
  compass.watch.mockImplementation(async (callback: typeof send) => {
    send = callback;
    return { remove: compass.remove };
  });
  server.location.mockResolvedValue({
    coord: { lon: 127.3, lat: 37.3 },
    accuracy_m: 5,
    timestamp: 0,
    source: 'gps',
  });
  await open();
  const button = () => screen.getByRole('switch', { name: '보는 방향' });
  expect(button().getAttribute('aria-checked')).toBe('false');
  expect(compass.watch).not.toHaveBeenCalled();
  await tap('보는 방향');
  await waitFor(() => expect(compass.watch).toHaveBeenCalledTimes(1));
  expect(button().getAttribute('aria-checked')).toBe('true');
  expect(screen.getByTestId('map').dataset.heading).toBe('127.3,37.3');
  await waitFor(() => expect(localStorage.getItem('pinvi.map.heading.v1')).toBe('on'));
  await act(async () => send({ trueHeading: 91.4, magHeading: 100, accuracy: 3 }));
  expect(useHeading.getState().angle).toBe(91);
  await go((router) => router.push('/settings'));
  expect(compass.remove).toHaveBeenCalledTimes(1);
  expect(useHeading.getState().angle).toBeNull();
  await pressBack();
  await waitFor(() => expect(compass.watch).toHaveBeenCalledTimes(2));
  await tap('보는 방향');
  await waitFor(() => expect(compass.remove).toHaveBeenCalledTimes(2));
  expect(screen.getByTestId('map').dataset.heading).toBeUndefined();
  await waitFor(() => expect(localStorage.getItem('pinvi.map.heading.v1')).toBe('off'));
  act(() => setHeadingOn(false));
});

it('위치 동의를 취소하거나 위치를 못 찾으면 보는 방향을 켠 것으로 남기지 않는다', async () => {
  const button = () => screen.getByRole('switch', { name: '보는 방향' });
  const kept = () => localStorage.getItem('pinvi.map.heading.v1');
  localStorage.clear();
  consent.status = 'missing';
  await open();
  await tap('보는 방향');
  expect(shown(/^보는 방향을 내 위치에 그리려면/)).toBe(true);
  await tap('취소');
  expect(kept()).toBeNull();
  await tap('보는 방향');
  await pressBack();
  expect(shown('동의하고 사용')).toBe(false);
  expect(kept()).toBeNull();
  consent.status = 'granted';
  closeApp();
  await open();
  server.location.mockClear();
  server.location.mockRejectedValueOnce(new Error('권한 없음'));
  await tap('보는 방향');
  await waitFor(() => expect(server.location).toHaveBeenCalledTimes(1));
  // 찾지 못한 것이 화면에 알려진 뒤에 본다.
  await waitFor(() => expect(button().getAttribute('aria-disabled')).not.toBe('true'));
  expect(kept()).toBeNull();
  expect(button().getAttribute('aria-checked')).toBe('false');
  server.location.mockResolvedValue({
    coord: { lon: 127.3, lat: 37.3 },
    accuracy_m: 5,
    timestamp: 0,
  });
  await tap('보는 방향');
  await waitFor(() => expect(kept()).toBe('on'));
  act(() => setHeadingOn(false));
});
