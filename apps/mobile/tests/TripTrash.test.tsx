import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { queryKeys } from '@pinvi/api-client';
import { SnackbarHost } from '../components/SnackbarHost';
import TripTrashScreen from '../app/(app)/trips/trash';

const { trips, auth } = vi.hoisted(() => ({
  trips: { listPage: vi.fn(), restore: vi.fn() },
  auth: vi.fn(),
}));
vi.mock('../lib/api', () => ({ api: { trips } }));
vi.mock('../lib/auth', () => ({ useAuth: auth }));
vi.mock('expo-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
const first = {
  trip_id: 'one',
  title: '봄 여행',
  owner_user_id: 'me',
  can_restore: true,
  trash_expires_at: '2099-03-02T04:00:00Z',
};
const second = { ...first, trip_id: 'two', title: '겨울 여행' };
const page = { items: [first], has_more: true, cursor: 'next' };
const last = { items: [second], has_more: false, cursor: null };
const empty = { ...last, items: [] };
const user = (id: string) =>
  auth.mockReturnValue({ user: { user_id: id }, status: 'authenticated' });
function mount(client = new QueryClient()) {
  const view = () => (
    <QueryClientProvider client={client}>
      <TripTrashScreen />
      <SnackbarHost />
    </QueryClientProvider>
  );
  const result = render(view());
  return () => result.rerender(view());
}
function press(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}
beforeEach(() => {
  vi.resetAllMocks();
  user('me');
  trips.listPage.mockResolvedValue(page);
  trips.restore.mockResolvedValue({ ...first, status: 'draft' });
});

it('본인 휴지통을 20개씩 조회하고 이전 페이지로 돌아가며 반복 커서를 막는다', async () => {
  trips.listPage
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce({ ...last, has_more: true, cursor: 'next' });
  mount();
  await screen.findByText('봄 여행');
  expect(trips.listPage).toHaveBeenCalledWith({
    bucket: 'all',
    scope: 'owned',
    trashed: true,
    limit: 20,
    cursor: undefined,
  });
  expect(screen.getByText(/KST.*복원 가능/)).toBeTruthy();
  press('다음');
  await screen.findByText('겨울 여행');
  expect(trips.listPage).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'next' }));
  press('다음');
  expect(trips.listPage).toHaveBeenCalledTimes(2);
  press('이전');
  await screen.findByText('봄 여행');
  expect(trips.listPage).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: undefined }));
});

it('두 번째 페이지에서 복원하면 첫 페이지와 본인 관련 캐시만 갱신한다', async () => {
  const client = new QueryClient();
  const list = queryKeys.trips.list({ bucket: 'all' });
  const related = [
    [...list, 'me', 'owned', ''],
    [...list, 'me', 'all', '서울'],
    queryKeys.trips.detail('two'),
    ['personal-home', 'me'],
    ['telegram', 'me', 'ownedTrips'],
  ];
  const other = [...list, 'other', 'all', ''];
  for (const key of [...related, other]) client.setQueryData(key, 'cached');
  trips.listPage
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce(last)
    .mockResolvedValueOnce(empty);
  trips.restore.mockResolvedValue({ ...second, status: 'draft' });
  mount(client);
  await screen.findByText('봄 여행');
  press('다음');
  await screen.findByText('겨울 여행');
  press('겨울 여행 복원');
  await screen.findByText(/겨울 여행.*초안으로 복원했습니다/);
  await screen.findByText('휴지통에 여행이 없습니다.');
  expect(screen.getByText('1페이지')).toBeTruthy();
  expect(trips.restore).toHaveBeenCalledWith('two');
  expect(trips.listPage).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: undefined }));
  for (const key of related) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  expect(client.getQueryState(other)?.isInvalidated).toBe(false);
});

it('만료된 여행과 다른 소유자의 여행은 복원하지 않는다', async () => {
  trips.listPage.mockResolvedValue({
    ...page,
    items: [
      { ...first, can_restore: false },
      { ...second, owner_user_id: 'other' },
    ],
  });
  mount();
  await screen.findByText(/복원 불가/);
  expect(screen.queryByText('겨울 여행')).toBeNull();
  press('봄 여행 복원');
  expect(trips.restore).not.toHaveBeenCalled();
});

it('조회 실패는 빈 목록과 구분하고 같은 페이지를 재시도한다', async () => {
  trips.listPage.mockRejectedValueOnce(new Error('network'));
  mount();
  await screen.findByText('다시 시도');
  expect(screen.queryByText('휴지통에 여행이 없습니다.')).toBeNull();
  press('다시 시도');
  await screen.findByText('봄 여행');
});

it('복원 실패 후 항목을 유지하고 재시도에 성공하면 첫 페이지를 갱신한다', async () => {
  trips.restore.mockRejectedValueOnce(new Error('network'));
  mount();
  await screen.findByText('봄 여행');
  press('봄 여행 복원');
  await waitFor(() => expect(trips.restore).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByText('복원')).toBeTruthy());
  expect(trips.listPage).toHaveBeenCalledTimes(1);
  trips.listPage.mockResolvedValue(empty);
  press('봄 여행 복원');
  await screen.findByText('휴지통에 여행이 없습니다.');
  await screen.findByText(/초안으로 복원했습니다/);
  expect(trips.restore).toHaveBeenCalledTimes(2);
});

it('미인증 상태에서는 조회하지 않으며 계정 변경 시 커서와 이전 복원 결과를 격리한다', async () => {
  auth.mockReturnValue({ user: null, status: 'unauthenticated' });
  const client = new QueryClient();
  const rerender = mount(client);
  expect(trips.listPage).not.toHaveBeenCalled();
  user('me');
  trips.listPage.mockResolvedValueOnce(page).mockResolvedValueOnce(last).mockResolvedValue(empty);
  rerender();
  await screen.findByText('봄 여행');
  press('다음');
  await screen.findByText('겨울 여행');
  let finish!: () => void;
  trips.restore.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  press('겨울 여행 복원');
  await screen.findByText('복원 중…');
  press('겨울 여행 복원');
  press('이전');
  expect(trips.restore).toHaveBeenCalledTimes(1);
  expect(trips.listPage).toHaveBeenCalledTimes(2);
  user('other');
  rerender();
  expect(screen.queryByText('겨울 여행')).toBeNull();
  await screen.findByText('휴지통에 여행이 없습니다.');
  expect(trips.listPage).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: undefined }));
  finish();
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(screen.queryByText(/초안으로 복원했습니다/)).toBeNull();
  expect(trips.listPage).toHaveBeenCalledTimes(3);
});

it('이전 계정에서 늦게 도착한 첫 페이지가 현재 계정 목록을 덮지 않는다', async () => {
  const client = new QueryClient();
  let finish!: (data: typeof page) => void;
  trips.listPage
    .mockReturnValueOnce(
      new Promise<typeof page>((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce({ ...last, items: [{ ...second, owner_user_id: 'other' }] });
  const rerender = mount(client);
  await waitFor(() => expect(trips.listPage).toHaveBeenCalledTimes(1));
  user('other');
  rerender();
  await screen.findByText('겨울 여행');
  finish(page);
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(screen.queryByText('봄 여행')).toBeNull();
  expect(screen.getByText('겨울 여행')).toBeTruthy();
});

it('긴 제목 바로 다음에 복원 동작을 둔다', async () => {
  const title = '긴 제목 '.repeat(12).trim();
  trips.listPage.mockResolvedValue({ ...last, items: [{ ...first, title }] });
  mount();
  const name = await screen.findByText(title);
  expect(
    name.parentElement?.nextElementSibling?.contains(screen.getByLabelText(title + ' 복원')),
  ).toBe(true);
});
