import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@pinvi/api-client';
import { beforeEach, expect, it, vi } from 'vitest';
import { TelegramTripTargets } from '../components/TelegramTripTargets';

const telegram = vi.hoisted(() => ({
  listTargets: vi.fn(),
  listTripTargets: vi.fn(),
  linkTripTarget: vi.fn(),
  unlinkTripTarget: vi.fn(),
}));
vi.mock('expo-router', async () => (await import('./backHarness')).routerStubs);
vi.mock('../lib/api', () => ({ api: { telegram } }));
const family = {
  id: 'a',
  telegram_label: '가족',
  telegram_chat_id: '123',
  is_enabled: true,
  last_verified_at: '2026-01-01',
};
const disabled = { ...family, id: 'b', telegram_label: '중지', is_enabled: false };
const unverified = { ...family, id: 'c', telegram_label: '미확인', last_verified_at: null };
const group = {
  ...family,
  id: 'd',
  telegram_label: null,
  title_snapshot: '동호회',
  telegram_message_thread_id: '12',
};
beforeEach(() => {
  vi.resetAllMocks();
  telegram.listTargets.mockResolvedValue([family, disabled, unverified, group]);
  telegram.listTripTargets.mockResolvedValue([]);
});
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const tree = (userId: string, tripId: string) => (
    <QueryClientProvider client={client}>
      <TelegramTripTargets userId={userId} tripId={tripId} />
    </QueryClientProvider>
  );
  const view = render(tree('user', 'trip'));
  return {
    invalidate,
    change: (userId: string, tripId: string) => view.rerender(tree(userId, tripId)),
  };
}
const press = (label: string) => fireEvent.click(screen.getByText(label));
it('검증된 활성 대화방만 제안하고 확인 후 해당 여행 캐시만 새로 읽는다', async () => {
  const { invalidate } = mount();
  await screen.findByText('가족 연결');
  expect(screen.queryByText('중지 연결')).toBeNull();
  expect(screen.queryByText('미확인 연결')).toBeNull();
  expect(screen.getByText('동호회 · 123 · 주제 12')).toBeTruthy();
  press('가족 연결');
  press('취소');
  expect(telegram.linkTripTarget).not.toHaveBeenCalled();
  press('가족 연결');
  telegram.listTripTargets.mockResolvedValue([family]);
  press('연결 확인');
  await screen.findByText('가족 연결 해제');
  expect(screen.queryByText('가족 연결')).toBeNull();
  expect(telegram.linkTripTarget).toHaveBeenCalledExactlyOnceWith('trip', 'a');
  expect(invalidate).toHaveBeenCalledExactlyOnceWith({
    queryKey: ['telegram', 'user', 'tripTargets', 'trip'],
    exact: true,
  });
  expect(telegram.listTripTargets).toHaveBeenCalledTimes(2);
});
it('비활성 대화방도 한도에 포함하며 여행에서만 해제할 수 있다', async () => {
  telegram.listTripTargets.mockResolvedValue([family, disabled, unverified]);
  const { invalidate } = mount();
  await screen.findByText(/여행당 최대 3개/);
  expect(screen.queryByText('동호회 연결')).toBeNull();
  press('중지 연결 해제');
  expect(telegram.unlinkTripTarget).not.toHaveBeenCalled();
  telegram.listTripTargets.mockResolvedValue([family, unverified]);
  press('연결 해제 확인');
  await screen.findByText('동호회 연결');
  expect(telegram.unlinkTripTarget).toHaveBeenCalledExactlyOnceWith('trip', 'b');
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: ['telegram', 'user', 'tripTargets', 'trip'],
    exact: true,
  });
});
it('동시에 연결 한도에 도달하면 오류와 서버 목록을 다시 표시한다', async () => {
  telegram.linkTripTarget.mockRejectedValueOnce(new ApiError('MAX_TARGETS_REACHED', '', 409));
  mount();
  await screen.findByText('가족 연결');
  press('가족 연결');
  press('연결 확인');
  await screen.findByText(/여행당 최대 3개/);
  expect(telegram.listTripTargets).toHaveBeenCalledTimes(2);
});
it('여행과 사용자 전환은 이전 연결 확인을 취소한다', async () => {
  const { change } = mount();
  await screen.findByText('가족 연결');
  press('가족 연결');
  change('user', 'other');
  await screen.findByText('가족 연결');
  expect(screen.queryByText('연결 확인')).toBeNull();
  press('가족 연결');
  change('next', 'other');
  await screen.findByText('가족 연결');
  expect(screen.queryByText('연결 확인')).toBeNull();
  expect(telegram.listTargets).toHaveBeenCalledTimes(3);
  expect(telegram.linkTripTarget).not.toHaveBeenCalled();
});
it('목록 로딩 실패 후 다시 시도한다', async () => {
  telegram.listTripTargets.mockRejectedValueOnce(new Error('offline'));
  mount();
  await screen.findByText('다시 시도');
  press('다시 시도');
  await waitFor(() => expect(screen.getByText('가족 연결')).toBeTruthy());
});
