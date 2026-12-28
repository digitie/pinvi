import { it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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
  get: vi.fn(),
  brief: vi.fn(),
  preview: vi.fn(),
  send: vi.fn(),
  prefs: vi.fn(),
  patch: vi.fn(),
}));
vi.mock('../lib/api', () => ({
  getSessionRevision: () => 1,
  api: {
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
  syncDevice: async () => ({ enabled: false }),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'request' }));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: 'mine' } }) }));
vi.mock('expo-router', () => ({
  useRouter: () => ({ push: mock.push }),
  useRootNavigationState: () => ({ key: 'root' }),
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ tripId: mock.tripId, day_index: '1', date: mock.date }),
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
  mount(<Notifications />);
  fireEvent.click(await screen.findByText('일간 일정'));
  fireEvent.click(screen.getByText('설정 저장'));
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
