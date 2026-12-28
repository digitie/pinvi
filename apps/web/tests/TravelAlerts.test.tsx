import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { it, expect, vi, beforeEach } from 'vitest';
import { TripDayForecast } from '@/components/trips/TripDayForecast';
import { TravelPreferences } from '@/components/trips/TravelPreferences';
import { PushHistory } from '@/components/trips/PushHistory';
import { PushItinerary } from '@/components/trips/PushItinerary';
import { safeLoginReturnTo } from '@/lib/loginReturnTo';

const api = vi.hoisted(() => ({
  getDayWeatherBrief: vi.fn(),
  getTravelNotificationPreferences: vi.fn(),
  patchTravelNotificationPreferences: vi.fn(),
  listTravelNotifications: vi.fn(),
  listPage: vi.fn(),
  get: vi.fn(),
  previewNotification: vi.fn(),
  sendNotification: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', () => ({ userApi: () => api, tripApi: () => api }));
beforeEach(() => vi.resetAllMocks());

it('preserves the weather date through login and shows the current itinerary with zeroes and gaps', async () => {
  const url = '/trips/67a85cab-1ad6-42f5-8628-2e40785c6097/weather/1?date=2026-05-16';
  expect(safeLoginReturnTo(url)).toBe(url);
  const sunny = { label: '맑음', icon: 'sun', temperature_c: 0, precipitation_probability: 0 };
  api.getDayWeatherBrief.mockResolvedValue({
    date: '2026-05-17',
    places: [
      { name: '오죽헌', times: [], morning: sunny, afternoon: null, daily: null },
      { name: '경포대', times: ['12:00'], morning: null, afternoon: sunny, daily: null },
      { name: '해변', times: ['10:00'], morning: null, afternoon: null, daily: sunny },
    ],
  });
  render(<TripDayForecast tripId="a" day={1} date="2026-05-16" />);
  await screen.findByText(/날짜가 변경/);
  expect(api.getDayWeatherBrief).toHaveBeenCalledWith('a', 1);
  const rows = screen.getAllByRole('listitem');
  expect(rows).toHaveLength(3);
  for (const text of ['방문 시간 미정', '0°C', '강수확률 0%', '미제공'])
    expect(within(rows[0]!).getByText(text)).toBeVisible();
  expect(within(rows[1]!).getByText('방문 예정').parentElement).toHaveTextContent('오후');
  expect(within(rows[2]!).getAllByRole('term')).toHaveLength(1);
});

it('hides details on access loss', async () => {
  api.getDayWeatherBrief.mockRejectedValue(new Error('private'));
  render(<TripDayForecast tripId="a" day={1} date="2026-05-16" />);
  expect(await screen.findByRole('alert')).not.toHaveTextContent('private');
  expect(screen.queryByText(/2026/)).toBeNull();
});

it.each(['telegram', 'push'] as const)('updates only %s departure consent', async (channel) => {
  const user = userEvent.setup();
  const prefs = {
    telegram: { departure_days: [7] },
    push: {
      departure_days: [7],
      weekday: 0,
      send_time: '08:00',
      daily: true,
      weekly: false,
      weather: false,
      trip_created: false,
      trip_invitation: false,
      trip_join: false,
    },
  };
  api.getTravelNotificationPreferences.mockResolvedValue(prefs);
  api.patchTravelNotificationPreferences.mockResolvedValue(prefs);
  render(<TravelPreferences channel={channel} />);
  await user.click(await screen.findByLabelText('2일 전'));
  expect(api.patchTravelNotificationPreferences).toHaveBeenCalledWith({
    [channel]: { departure_days: [7, 2] },
  });
});

it('retains earlier notification history when paging', async () => {
  const user = userEvent.setup();
  const item = { id: 'a', kind: 'daily', status: 'sent', created_at: '2026-01-01' };
  api.listTravelNotifications
    .mockResolvedValueOnce({ items: [item], next_cursor: 'next' })
    .mockResolvedValueOnce({ items: [{ ...item, id: 'b' }], next_cursor: null });
  render(<PushHistory />);
  await user.click(await screen.findByText('더 보기'));
  expect(api.listTravelNotifications).toHaveBeenLastCalledWith({ cursor: 'next' });
  expect(screen.getAllByText('발송 접수')).toHaveLength(2);
});

it('invalidates the previous preview and reuses the request ID on uncertain delivery', async () => {
  const user = userEvent.setup();
  api.listPage.mockResolvedValue({ items: [{ title: '제주', trip_id: 'a' }] });
  api.get.mockResolvedValue({ days: [{ day_index: 1 }] });
  api.previewNotification
    .mockResolvedValueOnce({ device_count: 0, fingerprint: 'old', text: '전체' })
    .mockResolvedValue({ device_count: 2, fingerprint: 'current', text: '하루' });
  api.sendNotification.mockRejectedValueOnce(new Error()).mockResolvedValue({ ok: true });
  const onSent = vi.fn();
  render(<PushItinerary onSent={onSent} />);
  await user.click(screen.getByText('여행 불러오기'));
  await user.selectOptions(screen.getByRole('combobox'), 'a');
  await user.click(screen.getByText('일정 미리보기'));
  expect(screen.queryByText(/대에 보내기/)).toBeNull();
  await user.selectOptions(screen.getByRole('combobox', { name: '보낼 일정' }), '1');
  expect(screen.queryByText('전체')).toBeNull();
  await user.click(screen.getByText('일정 미리보기'));
  await user.click(screen.getByText('2대에 보내기'));
  await user.click(screen.getByText('2대에 보내기'));
  expect(api.sendNotification).toHaveBeenCalledWith('a', {
    day_index: 1,
    fingerprint: 'current',
    request_id: expect.stringMatching(/^[a-f0-9-]{36}$/),
  });
  expect(api.sendNotification.mock.calls[0]).toEqual(api.sendNotification.mock.calls[1]);
  expect(onSent).toHaveBeenCalledOnce();
});
