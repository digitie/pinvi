import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Alert } from 'react-native';
import { beforeEach, expect, it, vi } from 'vitest';
import TelegramSettingsScreen from '../app/(app)/settings/telegram';

const telegram = vi.hoisted(() => ({
  preferences: vi.fn(),
  patchPreferences: vi.fn(),
  listTargets: vi.fn(),
  listTripTargets: vi.fn(),
  setDefaultTarget: vi.fn(),
  deleteTarget: vi.fn(),
  notifications: vi.fn(),
  previewItinerary: vi.fn(),
}));
const listPage = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({ api: { telegram, trips: { listPage } } }));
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
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <TelegramSettingsScreen />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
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
  mount();
  press('일정 미리보기');
  await screen.findByText('제주');
  expect(listPage).toHaveBeenCalledWith(expect.objectContaining({ scope: 'owned' }));
  press('제주');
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
