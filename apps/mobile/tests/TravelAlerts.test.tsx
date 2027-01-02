import { Platform } from 'react-native';
import { it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import WeatherBrief from '../app/(app)/trips/[tripId]/weather/[day_index]';
import Notifications from '../app/(app)/settings/notifications';
import { TripPush } from '../components/TripPush';
import { PushLifecycle } from '../components/PushLifecycle';
import { parseTap, weatherLink, visitPeriods } from '../lib/travelAlerts';
const mock = vi.hoisted(() => ({
  tripId: '67a85cab-1ad6-42f5-8628-2e40785c6097',
  date: '2027-01-02',
  push: vi.fn(),
  subscribe: vi.fn(),
  history: vi.fn(),
  telegramHistory: vi.fn(async () => [] as unknown[]),
  get: vi.fn(),
  brief: vi.fn(),
  preview: vi.fn(),
  send: vi.fn(),
  sync: vi.fn(async () => ({ enabled: false, preview: false, message: '' })),
  section: '',
  prefs: vi.fn(),
  patch: vi.fn(),
}));
vi.mock('../lib/api', () => ({
  getSessionRevision: () => 1,
  api: {
    telegram: { notifications: mock.telegramHistory, listTargets: async () => [] },
    trips: {
      get: mock.get,
      getDayWeatherBrief: mock.brief,
      previewNotification: mock.preview,
      sendNotification: mock.send,
    },
    user: {
      getTravelNotificationPreferences: mock.prefs,
      patchTravelNotificationPreferences: mock.patch,
      listTravelNotifications: mock.history,
    },
  },
}));
vi.mock('../lib/devicePush', () => ({
  requestInitialPermission: async () => {},
  subscribe: mock.subscribe,
  syncDevice: mock.sync,
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'request' }));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: 'mine' } }) }));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,

  Stack: { Screen: () => null },
  useRouter: () => ({ push: mock.push, back: vi.fn(), canGoBack: () => true }),
  usePathname: () => '/',
  useGlobalSearchParams: () => ({}),
  useRootNavigationState: () => ({ key: 'root' }),
  useIsFocused: () => true,
  useLocalSearchParams: () => ({
    section: mock.section,
    tripId: mock.tripId,
    day_index: '1',
    date: mock.date,
  }),
}));
function mount(child: ReactNode) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {child}
    </QueryClientProvider>,
  );
}
const payload = {
  v: '1',
  kind: 'departure_brief',
  event_id: 'evt_1',
  trip_id: mock.tripId,
  day_index: '1',
  date: mock.date,
};
it('only validates internal, dated links and versioned allowlisted taps', () => {
  for (const change of [
    { v: '2' },
    { kind: 'admin' },
    { day_index: '0' },
    { day_index: 1 },
    { date: '2027-02-29' },
    { trip_id: 'https://example.com' },
  ])
    expect(parseTap({ ...payload, ...change })).toBeNull();
  expect(weatherLink('https://example.com', mock.date)).toBeNull();
  expect(weatherLink('/trips/' + mock.tripId + '/weather/1', mock.date)).toBe(
    '/trips/' + mock.tripId + '/weather/1?date=' + mock.date,
  );
  expect(visitPeriods(['11:30-12:30'])).toEqual({ morning: true, afternoon: true });
  expect(visitPeriods(['12:00'])).toEqual({ morning: false, afternoon: true });
});
it('이미 연 알림은 화면이 새로 만들어져 또 와도 열지 않고, 여는 중이던 것은 새 화면이 연다', async () => {
  mock.subscribe.mockReturnValue(() => {});
  const tap = { ...payload, event_id: 'evt_again' };
  const show = () => {
    mock.subscribe.mockClear();
    const view = mount(<PushLifecycle />);
    mock.subscribe.mock.calls[0]![1](tap);
    return view;
  };
  let answer!: (value: object) => void;
  mock.history
    .mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    )
    .mockResolvedValue({ items: [] });
  const first = show();
  first.unmount();
  const second = show();
  await waitFor(() => expect(mock.push).toHaveBeenCalledOnce());
  await act(async () => answer({ items: [] }));
  second.unmount();
  show();
  await act(async () => {});
  expect(mock.push).toHaveBeenCalledOnce();
  mock.push.mockClear();
  mock.history.mockReset();
  mock.subscribe.mockReset();
});
it('checks ownership and current trip day before opening once, and fails closed on foreign events', async () => {
  mock.history
    .mockResolvedValueOnce({ items: [{ id: 'evt_1', kind: payload.kind }] })
    .mockResolvedValue({ items: [] });
  mock.get.mockResolvedValue({ days: [{ day_index: 1, date: mock.date }] });
  mock.subscribe.mockReturnValue(() => {});
  mount(<PushLifecycle />);
  const tap = mock.subscribe.mock.calls[0]![1];
  tap(payload);
  tap(payload);
  await waitFor(() =>
    expect(mock.push).toHaveBeenCalledWith(
      '/trips/' + mock.tripId + '/weather/1?date=' + mock.date,
    ),
  );
  tap({ ...payload, event_id: 'foreign' });
  await waitFor(() => expect(mock.push).toHaveBeenLastCalledWith('/trips'));
  expect(mock.push).toHaveBeenCalledTimes(2);
  expect(mock.get).toHaveBeenCalledOnce();
});
it('renders all stops, missing periods, daily-only forecasts and real zero values', async () => {
  const period = { label: '맑음', icon: 'sun', temperature_c: 0, precipitation_probability: 0 };
  mock.brief.mockResolvedValue({
    date: mock.date,
    places: [
      { name: '경포대', times: [], morning: period, afternoon: null, daily: null },
      {
        name: '오죽헌',
        times: ['12:00'],
        morning: null,
        afternoon: null,
        daily: {
          ...period,
          label: '비',
          icon: 'rain',
          temperature_c: null,
          precipitation_probability: null,
        },
      },
    ],
  });
  mount(<WeatherBrief />);
  await screen.findByText('방문 시간 미정');
  for (const label of ['0°C', '강수확률 0%', '미제공', '하루', '비'])
    expect(screen.getByText(label)).toBeTruthy();
});
it('only patches the changed channel', async () => {
  const prefs = {
    push: { daily: false, departure_days: [], send_time: '08:00', weekday: 0 },
    telegram: { departure_days: [7] },
  };
  mock.prefs.mockResolvedValue(prefs);
  mock.patch.mockResolvedValue(prefs);
  mock.section = 'categories';
  mount(<Notifications />);
  fireEvent.click(await screen.findByText('일간 일정'));
  fireEvent.click(screen.getByText('1개 항목 켜기 · 저장'));
  await waitFor(() => expect(mock.patch).toHaveBeenCalledWith({ push: { daily: true } }));
});
it('requires confirmation and keeps the preview fingerprint and retry id', async () => {
  mock.preview.mockResolvedValue({ text: 'preview', device_count: 2, fingerprint: 'fp' });
  mock.send.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: true });
  mount(<TripPush tripId={mock.tripId} days={[{ day_index: 1 }]} />);
  fireEvent.click(screen.getByText('1일차'));
  fireEvent.click(screen.getByText('앱 알림 미리보기'));
  await screen.findByText('preview');
  expect(mock.send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('내 기기에 보내기'));
  await screen.findByText(/발송 결과를 확인하지/);
  fireEvent.click(screen.getByText('내 기기에 보내기'));
  await screen.findByText('발송을 요청했어요.');
  expect(mock.send.mock.calls).toEqual(
    Array(2).fill([mock.tripId, { day_index: 1, fingerprint: 'fp', request_id: 'request' }]),
  );
});

it('출발 전 앱 알림과 Telegram 선택을 구분해 저장한다', async () => {
  mock.section = '';
  const prefs = {
    push: { departure_days: [7], weekday: 0, send_time: '07:00' },
    telegram: { departure_days: [1] },
  };
  mock.prefs.mockResolvedValue(prefs);
  mock.patch.mockResolvedValue(prefs);
  mount(<Notifications />);
  fireEvent.click(await screen.findByText('알림 종류'));
  expect(mock.push).toHaveBeenCalledWith('/settings/notifications?section=categories');
  fireEvent.click(screen.getByLabelText('앱 알림 2일 전'));
  fireEvent.click(screen.getByText('Telegram 및 자동 알림 관리'));
  fireEvent.click(screen.getByLabelText('Telegram 하루 전'));
  fireEvent.click(screen.getByText('설정 저장'));
  await waitFor(() =>
    expect(mock.patch).toHaveBeenLastCalledWith({
      push: { departure_days: [7, 2] },
      telegram: { departure_days: [] },
    }),
  );
});
it('발송 내역은 다음 페이지를 이어서 표시한다', async () => {
  mock.section = 'history';
  mock.history.mockResolvedValueOnce({ items: [], next_cursor: 'next' }).mockResolvedValueOnce({
    items: [{ id: '1', status: 'failed', kind: 'departure_brief', created_at: '2026-01-02' }],
  });
  mount(<Notifications />);
  fireEvent.click(await screen.findByText('더 보기'));
  await screen.findByText(/· 실패/);
  expect(mock.history).toHaveBeenLastCalledWith({ cursor: 'next' });
});

it('기기 연결 오류를 복구해도 계정 설정을 바꾸지 않는다', async () => {
  const os = Platform.OS;
  Object.assign(Platform, { OS: 'android' });
  try {
    mock.section = '';
    mock.patch.mockClear();
    mock.prefs.mockResolvedValue({
      push: { departure_days: [], weekday: 0, send_time: '07:00' },
      telegram: { departure_days: [] },
    });
    mock.sync
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ enabled: true, preview: false, message: '' });
    mount(<Notifications />);
    fireEvent.click(await screen.findByText('다시 연결'));
    await screen.findByText(/알림 허용됨/);
    expect(screen.getByText('일정 상세 표시')).toBeTruthy();
    expect(screen.getByText('테스트 알림 보내기')).toBeTruthy();
    expect(mock.patch).not.toHaveBeenCalled();
  } finally {
    Object.assign(Platform, { OS: os });
  }
});

it('앱과 Telegram 내역을 날짜순으로 구분하고 실패한 대화방의 설정을 연다', async () => {
  mock.section = 'history';
  mock.history.mockResolvedValue({
    items: [{ id: '1', status: 'sent', kind: 'departure', created_at: '2026-01-02T07:00:00Z' }],
    next_cursor: null,
  });
  mock.telegramHistory.mockResolvedValue([
    {
      id: '1',
      category: 'daily_brief',
      created_at: '2026-01-02T16:00:00Z',
      deliveries: [{ id: 'a', status: 'failed', attempts: 1, sent_chunks: 0, total_chunks: 1 }],
    },
  ]);
  mount(<Notifications />);
  await screen.findByText('대화방 설정');
  expect(screen.getByText(/앱 · .*발송 접수/)).toBeTruthy();
  const days = screen.getAllByText(/2026년 1월/);
  expect(days.map((d) => d.textContent)).toEqual(['2026년 1월 3일', '2026년 1월 2일']);
  fireEvent.click(screen.getByText('앱 알림'));
  expect(screen.queryByText('대화방 설정')).toBeNull();
  fireEvent.click(screen.getByText('Telegram'));
  expect(screen.queryByText(/앱 · .*발송 접수/)).toBeNull();
  fireEvent.click(screen.getByText('대화방 설정'));
  expect(mock.push).toHaveBeenCalledWith('/settings/telegram');
});
it('시간 미정 장소도 오전과 오후를 표시하고 실제 오후 강수 예보만 안내한다', async () => {
  const forecast = { label: '비', icon: 'rain', temperature_c: 6, precipitation_probability: 70 };
  mock.brief.mockResolvedValue({
    date: mock.date,
    places: [
      { name: '강구항', times: [], morning: forecast, afternoon: forecast, daily: null },
      { name: '항구', times: ['10:00'], morning: forecast, afternoon: null, daily: null },
    ],
  });
  mount(<WeatherBrief />);
  await screen.findByText('방문 시간 미정');
  expect(screen.getByText('오전')).toBeTruthy();
  expect(screen.getByText('오전 · 방문 예정')).toBeTruthy();
  expect(screen.getByText('강구항')).toBeTruthy();
  expect(screen.queryByText('항구')).toBeNull();
});
it('알림 권한 차단은 연결 재시도 대신 시스템 설정으로 안내한다', async () => {
  const os = Platform.OS;
  Object.assign(Platform, { OS: 'android' });
  try {
    mock.section = '';
    mock.sync.mockResolvedValueOnce({
      enabled: false,
      preview: false,
      message: '시스템 설정에서 알림을 허용해 주세요.',
    });
    mock.prefs.mockResolvedValue({
      push: { departure_days: [], weekday: 1, send_time: '09:00' },
      telegram: { departure_days: [] },
    });
    mount(<Notifications />);
    await screen.findByText('시스템 설정에서 알림을 허용해 주세요.');
    expect(screen.getByText('시스템 알림 설정 열기')).toBeTruthy();
    expect(screen.queryByText('다시 연결')).toBeNull();
    expect(screen.queryByText('테스트 알림 보내기')).toBeNull();
  } finally {
    Object.assign(Platform, { OS: os });
  }
});
