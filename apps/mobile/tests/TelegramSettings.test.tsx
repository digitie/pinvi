import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Alert } from 'react-native';
import { ApiError } from '@pinvi/api-client';
import { beforeEach, expect, it, vi } from 'vitest';
import TelegramSettingsScreen from '../app/(app)/settings/telegram';

const telegram = vi.hoisted(() => ({
  preferences: vi.fn(),
  testTarget: vi.fn(),
  sendItinerary: vi.fn(),
  patchPreferences: vi.fn(),
  listTargets: vi.fn(),
  listTripTargets: vi.fn(),
  setDefaultTarget: vi.fn(),
  deleteTarget: vi.fn(),
  notifications: vi.fn(),
  previewItinerary: vi.fn(),
}));
const session = vi.hoisted(() => ({ userId: 'first' as string | null, focused: true }));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ user: session.userId ? { user_id: session.userId } : null }),
}));
vi.mock('../lib/accountWeb', () => ({ accountWebOrigin: () => 'https://web.example' }));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,
  useIsFocused: () => session.focused,
}));
const get = vi.hoisted(() => vi.fn());
const listPage = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({ api: { telegram, trips: { listPage, get } } }));
const prefs = {
  daily_enabled: false,
  weather_enabled: false,
  weekly_enabled: false,
  send_time: '09:00',
  weekly_day: 0,
  weekly_target_id: null,
};
const target = {
  id: 'a',
  telegram_label: '가족',
  telegram_chat_id: '123',
  is_enabled: true,
  last_verified_at: '2026-01-01',
};
function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const tree = () => (
    <QueryClientProvider client={client}>
      <TelegramSettingsScreen />
    </QueryClientProvider>
  );
  const view = render(tree());
  return { client, refresh: () => view.rerender(tree()) };
}
beforeEach(() => {
  vi.resetAllMocks();
  session.userId = 'first';
  session.focused = true;
  telegram.preferences.mockResolvedValue(prefs);
  telegram.patchPreferences.mockImplementation(async (changes) => ({ ...prefs, ...changes }));
  telegram.listTripTargets.mockResolvedValue([
    target,
    { ...target, id: 'b', is_enabled: false },
    { ...target, id: 'c', last_verified_at: null },
  ]);
  telegram.listTargets.mockResolvedValue([
    target,
    { ...target, id: 'b', telegram_label: '미확인', last_verified_at: null },
  ]);
  listPage.mockResolvedValue({ items: [{ trip_id: 'trip', title: '제주' }], has_more: false });
});
const press = (label: string) => fireEvent.click(screen.getByText(label));
it('기본값이 켜진 시스템 알림 중 변경한 항목만 저장한다', async () => {
  mount();
  await screen.findByText('새 여행 생성');
  press('동행 초대');
  press('동행 초대');
  press('새 여행 생성');
  press('알림 설정 저장');
  await screen.findByText('알림 설정을 저장했습니다.');
  expect(telegram.patchPreferences).toHaveBeenCalledWith({ trip_created_enabled: false });
  expect(telegram.preferences).toHaveBeenCalledTimes(2);
});
it('주간 요약을 켜려면 검증된 대상과 올바른 시각이 필요하다', async () => {
  mount();
  await screen.findByText('주간 여행 요약');
  press('주간 여행 요약');
  press('알림 설정 저장');
  expect(telegram.patchPreferences).not.toHaveBeenCalled();
  expect(screen.queryByText('미확인 · 123')).toBeNull();
  press('가족 · 123');
  press('일요일');
  const time = screen.getByLabelText('발송 시각 (KST)');
  fireEvent.change(time, { target: { value: '24:01' } });
  press('알림 설정 저장');
  expect(telegram.patchPreferences).not.toHaveBeenCalled();
  fireEvent.change(time, { target: { value: '18:30' } });
  press('알림 설정 저장');
  await screen.findByText('알림 설정을 저장했습니다.');
  expect(telegram.patchPreferences).toHaveBeenCalledWith({
    weekly_enabled: true,
    weekly_target_id: 'a',
    weekly_day: 6,
    send_time: '18:30',
  });
});
it('기본 대화방 변경은 확인 후에만 실행한다', async () => {
  const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
  mount();
  await screen.findByText('기본으로 지정');
  press('기본으로 지정');
  expect(telegram.setDefaultTarget).not.toHaveBeenCalled();
  alert.mock.calls[0]?.[2]?.[1]?.onPress?.();
  await waitFor(() => expect(telegram.setDefaultTarget).toHaveBeenCalledWith('a'));
  alert.mockRestore();
});
it('연결 해제 후 대화방 목록과 주간 요약 설정을 함께 갱신한다', async () => {
  const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
  try {
    telegram.listTargets.mockResolvedValueOnce([target]).mockResolvedValue([]);
    telegram.preferences.mockResolvedValueOnce({
      ...prefs,
      weekly_enabled: true,
      weekly_target_id: target.id,
    });
    mount();
    await screen.findByText('가족 · 123');
    press('삭제');
    alert.mock.calls[0]?.[2]?.[1]?.onPress?.();
    await screen.findByText('연결된 대상이 없습니다');
    expect(telegram.deleteTarget).toHaveBeenCalledWith(target.id);
    expect(telegram.preferences).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(screen.queryByText('저장된 대상을 목록에서 확인할 수 없습니다.')).toBeNull(),
    );
  } finally {
    alert.mockRestore();
  }
});
async function openPreview() {
  const view = mount();
  press('일정 미리보기');
  await screen.findByText('제주');
  expect(listPage).toHaveBeenCalledWith(expect.objectContaining({ scope: 'owned' }));
  press('제주');
  return view;
}
it('전체와 일차 본문을 분리하고 선택이 바뀌면 진행 중인 조회를 취소한다', async () => {
  telegram.previewItinerary.mockResolvedValue({ message: '전체 본문', day_indexes: [1, 3] });
  await openPreview();
  await screen.findByText('전체 본문');
  await screen.findByText('수신 대상 1곳 · 가족');
  telegram.previewItinerary
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce({ message: '셋째 날', day_indexes: [1, 3] });
  press('1일차');
  expect(screen.queryByText('전체 본문')).toBeNull();
  press('3일차');
  await screen.findByText('셋째 날');
  expect(telegram.previewItinerary.mock.calls[1]?.[2].signal.aborted).toBe(true);
  expect(telegram.previewItinerary).toHaveBeenLastCalledWith('trip', 3, expect.anything());
  expect(screen.queryByText('지금 보내기')).toBeNull();
});
it('조회 실패 후 재시도하고 빈 일정 본문은 숨긴다', async () => {
  telegram.previewItinerary
    .mockRejectedValueOnce(new Error('오류'))
    .mockResolvedValueOnce({ message: '빈 본문', day_indexes: [] });
  await openPreview();
  await screen.findByText('다시 시도');
  press('다시 시도');
  await screen.findByText('보낼 일정이 없습니다.');
  expect(screen.queryByText('빈 본문')).toBeNull();
  expect(get).not.toHaveBeenCalled();
});
it('발송 결과에 대상과 상태를 표시한다', async () => {
  telegram.notifications.mockResolvedValue([
    {
      id: 'n',
      category: 'daily_brief',
      created_at: '2026-10-01T01:00:00Z',
      deliveries: [
        { id: 'd', target_id: 'a', status: 'sent', sent_chunks: 1, total_chunks: 1, attempts: 1 },
      ],
    },
  ]);
  mount();
  press('발송 결과');
  await screen.findByText('가족 · 전송 완료');
});

it('주간 대상 조회가 실패해도 기존 주간 설정을 변경하지 않는다', async () => {
  telegram.preferences.mockResolvedValue({ ...prefs, weekly_enabled: true, weekly_target_id: 'a' });
  telegram.listTargets.mockRejectedValue(new Error('조회 실패'));
  mount();
  await screen.findByText('저장된 대상을 목록에서 확인할 수 없습니다.');
  press('일간 브리프');
  press('알림 설정 저장');
  await screen.findByText('알림 설정을 저장했습니다.');
  expect(telegram.patchPreferences).toHaveBeenCalledWith({ daily_enabled: true });
});
it('여행을 변경할 때 이전 일차 선택과 본문을 초기화한다', async () => {
  listPage.mockResolvedValue({
    items: [
      { trip_id: 'trip', title: '제주' },
      { trip_id: 'second', title: '부산' },
    ],
    has_more: false,
  });
  telegram.previewItinerary
    .mockResolvedValueOnce({ message: '제주 전체', day_indexes: [2] })
    .mockResolvedValueOnce({ message: '제주 이틀째', day_indexes: [2] })
    .mockResolvedValueOnce({ message: '부산 전체', day_indexes: [1] });
  await openPreview();
  await screen.findByText('제주 전체');
  press('2일차');
  await screen.findByText('제주 이틀째');
  press('다른 여행 선택');
  press('부산');
  await screen.findByText('부산 전체');
  expect(screen.queryByText('제주 이틀째')).toBeNull();
  expect(screen.queryByText('2일차')).toBeNull();
  expect(telegram.previewItinerary).toHaveBeenLastCalledWith(
    'second',
    undefined,
    expect.anything(),
  );
});

function delayed<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

it('로그아웃 뒤 도착한 저장 응답은 비운 캐시에 설정을 다시 만들지 않는다', async () => {
  const save = delayed<typeof prefs>();
  telegram.patchPreferences.mockReturnValueOnce(save.promise);
  const { client, refresh } = mount();
  await screen.findByText('일간 브리프');
  press('일간 브리프');
  press('알림 설정 저장');
  await waitFor(() => expect(telegram.patchPreferences).toHaveBeenCalledOnce());
  session.userId = null;
  client.clear();
  refresh();
  await act(async () => {
    save.resolve({ ...prefs, send_time: '23:59' });
  });
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  expect(screen.queryByText('일간 브리프')).toBeNull();
  expect(telegram.preferences).toHaveBeenCalledOnce();
});

it('계정 전환 후 이전 저장과 대화방 조회가 늦게 끝나도 새 계정에 섞이지 않는다', async () => {
  const save = delayed<typeof prefs>();
  const rooms = delayed<(typeof target)[]>();
  telegram.patchPreferences.mockReturnValueOnce(save.promise);
  telegram.listTargets.mockReturnValueOnce(rooms.promise).mockResolvedValue([]);
  const { client, refresh } = mount();
  await screen.findByText('일간 브리프');
  press('일간 브리프');
  press('알림 설정 저장');
  await waitFor(() => expect(telegram.patchPreferences).toHaveBeenCalledOnce());
  const next = { ...prefs, send_time: '12:34' };
  telegram.preferences.mockResolvedValue(next);
  session.userId = 'second';
  refresh();
  expect(screen.queryByDisplayValue('09:00')).toBeNull();
  await screen.findByDisplayValue('12:34');
  await screen.findByText('연결된 대상이 없습니다');
  await act(async () => {
    save.resolve({ ...prefs, send_time: '23:59' });
    rooms.resolve([target]);
  });
  expect(client.getQueryData(['telegram', 'second', 'settings', 'preferences'])).toEqual(next);
  expect(client.getQueryData(['telegram', 'second', 'settings', 'targets'])).toEqual([]);
  expect(telegram.preferences).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('가족')).toBeNull();
  expect(screen.queryByText('알림 설정을 저장했습니다.')).toBeNull();
});

it('전체가 너무 길면 여행 상세의 실제 일차로 개별 미리보기를 연다', async () => {
  telegram.previewItinerary
    .mockRejectedValueOnce(
      Object.assign(new Error('길이 초과'), { code: 'TELEGRAM_MESSAGE_TOO_LARGE' }),
    )
    .mockResolvedValueOnce({ message: '셋째 날', day_indexes: [1, 3] });
  get.mockResolvedValue({ days: [{ day_index: 1 }, { day_index: 3 }] });
  await openPreview();
  await screen.findByText('3일차');
  expect(get).toHaveBeenCalledWith('trip');
  expect(screen.queryByText('2일차')).toBeNull();
  press('3일차');
  await screen.findByText('셋째 날');
  expect(telegram.previewItinerary).toHaveBeenLastCalledWith('trip', 3, expect.anything());
  expect(get).toHaveBeenCalledOnce();
});

it('발송 대기 중 화면을 떠나면 주기 조회를 멈추고 복귀하면 다시 조회한다', async () => {
  telegram.notifications.mockResolvedValue([
    {
      id: 'n',
      category: 'itinerary',
      created_at: '2026-10-01T01:00:00Z',
      deliveries: [
        {
          id: 'd',
          target_id: 'a',
          status: 'pending',
          sent_chunks: 0,
          total_chunks: 1,
          attempts: 0,
        },
      ],
    },
  ]);
  const { refresh } = mount();
  await screen.findByText('가족');
  vi.useFakeTimers();
  try {
    press('발송 결과');
    await act(() => vi.advanceTimersByTimeAsync(50));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(telegram.notifications).toHaveBeenCalledTimes(2);
    session.focused = false;
    refresh();
    await act(() => vi.advanceTimersByTimeAsync(15000));
    expect(telegram.notifications).toHaveBeenCalledTimes(2);
    session.focused = true;
    refresh();
    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(telegram.notifications).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});

it('여행과 수신 대상, 미리보기, 발송 내역은 사용자별로 조회하고 이전 미리보기를 취소한다', async () => {
  const old = delayed<{ message: string; day_indexes: number[] }>();
  telegram.previewItinerary.mockReturnValueOnce(old.promise);
  telegram.notifications.mockResolvedValue([]);
  const { client, refresh } = mount();
  press('발송 결과');
  await screen.findByText('발송 내역이 없습니다.');
  press('일정 미리보기');
  await screen.findByText('제주');
  press('제주');
  await screen.findByText('수신 대상 1곳 · 가족');
  const keys = client
    .getQueryCache()
    .getAll()
    .map((query) => query.queryKey);
  expect(keys).toEqual(
    expect.arrayContaining([
      ['telegram', 'first', 'notifications'],
      ['telegram', 'first', 'ownedTrips'],
      ['telegram', 'first', 'tripTargets', 'trip'],
      ['telegram', 'first', 'preview', 'trip', undefined],
    ]),
  );
  session.userId = 'second';
  listPage.mockResolvedValue({ items: [], has_more: false });
  refresh();
  expect(telegram.previewItinerary.mock.calls[0]?.[2].signal.aborted).toBe(true);
  press('일정 미리보기');
  expect(screen.queryByText('제주')).toBeNull();
  await screen.findByText('내가 만든 여행이 없습니다.');
  await act(async () => {
    old.resolve({ message: '이전 계정 일정', day_indexes: [1] });
  });
  expect(screen.queryByText('이전 계정 일정')).toBeNull();
  expect(screen.queryByText('수신 대상 1곳 · 가족')).toBeNull();
});
const nextId = vi.hoisted(() => vi.fn(() => 'test-id'));
vi.mock('expo', () => ({ uuid: { v4: nextId } }));
it('확인한 본문과 수신자에 한해서 전송한다', async () => {
  telegram.previewItinerary.mockResolvedValue({
    message: '본문',
    day_indexes: [1],
    content_digest: 'digest',
  });
  await openPreview();
  fireEvent.click(await screen.findByText('일정 보내기'));
  expect(telegram.sendItinerary).not.toHaveBeenCalled();
  press('전송 확인');
  await waitFor(() =>
    expect(telegram.sendItinerary).toHaveBeenCalledWith(
      'trip',
      'test-id',
      undefined,
      ['a'],
      'digest',
    ),
  );
});

const preview = { message: '기존 본문', day_indexes: [1], content_digest: 'old' };
async function sendPreview() {
  fireEvent.click(await screen.findByText('일정 보내기'));
  press('전송 확인');
}
async function reopen() {
  press('알림 설정');
  press('일정 미리보기');
  fireEvent.click(await screen.findByText('제주'));
  await screen.findByText('기존 본문');
}

it('진행 중인 발송과 접수 결과를 일차·탭 전환 뒤에도 유지한다', async () => {
  const result = delayed<void>();
  telegram.previewItinerary.mockResolvedValue(preview);
  telegram.sendItinerary.mockReturnValueOnce(result.promise);
  await openPreview();
  await sendPreview();
  await screen.findByText('전송 요청 중…');
  press('1일차');
  await screen.findByText('일정 보내기');
  press('여행 전체');
  await screen.findByText('전송 요청 중…');
  await reopen();
  await screen.findByText('전송 요청 중…');
  expect(screen.queryByText('일정 보내기')).toBeNull();
  await act(async () => result.resolve());
  await screen.findByText(/전송 요청을 접수했습니다/);
  await reopen();
  await screen.findByText(/전송 요청을 접수했습니다/);
  expect(telegram.sendItinerary).toHaveBeenCalledTimes(1);
});

it('응답이 유실되면 탭 재진입 후에도 같은 발송 ID만 재시도한다', async () => {
  nextId.mockReturnValueOnce('first-id').mockReturnValueOnce('unexpected');
  telegram.previewItinerary.mockResolvedValue(preview);
  telegram.sendItinerary.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({});
  await openPreview();
  await sendPreview();
  await screen.findByText(/발송 결과를 먼저/);
  await reopen();
  await screen.findByText(/발송 결과를 먼저/);
  await sendPreview();
  await screen.findByText(/전송 요청을 접수했습니다/);
  expect(nextId).toHaveBeenCalledTimes(1);
  expect(telegram.sendItinerary.mock.calls).toEqual(
    Array(2).fill(['trip', 'first-id', undefined, ['a'], 'old']),
  );
});

it('본문 충돌 시 현재 일차만 다시 읽고 새 본문 확인과 새 ID를 요구한다', async () => {
  nextId.mockReturnValueOnce('first-id').mockReturnValueOnce('new-id');
  telegram.previewItinerary.mockResolvedValue(preview);
  telegram.sendItinerary
    .mockRejectedValueOnce(new ApiError('TELEGRAM_CONTENT_CHANGED', 'changed', 409))
    .mockResolvedValueOnce({});
  await openPreview();
  fireEvent.click(await screen.findByText('1일차'));
  await screen.findByText('일정 보내기');
  telegram.previewItinerary.mockResolvedValue({
    ...preview,
    message: '변경된 본문',
    content_digest: 'new',
  });
  await sendPreview();
  await screen.findByText('변경된 본문');
  await screen.findByText(/일정이 바뀌어/);
  expect(telegram.previewItinerary).toHaveBeenLastCalledWith('trip', 1, expect.anything());
  expect(screen.queryByText('전송 확인')).toBeNull();
  expect(telegram.sendItinerary).toHaveBeenCalledTimes(1);
  await sendPreview();
  await screen.findByText(/전송 요청을 접수했습니다/);
  expect(telegram.sendItinerary).toHaveBeenLastCalledWith('trip', 'new-id', 1, ['a'], 'new');
});

it('대화방 충돌 시 새 수신자 목록으로 교체하고 다시 확인해야 한다', async () => {
  nextId.mockReturnValueOnce('first-id').mockReturnValueOnce('new-id');
  telegram.previewItinerary.mockResolvedValue(preview);
  telegram.sendItinerary
    .mockRejectedValueOnce(new ApiError('TELEGRAM_TARGETS_CHANGED', 'changed', 409))
    .mockResolvedValueOnce({});
  await openPreview();
  fireEvent.click(await screen.findByText('일정 보내기'));
  telegram.listTripTargets.mockResolvedValue([{ ...target, id: 'd', telegram_label: '새 대화방' }]);
  press('전송 확인');
  await screen.findByText('수신 대상 1곳 · 새 대화방');
  await screen.findByText(/받는 대화방이 바뀌어/);
  expect(screen.queryByText('전송 확인')).toBeNull();
  expect(telegram.sendItinerary).toHaveBeenCalledTimes(1);
  await sendPreview();
  await screen.findByText(/전송 요청을 접수했습니다/);
  expect(telegram.sendItinerary).toHaveBeenLastCalledWith(
    'trip',
    'new-id',
    undefined,
    ['d'],
    'old',
  );
});

it('수신자가 바뀐 뒤 도착한 접수 응답은 원래 수신자에만 반영한다', async () => {
  const result = delayed<void>();
  telegram.previewItinerary.mockResolvedValue(preview);
  telegram.sendItinerary.mockReturnValueOnce(result.promise);
  const { client } = await openPreview();
  await sendPreview();
  await screen.findByText('전송 요청 중…');
  const key = ['telegram', 'first', 'tripTargets', 'trip'];
  act(() => {
    client.setQueryData(key, [{ ...target, id: 'd', telegram_label: '다른 방' }]);
  });
  await screen.findByText('수신 대상 1곳 · 다른 방');
  await act(async () => {
    result.resolve();
    await result.promise;
  });
  await screen.findByText('일정 보내기');
  expect(screen.queryByText(/전송 요청을 접수했습니다/)).toBeNull();
  act(() => {
    client.setQueryData(key, [target]);
  });
  await screen.findByText(/전송 요청을 접수했습니다/);
  expect(telegram.sendItinerary).toHaveBeenCalledOnce();
});

it('발송 중 로그아웃하면 늦은 응답이 계정 캐시를 다시 생성하지 않는다', async () => {
  const result = delayed<void>();
  telegram.previewItinerary.mockResolvedValue(preview);
  telegram.sendItinerary.mockReturnValueOnce(result.promise);
  const { client, refresh } = await openPreview();
  await sendPreview();
  await screen.findByText('전송 요청 중…');
  session.userId = null;
  client.clear();
  refresh();
  await act(async () => {
    result.resolve();
    await result.promise;
  });
  expect(client.getQueryCache().getAll()).toHaveLength(0);
});

it('연결 전에는 등록 양식을 기본 알림보다 먼저 표시한다', async () => {
  telegram.listTargets.mockResolvedValue([]);
  mount();
  const form = await screen.findByLabelText('Chat ID');
  const preferences = await screen.findByText('기본 알림');
  expect(form.compareDocumentPosition(preferences) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
it('연결된 대화방이 있으면 추가 연결을 눌러 양식을 연다', async () => {
  mount();
  await screen.findByText('새 대화방 연결');
  expect(screen.queryByLabelText('Chat ID')).toBeNull();
  press('새 대화방 연결');
  expect(screen.getByLabelText('Chat ID')).toBeTruthy();
});

it('대화방 번호를 가리고 테스트 전송 전에 대상을 확인한다', async () => {
  const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
  try {
    telegram.listTargets.mockResolvedValue([{ ...target, telegram_chat_id: '-100987654321' }]);
    mount();
    await screen.findByText('•••• 4321');
    expect(screen.queryByText('-100987654321')).toBeNull();
    press('Chat ID 보기');
    expect(screen.getByText('-100987654321')).toBeTruthy();
    press('Chat ID 숨기기');
    press('테스트 전송');
    expect(alert.mock.calls.at(-1)?.[1]).toBe('가족 · •••• 4321');
    expect(telegram.testTarget).not.toHaveBeenCalled();
  } finally {
    alert.mockRestore();
  }
});
