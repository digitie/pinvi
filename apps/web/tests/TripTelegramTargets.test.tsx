import { ApiError } from '@pinvi/api-client';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { TripTelegramTargets } from '../components/trips/TripTelegramTargets';

const api = vi.hoisted(() => ({
  previewItinerary: vi.fn(),
  listTargets: vi.fn(),
  listTripTargets: vi.fn(),
  createTarget: vi.fn(),
  linkTripTarget: vi.fn(),
  unlinkTripTarget: vi.fn(),
  sendItinerary: vi.fn(),
  preferences: vi.fn(),
  patchPreferences: vi.fn(),
  notifications: vi.fn(),
}));
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  telegramApi: () => api,
}));
vi.mock('@/lib/api', () => ({ apiClient: {} }));

function chat(id: string, label: string) {
  return {
    id,
    telegram_chat_id: id,
    telegram_label: label,
    is_enabled: true,
    last_verified_at: '2026-12-01T00:00:00Z',
  };
}
const family = chat('1', '가족 여행방');
const friends = chat('2', '친구방');
const inactive = { ...chat('3', '예전 대화방'), is_enabled: false };
const prefs = {
  daily_enabled: false,
  send_time: '08:00',
  weekly_enabled: true,
  weekly_day: 2,
  weekly_target_id: '2',
  trip_created_enabled: false,
  companion_invited_enabled: true,
  weather_enabled: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  api.previewItinerary.mockImplementation(async (_trip: string, day?: number) => ({
    message:
      day === 2
        ? '2일차 · 주왕산국립공원'
        : '겨울 여행\n청송양수홍보관 · 도착 10:30 / 출발 11:45\n일자 메모: 만나기\n메모: 개인 기록\n주왕산국립공원',
    content_digest: (day === 2 ? 'b' : 'a').repeat(64),
    day_indexes: [1, 2],
  }));
  api.listTargets.mockResolvedValue([family, friends, inactive]);
  api.listTripTargets.mockResolvedValue([family]);
  api.preferences.mockResolvedValue(prefs);
  api.patchPreferences.mockImplementation(async (body) => ({ ...prefs, ...body }));
  api.sendItinerary.mockResolvedValue({ deliveries: [{ target_id: family.id }] });
  api.notifications.mockResolvedValue([]);
});

it('실제 수신자만 안내하고 선택한 일차와 전체를 각각 요청한 뒤 이력을 연다', async () => {
  const user = userEvent.setup();
  api.listTripTargets.mockResolvedValue([friends, family, inactive]);
  api.sendItinerary.mockResolvedValue({
    deliveries: [{ target_id: friends.id }, { target_id: family.id }],
  });
  render(
    <TripTelegramTargets
      tripId="trip"
      tripTitle="새해여행"
      startDate="2026-12-31"
      endDate="2027-01-01"
      dayIndexes={[1, 2]}
    />,
  );
  const preview = await screen.findByRole('region', { name: '보낼 일정 미리보기' });
  expect(preview).toHaveTextContent('도착 10:30 / 출발 11:45');
  expect(preview).toHaveTextContent('일자 메모: 만나기');
  expect(preview).toHaveTextContent('메모: 개인 기록');
  expect(screen.getByText(/친구방, 가족 여행방 · 총 2곳/)).toBeVisible();
  expect(screen.getByText(/비활성 · 발송 제외/)).toBeVisible();
  expect(api.sendItinerary).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: '2일차' }));
  expect(screen.queryByText(/청송양수홍보관/)).toBeNull();
  expect(await screen.findByText(/주왕산국립공원/)).toBeVisible();
  const send = screen.getByRole('button', { name: '지금 보내기' });
  await user.click(send);
  expect(api.sendItinerary).toHaveBeenCalledWith(
    'trip',
    expect.any(String),
    2,
    [family.id, friends.id],
    'b'.repeat(64),
  );
  expect(screen.getByRole('status')).toHaveTextContent(/2일차 전송 요청.*친구방, 가족 여행방/);
  await waitFor(() => expect(api.notifications).toHaveBeenCalledTimes(2));
  expect(screen.getByTestId('telegram-notification-history')).toBeVisible();
  await user.click(screen.getByRole('button', { name: '여행 전체' }));
  await screen.findByText(/청송양수홍보관/);
  await user.click(screen.getByTestId('telegram-send-itinerary'));
  expect(api.sendItinerary).toHaveBeenLastCalledWith(
    'trip',
    expect.any(String),
    undefined,
    [family.id, friends.id],
    'a'.repeat(64),
  );
  expect(api.sendItinerary.mock.calls[0]?.[1]).not.toEqual(api.sendItinerary.mock.calls[1]?.[1]);
});

it('서버가 수신자 변경을 알리면 목록만 갱신하고 사용자가 다시 누를 때 새 요청을 보낸다', async () => {
  const user = userEvent.setup();
  render(<TripTelegramTargets tripId="trip" />);
  await screen.findByText(/겨울 여행/);
  api.sendItinerary.mockRejectedValueOnce(
    new ApiError('TELEGRAM_TARGETS_CHANGED', '대상 변경', 409),
  );
  api.listTripTargets.mockResolvedValue([family, friends]);
  const send = screen.getByTestId('telegram-send-itinerary');
  await user.click(send);
  expect(await screen.findByRole('alert')).toHaveTextContent('받는 대화방이 바뀌어');
  expect(await screen.findByText(/가족 여행방, 친구방 · 총 2곳/)).toBeVisible();
  expect(api.sendItinerary).toHaveBeenCalledTimes(1);
  expect(api.sendItinerary).toHaveBeenCalledWith(
    'trip',
    expect.any(String),
    undefined,
    [family.id],
    'a'.repeat(64),
  );
  expect(api.listTripTargets).toHaveBeenCalledTimes(2);
  await user.click(send);
  expect(api.sendItinerary).toHaveBeenCalledTimes(2);
  expect(api.sendItinerary).toHaveBeenLastCalledWith(
    'trip',
    expect.any(String),
    undefined,
    [family.id, friends.id],
    'a'.repeat(64),
  );
  expect(api.sendItinerary.mock.calls[0]?.[1]).not.toEqual(api.sendItinerary.mock.calls[1]?.[1]);
});

it('일정 충돌 뒤 갱신된 메모를 다시 확인해야 새 본문을 요청한다', async () => {
  const user = userEvent.setup();
  render(<TripTelegramTargets tripId="trip" />);
  await screen.findByText(/겨울 여행/);
  api.sendItinerary.mockRejectedValueOnce(
    new ApiError('TELEGRAM_CONTENT_CHANGED', '일정 변경', 409),
  );
  api.previewItinerary.mockResolvedValueOnce({
    message: '편집자가 추가한 메모',
    content_digest: 'c'.repeat(64),
    day_indexes: [1, 2],
  });
  await user.click(screen.getByTestId('telegram-send-itinerary'));
  expect(await screen.findByText('편집자가 추가한 메모')).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent('일정이 바뀌어');
  expect(screen.queryByText(/겨울 여행/)).toBeNull();
  const send = screen.getByTestId('telegram-send-itinerary');
  expect(send).toBeDisabled();
  expect(api.sendItinerary).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole('checkbox', { name: '변경된 일정과 메모를 확인했습니다' }));
  expect(api.sendItinerary).toHaveBeenCalledTimes(1);
  await user.click(send);
  expect(api.sendItinerary).toHaveBeenLastCalledWith(
    'trip',
    expect.any(String),
    undefined,
    [family.id],
    'c'.repeat(64),
  );
  expect(api.sendItinerary.mock.calls[0]?.[1]).not.toEqual(api.sendItinerary.mock.calls[1]?.[1]);
});

it('새 일차 미리보기를 받지 못하면 이전 본문으로 보낼 수 없다', async () => {
  const user = userEvent.setup();
  render(<TripTelegramTargets tripId="trip" />);
  await screen.findByText(/겨울 여행/);
  api.previewItinerary.mockRejectedValueOnce(new Error());
  await user.click(screen.getByRole('button', { name: '2일차' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('미리보기');
  expect(screen.queryByText(/겨울 여행/)).toBeNull();
  expect(screen.getByTestId('telegram-send-itinerary')).toBeDisabled();
  expect(api.sendItinerary).not.toHaveBeenCalled();
});

it('같은 발송이 실패하면 요청 번호를 재사용한다', async () => {
  const user = userEvent.setup();
  api.sendItinerary.mockRejectedValueOnce(new Error());
  render(<TripTelegramTargets tripId="trip" />);
  await screen.findByText(/겨울 여행/);
  const send = screen.getByTestId('telegram-send-itinerary');
  await user.click(send);
  expect(await screen.findByRole('alert')).toHaveTextContent('전송 요청에 실패');
  await user.click(send);
  expect(api.sendItinerary).toHaveBeenCalledTimes(2);
  expect(api.sendItinerary.mock.calls[0]).toEqual(api.sendItinerary.mock.calls[1]);
});

it('선택만 하면 발송을 막고 연결 한도에는 비활성 대화방도 포함한다', async () => {
  const user = userEvent.setup();
  api.listTripTargets.mockResolvedValue([family, inactive]);
  render(<TripTelegramTargets tripId="trip" />);
  await screen.findByText(/겨울 여행/);
  const select = screen.getByTestId('trip-telegram-select');
  await user.selectOptions(select, friends.id);
  expect(screen.getByTestId('telegram-send-itinerary')).toBeDisabled();
  expect(api.linkTripTarget).not.toHaveBeenCalled();
  api.listTripTargets.mockResolvedValue([family, inactive, friends]);
  await user.click(screen.getByTestId('trip-telegram-link'));
  expect(api.linkTripTarget).toHaveBeenCalledWith('trip', friends.id);
  expect(await screen.findByText('최대 3개 연결됨')).toBeVisible();
  expect(select).toBeDisabled();
  expect(screen.getByTestId('trip-telegram-link')).toBeDisabled();
  expect(screen.queryByRole('button', { name: '새 대화방 연결' })).toBeNull();
  api.listTripTargets.mockResolvedValue([friends, inactive]);
  await user.click(screen.getByRole('button', { name: '가족 여행방 연결 해제' }));
  expect(api.unlinkTripTarget).toHaveBeenCalledWith('trip', family.id);
  expect(select).toBeEnabled();
  expect(api.sendItinerary).not.toHaveBeenCalled();
});

it('등록 후 여행 연결에 실패해도 같은 대화방을 다시 등록하지 않고 연결한다', async () => {
  const user = userEvent.setup();
  api.listTargets.mockResolvedValue([]);
  api.listTripTargets.mockResolvedValue([]);
  api.createTarget.mockResolvedValue(family);
  api.linkTripTarget.mockRejectedValueOnce(new Error());
  render(<TripTelegramTargets tripId="trip" />);
  const id = await screen.findByLabelText('채팅 ID');
  await user.type(id, '   ');
  expect(screen.getByRole('button', { name: '연결 확인' })).toBeDisabled();
  await user.type(id, '1 ');
  await user.type(screen.getByLabelText(/대화방 이름/), ' 가족 여행방 ');
  api.listTargets.mockResolvedValue([family]);
  await user.click(screen.getByRole('button', { name: '연결 확인' }));
  expect(api.createTarget).toHaveBeenCalledWith({
    telegram_chat_id: '1',
    telegram_label: '가족 여행방',
    is_default: false,
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('대화방은 등록됐습니다');
  await user.selectOptions(screen.getByTestId('trip-telegram-select'), family.id);
  api.listTripTargets.mockResolvedValue([family]);
  await user.click(screen.getByTestId('trip-telegram-link'));
  expect(api.createTarget).toHaveBeenCalledTimes(1);
  expect(api.linkTripTarget).toHaveBeenCalledTimes(2);
  expect(within(screen.getByTestId('trip-telegram-list')).getByText(/가족 여행방/)).toBeVisible();
  expect(api.sendItinerary).not.toHaveBeenCalled();
  expect(api.patchPreferences).not.toHaveBeenCalled();
});

it('계정 전체 동의를 명시하고 최신 설정의 일간 항목만 변경한다', async () => {
  const user = userEvent.setup();
  render(<TripTelegramTargets tripId="trip" />);
  const daily = await screen.findByRole('switch');
  expect(daily).toHaveAccessibleDescription(/계정 전체.*08:00/);
  expect(daily).not.toBeChecked();
  const latest = { ...prefs, weekly_day: 5, send_time: '09:30' };
  api.preferences.mockResolvedValue(latest);
  await user.click(daily);
  expect(api.patchPreferences).toHaveBeenCalledWith({ daily_enabled: true });
  expect(daily).toBeChecked();
  api.preferences.mockResolvedValue({ ...latest, daily_enabled: true });
  api.patchPreferences.mockRejectedValueOnce(new Error());
  await user.click(daily);
  expect(await screen.findByRole('alert')).toHaveTextContent('저장하지 못했습니다');
  expect(daily).toBeChecked();
  await user.click(daily);
  expect(api.patchPreferences).toHaveBeenLastCalledWith({ daily_enabled: false });
  expect(daily).not.toBeChecked();
});
