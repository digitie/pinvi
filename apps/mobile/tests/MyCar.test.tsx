import { Linking } from 'react-native';
import { act, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@pinvi/api-client';
import type { MyCar } from '@pinvi/schemas';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { redirectSystemPath } from '../app/+native-intent';
import SettingsScreen from '../app/(app)/settings';
import CarScreen from '../app/(app)/settings/car';
import TripDetailScreen from '../app/(app)/trips/[tripId]';
import { closeApp, history, openApp, pressBack, shown, tap } from './backHarness';

const server = vi.hoisted(() => ({
  allowed: true,
  userId: 'owner',
  web: '',
  car: {
    get: vi.fn(),
    connect: vi.fn(),
    complete: vi.fn(),
    refresh: vi.fn(),
    updateVehicle: vi.fn(),
    disconnect: vi.fn(),
  },
  browser: vi.fn(),
  trip: vi.fn(),
  request: vi.fn(),
  snackbar: vi.fn(),
}));
vi.mock('expo-router', async () => {
  const { expoRouter } = await import('./backHarness');
  const { useEffect } = await import('react');
  function Redirect({ href }: { href: string }) {
    const router = expoRouter.useRouter();
    useEffect(() => router.replace(href), [router, href]);
    return null;
  }
  return { ...expoRouter, Redirect };
});
vi.mock('../lib/snackbar', async (original) => ({
  ...(await original<object>()),
  showSnackbar: server.snackbar,
}));
vi.mock('../components/VWorldMap', async () => import('./fakeMap'));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => true }));
vi.mock('../components/TripLive', () => ({ TripLive: () => null }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: localStorage }));
vi.mock('expo-web-browser', () => ({ openAuthSessionAsync: server.browser }));
vi.mock('expo-application', () => ({ nativeApplicationVersion: null, nativeBuildVersion: null }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '0.1.0' } } }));
vi.mock('../lib/devicePush', () => ({
  syncDevice: async () => ({ enabled: false, preview: false, message: '' }),
}));
vi.mock('../lib/accountWeb', async (original) => ({
  ...(await original<object>()),
  accountWebOrigin: () => server.web,
}));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    status: 'authenticated',
    user: {
      user_id: server.userId,
      nickname: '별',
      oauth_identities: [],
      ...(server.allowed && { my_car: true }),
    },
  }),
}));
vi.mock('../lib/tripAttachments', () => ({
  AttachmentError: class extends Error {},
  attachmentActions: () => ({ list: async () => [] }),
  uploadAttachment: vi.fn(),
}));
vi.mock('../lib/api', () => ({
  api: {
    car: server.car,
    telegram: { listTargets: async () => [] },
    trips: {
      get: server.trip,
      listComments: async () => [],
      listAttachments: async () => [],
      listInvites: async () => ({ invites: [] }),
      listJoinInvites: async () => ({ invites: [], requests: [] }),
    },
  },
  apiClient: { request: server.request },
}));

const NOW = new Date('2026-07-01T09:00:00+09:00');
const AT = '2026-07-01T08:12:00+09:00';
const OFF = {
  low_fuel: false,
  tire_pressure: false,
  lamp: false,
  smart_key_battery: false,
  washer_fluid: false,
  brake_oil: false,
  engine_oil: false,
  incomplete: false,
};
const ev: MyCar['cars'][number] = {
  vehicle_id: '88888888-8888-4888-8888-888888888881',
  name: '시험 전기차',
  kind: 'ev',
  is_primary: true,
  fuel_type: null,
  range: { km: 312, at: AT },
  odometer: { km: 12_480, at: AT },
  battery: { percent: 74, at: AT },
  charging: { state: 'unplugged', at: AT },
  warnings: OFF,
  unread: [],
  not_registered: false,
};
const gas: MyCar['cars'][number] = {
  ...ev,
  vehicle_id: '88888888-8888-4888-8888-888888888882',
  name: '시험 휘발유차',
  kind: 'gas',
  is_primary: false,
  battery: null,
  charging: null,
};
const active = (...cars: MyCar['cars']): MyCar => ({
  state: 'active',
  problem: null,
  read_at: AT,
  reading: false,
  cars,
});
const none: MyCar = {
  state: 'not_connected',
  problem: null,
  read_at: null,
  reading: false,
  cars: [],
};

const poi = (id: string, title: string, lon: number, lat: number, road: string) => ({
  poi_id: id,
  title,
  version: 1,
  sort_order: id,
  feature_id: null,
  feature: { coord: { lon, lat }, address: { road } },
  display_marker_color: 'P-01',
  feature_resolution_state: 'not_linked',
  user_note: null,
  currency: 'KRW',
});
const trip = (date: string) => ({
  trip: {
    trip_id: 't',
    title: '강릉 여행',
    region_hint: null,
    start_date: date,
    end_date: date,
    status: 'planned',
    visibility: 'private',
    version: 1,
    owner_user_id: 'owner',
  },
  companions: [],
  days: [
    {
      day_index: 1,
      title: null,
      date,
      effective_date: date,
      marker_color: null,
      holidays: [],
      weather_cards: {},
      weather_by_feature_id: {},
      pois: [
        poi('a', '서울역', 126.97, 37.55, '서울특별시 중구 예시로 1'),
        poi('b', '경포해변', 128.9, 37.8, '강원특별자치도 강릉시 예시로 1'),
      ],
    },
  ],
  share_links: [],
  broken_feature_count: 0,
});

const pages = {
  settings: SettingsScreen,
  'settings/car': CarScreen,
  trips: () => <p>여행 목록</p>,
  'trips/[tripId]/index': TripDetailScreen,
};
const asked: string[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  server.allowed = true;
  server.userId = 'owner';
  server.web = '';
  asked.length = 0;
  server.car.get.mockResolvedValue(active(ev));
  server.trip.mockResolvedValue(trip('2026-07-01'));
  server.request.mockImplementation(async (path: string) => {
    asked.push(path);
    if (path === '/mobile/vworld/token')
      return { api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 };
    if (path === '/transport/status')
      return { enabled: true, layers: [{ layer: 'fuel_station', available: true }] };
    if (path.startsWith('/transport/mobility/ev'))
      return { dataset: 'ev', items: [], collected_at: AT, has_more: false };
    if (path.startsWith('/transport/markers-near')) return { layers: [], radius_m: {} };
    return null;
  });
});
afterEach(() => {
  closeApp();
  vi.useRealTimers();
});

it('허용하지 않은 계정에는 메뉴도 화면도 없고 내 차 API를 부르지 않는다', async () => {
  server.allowed = false;
  openApp(pages, ['/settings']);
  expect(shown('내 차')).toBe(false);
  closeApp();
  openApp(pages, ['/settings/car']);
  await waitFor(() => expect(history()).toEqual(['/settings']));
  closeApp();
  openApp(pages, ['/trips', '/trips/t']);
  await screen.findByLabelText('여행 더보기');
  expect(screen.queryByTestId('trip-day-car')).toBeNull();
  expect(server.car.get).not.toHaveBeenCalled();
});

it('설정에서 열어 연결하고, 뒤로 가면 설정이다', async () => {
  server.car.get.mockResolvedValue(none);
  server.car.connect.mockResolvedValue({ authorize_url: 'https://login.example/authorize' });
  server.car.complete.mockResolvedValue({ ...active(ev), previous_revoked: true });
  server.browser.mockResolvedValue({ type: 'success', url: 'pinvi://car?connect=first' });
  openApp(pages, ['/settings']);
  await tap('내 차');
  await tap('현대자동차 계정으로 연결');
  await screen.findByText('312km');
  expect(shown('주행 가능 거리, 오늘 08:12 기준')).toBe(true);
  expect(server.car.connect).toHaveBeenCalledWith('app');
  expect(server.browser).toHaveBeenCalledWith('https://login.example/authorize', 'pinvi://car', {
    createTask: false,
  });
  expect(server.car.complete).toHaveBeenCalledWith('first');
  await pressBack();
  expect(history()).toEqual(['/settings']);
});

it('브라우저를 닫으면 그대로 두고, 취소하고 돌아오면 까닭을 적는다', async () => {
  server.car.get.mockResolvedValue(none);
  server.car.connect.mockResolvedValue({ authorize_url: 'https://login.example/authorize' });
  server.browser.mockResolvedValueOnce({ type: 'cancel' });
  openApp(pages, ['/settings', '/settings/car']);
  await tap('현대자동차 계정으로 연결');
  expect(shown('연결을 취소했습니다.')).toBe(false);
  server.browser.mockResolvedValueOnce({
    type: 'success',
    url: 'pinvi://car?connect_error=denied',
  });
  await tap('현대자동차 계정으로 연결');
  await screen.findByText('연결을 취소했습니다.');
  expect(server.car.complete).not.toHaveBeenCalled();
});

it('앱이 꺼졌다 돌아오면 내 차 화면이 이어서 한 번만 마친다', async () => {
  const path = (url: string, initial: boolean) =>
    redirectSystemPath({ path: url, initial }) as string;
  expect(path('pinvi://car?connect=once', false)).toBe('');
  expect(path('pinvi:///car?connect_error=denied', true)).toBe(
    '/settings/car?connect_error=denied',
  );
  expect(path('pinvi://cars', true)).toBe('pinvi://cars');
  server.car.get.mockResolvedValue(none);
  server.car.complete.mockResolvedValue({ ...active(ev), previous_revoked: true });
  openApp(pages, [path('pinvi://car?connect=once', true)]);
  await screen.findByText('312km');
  expect(server.car.complete).toHaveBeenCalledTimes(1);
});

it('브라우저에 있는 동안 화면이 새로 만들어져 같은 값이 두 곳에 와도 한 번만 마친다', async () => {
  server.car.get.mockResolvedValue(none);
  server.car.connect.mockResolvedValue({ authorize_url: 'https://login.example/authorize' });
  server.car.complete.mockResolvedValue({ ...active(ev), previous_revoked: true });
  let close!: (value: object) => void;
  server.browser.mockReturnValueOnce(
    new Promise((resolve) => {
      close = resolve;
    }),
  );
  openApp(pages, ['/settings/car']);
  await tap('현대자동차 계정으로 연결');
  closeApp();
  const url = 'pinvi://car?connect=both';
  openApp(pages, [redirectSystemPath({ path: url, initial: true }) as string]);
  await act(async () => close({ type: 'success', url }));
  await screen.findByText('312km');
  expect(server.car.complete.mock.calls).toEqual([['both']]);
  expect(server.snackbar).toHaveBeenCalledOnce();
});

it('대표 차와 기름 종류를 바꾸고, 고르는 창은 뒤로 가기로 창만 닫힌다', async () => {
  server.car.get.mockResolvedValue(active(ev, gas));
  server.car.updateVehicle
    .mockResolvedValueOnce(active(ev, { ...gas, fuel_type: 'diesel' }))
    .mockResolvedValueOnce(
      active({ ...ev, is_primary: false }, { ...gas, fuel_type: 'diesel', is_primary: true }),
    );
  openApp(pages, ['/settings', '/settings/car']);
  await tap('시험 휘발유차 기름 종류');
  expect(shown('경유')).toBe(true);
  await pressBack();
  expect(shown('경유')).toBe(false);
  expect(history()).toEqual(['/settings', '/settings/car']);
  await tap('시험 휘발유차 기름 종류');
  await tap('경유');
  expect(server.car.updateVehicle).toHaveBeenCalledWith(gas.vehicle_id, { fuel_type: 'diesel' });
  await tap('시험 휘발유차 대표 차로');
  expect(server.car.updateVehicle).toHaveBeenLastCalledWith(gas.vehicle_id, { is_primary: true });
  await screen.findByLabelText('시험 전기차 대표 차로');
});

it('값이 없으면 없다고, 안 온 경고등은 확인 안 됨이라고 적는다', async () => {
  const unknown = {
    ...Object.fromEntries(Object.keys(OFF).map((key) => [key, null])),
    incomplete: false,
  } as unknown as typeof ev.warnings;
  server.car.get.mockResolvedValue(
    active({ ...gas, is_primary: true, range: null, warnings: unknown }),
  );
  openApp(pages, ['/settings/car']);
  await screen.findByText('주행 가능 거리 없음');
  expect(shown('확인 안 됨')).toBe(true);
  expect(shown('12,480km')).toBe(true);
});

it('차 정보 제공에 동의하지 않았으면 차 없이 동의가 필요하다고 적는다', async () => {
  server.car.get.mockResolvedValue({ ...active(), problem: 'consent' });
  server.car.refresh.mockResolvedValue(active(ev));
  openApp(pages, ['/settings/car']);
  await screen.findByLabelText('현대자동차에서 차 정보 제공에 동의한 뒤 다시 읽어 주세요.');
  expect(screen.queryByTestId('car-card')).toBeNull();
  expect(shown('연결 끊기')).toBe(true);
  await tap('다시 읽기');
  await screen.findByText('312km');
});

it('만료되면 다시 연결만 보이고, 너무 이른 다시 읽기는 까닭을 적는다', async () => {
  server.car.get.mockResolvedValue({ ...active(ev), state: 'expired' });
  openApp(pages, ['/settings/car']);
  await screen.findByText('연결이 끊겼습니다');
  expect(shown('다시 연결')).toBe(true);
  expect(shown('다시 읽기')).toBe(false);
  expect(screen.queryByTestId('car-card')).toBeNull();
  closeApp();
  // 다른 기기에서 방금 읽었으면 그 값을 한 번 가져온다.
  server.car.get
    .mockResolvedValueOnce(active(ev))
    .mockResolvedValue(active({ ...ev, range: { km: 298, at: AT } }));
  server.car.refresh.mockRejectedValue(
    new ApiError('CAR_REFRESH_TOO_SOON', '방금 읽었습니다. 1분 뒤에 다시 읽어 주세요.', 429),
  );
  openApp(pages, ['/settings/car']);
  await tap('다시 읽기');
  await screen.findByText('방금 읽었습니다. 1분 뒤에 다시 읽어 주세요.');
  await screen.findByText('298km');
  expect(server.car.get).toHaveBeenCalledTimes(3);
});

it('차 목록을 받은 적이 없으면 차가 없다고 하지 않는다', async () => {
  server.car.get.mockResolvedValue({ ...active(), read_at: null });
  openApp(pages, ['/settings/car']);
  await screen.findByLabelText('차 정보를 아직 읽지 못했습니다. 잠시 뒤 다시 읽어 주세요.');
  expect(shown('블루링크에 등록한 차가 없습니다.')).toBe(false);
  closeApp();
  server.car.get.mockResolvedValue(active());
  openApp(pages, ['/settings/car']);
  await screen.findByLabelText('블루링크에 등록한 차가 없습니다.');
});

it('배터리와 충전의 시각이 거리와 다르면 각각 적고, 답하지 않은 경고등이 있으면 알린다', async () => {
  const later = '2026-07-01T08:40:00+09:00';
  server.car.get.mockResolvedValue(
    active({
      ...ev,
      battery: { percent: 74, at: '2026-06-30T19:40:00+09:00' },
      charging: { state: 'charging', at: later },
      warnings: { ...OFF, washer_fluid: true, incomplete: true },
    }),
  );
  openApp(pages, ['/settings/car']);
  await screen.findByText('배터리, 어제 19:40 기준');
  expect(shown('충전, 오늘 08:40 기준')).toBe(true);
  expect(shown('워셔액 부족, 일부 확인 안 됨')).toBe(true);
});

it('더는 허용하지 않으면 설정으로 나가고, 앞에서 읽은 차도 남기지 않는다', async () => {
  server.car.refresh.mockRejectedValue(
    new ApiError('RESOURCE_NOT_FOUND', '찾을 수 없습니다.', 404),
  );
  openApp(pages, ['/trips', '/trips/t', '/settings/car']);
  await screen.findByText('312km');
  server.car.get.mockRejectedValue(new ApiError('RESOURCE_NOT_FOUND', '찾을 수 없습니다.', 404));
  await tap('다시 읽기');
  await waitFor(() => expect(history().at(-1)).toBe('/settings'));
  await pressBack();
  await screen.findByLabelText('여행 더보기');
  expect(screen.queryByTestId('trip-day-car')).toBeNull();
});

it('계정을 바꾸면 앞 사람의 차도, 늦게 온 답도 보이지 않는다', async () => {
  let late: (value: MyCar) => void = () => {};
  server.car.refresh.mockReturnValue(new Promise<MyCar>((done) => (late = done)));
  openApp(pages, ['/settings', '/settings/car']);
  await screen.findByText('312km');
  await tap('다시 읽기');
  server.userId = 'next';
  server.car.get.mockResolvedValue(none);
  await pressBack();
  await tap('내 차');
  await screen.findByLabelText('현대자동차 계정으로 연결');
  await act(async () => late(active({ ...ev, range: { km: 77, at: AT } })));
  expect(shown('77km')).toBe(false);
  expect(shown('312km')).toBe(false);
  expect(shown('현대자동차 계정으로 연결')).toBe(true);
});

it('계정을 바꾼 뒤 늦게 온 첫 읽기도 앞 사람의 차를 띄우지 않는다', async () => {
  let late: (value: MyCar) => void = () => {};
  server.car.get.mockReturnValueOnce(new Promise<MyCar>((done) => (late = done)));
  openApp(pages, ['/settings', '/settings/car']);
  await waitFor(() => expect(server.car.get).toHaveBeenCalledTimes(1));
  server.userId = 'next';
  server.car.get.mockResolvedValue(none);
  await pressBack();
  await tap('내 차');
  await screen.findByLabelText('현대자동차 계정으로 연결');
  await act(async () => late(active({ ...ev, range: { km: 77, at: AT } })));
  expect(shown('77km')).toBe(false);
  expect(shown('현대자동차 계정으로 연결')).toBe(true);
});

it('다른 기기가 읽는 중이면 그렇다고 적고, 끝나면 새 값을 보인다', async () => {
  server.car.get
    .mockResolvedValueOnce({ ...active(ev), reading: true })
    .mockResolvedValue(active({ ...ev, range: { km: 298, at: AT } }));
  openApp(pages, ['/settings/car']);
  await screen.findByLabelText('새 값을 읽는 중입니다. 마지막으로 읽은 값입니다.');
  await screen.findByText('298km', undefined, { timeout: 6_000 });
  expect(screen.queryByLabelText(/읽는 중입니다/)).toBeNull();
}, 10_000);

it('연결 끊기는 먼저 묻고, 뒤로 가기는 묻는 창만 닫는다', async () => {
  server.car.disconnect.mockResolvedValue({ revoked: true });
  openApp(pages, ['/settings', '/settings/car']);
  await tap('연결 끊기');
  expect(shown('연결을 끊을까요?')).toBe(true);
  await pressBack();
  expect(shown('연결을 끊을까요?')).toBe(false);
  expect(server.car.disconnect).not.toHaveBeenCalled();
  expect(history()).toEqual(['/settings', '/settings/car']);
  await tap('연결 끊기');
  await tap('연결 끊기');
  await screen.findByText('블루링크에 등록한 차를 연결하세요');
});

it('여행 당일에만 차 카드가 보이고, 충전소 찾기는 그 지역으로 열려 뒤로 가기로 닫힌다', async () => {
  server.car.get.mockResolvedValue(active({ ...ev, range: { km: 120, at: AT } }));
  openApp(pages, ['/trips', '/trips/t']);
  await screen.findByText('도중에 충전해야 할 수 있습니다');
  expect(shown('시험 전기차 주행 가능 120km, 오늘 08:12 기준')).toBe(true);
  await tap('충전소 보기');
  await screen.findByText('전국 주차·충전 검색');
  await waitFor(() =>
    expect(
      asked.some(
        (path) =>
          path.startsWith('/transport/mobility/ev') &&
          new URLSearchParams(path.split('?')[1]).get('q') === '강원특별자치도 강릉시',
      ),
    ).toBe(true),
  );
  await pressBack();
  expect(screen.queryByText('전국 주차·충전 검색')).toBeNull();
  expect(history()).toEqual(['/trips', '/trips/t']);
  closeApp();

  server.car.get.mockClear();
  server.trip.mockResolvedValue(trip('2026-07-03'));
  openApp(pages, ['/trips', '/trips/t']);
  await screen.findByLabelText('여행 더보기');
  expect(screen.queryByTestId('trip-day-car')).toBeNull();
  expect(server.car.get).not.toHaveBeenCalled();
});

it('못 읽은 값이 있으면 없다고도, 다시 읽었다고도 하지 않는다', async () => {
  server.car.refresh.mockResolvedValue(
    active({ ...ev, range: null, battery: null, unread: ['range', 'battery'] }),
  );
  openApp(pages, ['/settings/car']);
  await screen.findByText('312km');
  await tap('다시 읽기');
  await screen.findByText('주행 가능 거리를 읽지 못했습니다');
  expect(shown('읽지 못했습니다')).toBe(true);
  await screen.findByLabelText('읽지 못한 값이 있습니다. 잠시 뒤 다시 읽어 주세요.');
  expect(shown('주행 가능 거리 없음')).toBe(false);
  expect(server.snackbar).not.toHaveBeenCalled();
  server.car.refresh.mockResolvedValue(active(ev));
  await tap('다시 읽기');
  await waitFor(() => expect(server.snackbar).toHaveBeenCalledWith({ text: '다시 읽었습니다.' }));
});

it('현대자동차 쪽을 끊지 못했으면 그렇다고 알린다', async () => {
  server.car.disconnect.mockResolvedValue({ revoked: false });
  openApp(pages, ['/settings/car']);
  await tap('연결 끊기');
  await tap('연결 끊기');
  await screen.findByText('블루링크에 등록한 차를 연결하세요');
  // 놓치지 않게 확인할 때까지 떠 있는 창으로 알린다.
  await screen.findByText(
    '차 정보는 모두 지웠습니다. 현대자동차 쪽 연결은 끊지 못해 남아 있을 수 있습니다.',
  );
  expect(server.snackbar).not.toHaveBeenCalled();
});

it('다시 연결할 때 앞 연결을 끊지 못했으면 그렇다고 알린다', async () => {
  server.car.get.mockResolvedValue({ ...active(), state: 'expired' });
  server.car.complete.mockResolvedValue({ ...active(ev), previous_revoked: false });
  openApp(pages, ['/settings/car?connect=again']);
  await screen.findByText('312km');
  await screen.findByText(
    '차를 연결했습니다. 앞에 쓰던 연결은 끊지 못해 현대자동차에 남아 있을 수 있습니다.',
  );
});

it('운영 주소에서는 고른 기름 종류로 Fuel을 연다', async () => {
  server.web = 'https://pinvi.example.com';
  const open = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  server.car.get.mockResolvedValue(
    active({ ...gas, is_primary: true, fuel_type: 'diesel', range: { km: 40, at: AT } }),
  );
  openApp(pages, ['/trips', '/trips/t']);
  await tap('주유소 보기');
  expect(open).toHaveBeenCalledWith(
    'https://fuel.example.com/?latitude=37.8&longitude=128.9&product=D047',
  );
  expect(screen.queryByTestId('map')).toBeNull();
});

it('기름차가 모자라면 여행 지도에 주유소를 켜고, 뒤로 가면 일정이다', async () => {
  server.car.get.mockResolvedValue(active({ ...gas, is_primary: true, range: { km: 40, at: AT } }));
  openApp(pages, ['/trips', '/trips/t']);
  await tap('주유소 보기');
  await screen.findByTestId('map');
  await act(async () => new Promise((done) => setTimeout(done, 400)));
  expect(server.request.mock.calls.map((call) => JSON.stringify(call)).join()).toContain(
    'fuel_station',
  );
  await pressBack();
  expect(screen.queryByTestId('map')).toBeNull();
  expect(shown('도중에 주유해야 할 수 있습니다')).toBe(true);
});
