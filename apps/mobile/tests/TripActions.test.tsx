import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ApiClient, poiApi } from '@pinvi/api-client';
import type { TripView } from '@pinvi/schemas';
import { TripActions } from '../components/TripActions';
import { tripAccess } from '../lib/invites';

const mock = vi.hoisted(() => ({ push: vi.fn(), copy: vi.fn(), fetcher: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => ({ push: mock.push }) }));
vi.mock('../lib/api', async () => {
  const { ApiClient, poiApi } = await import('@pinvi/api-client');
  const client = new ApiClient({ baseUrl: 'https://mock.invalid', fetcher: mock.fetcher });
  return { api: { trips: { copy: mock.copy }, pois: poiApi(client) } };
});

const view = {
  trip: { owner_user_id: 'owner' },
  companions: [
    { user_id: 'viewer', joined_at: '2026-01-01', role: 'viewer' },
    { user_id: 'editor', joined_at: '2026-01-01', role: 'editor' },
    { user_id: 'pending', joined_at: null, role: 'editor' },
  ],
} as TripView;

function mount(initial = 'owner') {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const tree = (userId: string, tripId = 'one/two') => (
    <QueryClientProvider client={client}>
      <TripActions tripId={tripId} userId={userId} access={tripAccess(view, userId)} />
    </QueryClientProvider>
  );
  const { rerender } = render(tree(initial));
  return { invalidate, change: (id: string, trip?: string) => rerender(tree(id, trip)) };
}
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const count = (value: number) => Response.json({ data: { count: value } });
beforeEach(() => vi.resetAllMocks());

it.each(['pending', 'stranger'])('%s 계정은 여행 복사와 유료 보강 모두 사용할 수 없다', (user) => {
  mount(user);
  expect(screen.queryByRole('button')).toBeNull();
});

it.each(['owner', 'viewer', 'editor'])(
  '%s 계정은 여행 전체를 한 번 복사하고 새 여행으로 이동한다',
  async (user) => {
    mock.copy.mockResolvedValue({ trip: { trip_id: 'new' } });
    const { invalidate } = mount(user);
    expect(!!screen.queryByText('장소 AI 일괄 보강')).toBe(user === 'owner');
    const copy = screen.getByText('여행 복사');
    fireEvent.click(copy);
    expect(mock.copy).not.toHaveBeenCalled();
    await press('취소');
    expect(mock.copy).not.toHaveBeenCalled();
    fireEvent.click(copy);
    const confirm = screen.getByText('복사하기');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(mock.push).toHaveBeenCalledExactlyOnceWith('/trips/new'));
    expect(mock.copy).toHaveBeenCalledExactlyOnceWith('one/two');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['trips', 'list', {}] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['personal-home', user] });
    expect(mock.fetcher).not.toHaveBeenCalled();
  },
);

it('복사가 실패하면 이동하거나 자동 재시도하지 않는다', async () => {
  mock.copy.mockRejectedValue(new Error('복사 실패'));
  mount();
  await press('여행 복사');
  await press('복사하기');
  await screen.findByText('복사 실패');
  expect(mock.push).not.toHaveBeenCalled();
  expect(mock.copy).toHaveBeenCalledOnce();
});

it('대상만 먼저 조회하고 유료 검색 상한을 확인한 뒤에만 표시한 건수를 전송한다', async () => {
  mock.fetcher.mockResolvedValueOnce(count(3)).mockResolvedValueOnce(count(2));
  mount();
  expect(mock.fetcher).not.toHaveBeenCalled();
  await press('장소 AI 일괄 보강');
  await screen.findByText(/보강 대상 3곳.*최대 6회의 유료 검색/);
  expect(screen.getByText(/개인 핀.*개별 보강/)).toBeTruthy();
  expect(mock.fetcher).toHaveBeenCalledExactlyOnceWith(
    'https://mock.invalid/trips/one%2Ftwo/pois/ai-backfill',
    expect.objectContaining({ method: 'POST', body: '{}' }),
  );
  const confirm = screen.getByText('보강 시작');
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await screen.findByText(/2곳을 대기열에 추가했습니다/);
  expect(mock.fetcher).toHaveBeenCalledTimes(2);
  expect(mock.fetcher.mock.calls[1]?.[1].body).toBe('{"maximum":3}');
  expect(screen.queryByText('보강 시작')).toBeNull();
  await press('확인');
  expect(mock.fetcher).toHaveBeenCalledTimes(2);
});

it('취소와 대상 없음은 유료 요청을 만들지 않는다', async () => {
  mock.fetcher.mockResolvedValueOnce(count(1)).mockResolvedValueOnce(count(0));
  mount();
  await press('장소 AI 일괄 보강');
  await press('취소');
  await press('장소 AI 일괄 보강');
  await screen.findByText('새로 검색할 장소가 없습니다.');
  expect(screen.queryByText('보강 시작')).toBeNull();
  await press('확인');
  expect(mock.fetcher.mock.calls.map((call) => call[1].body)).toEqual(['{}', '{}']);
});

it('권한을 잃거나 여행을 바꾸면 이전 유료 확인을 폐기한다', async () => {
  mock.fetcher.mockResolvedValueOnce(count(1)).mockResolvedValueOnce(count(2));
  const { change } = mount();
  await press('장소 AI 일괄 보강');
  await screen.findByText('보강 시작');
  change('viewer');
  expect(screen.queryByText('보강 시작')).toBeNull();
  change('owner');
  await press('장소 AI 일괄 보강');
  await screen.findByText('보강 시작');
  change('owner', 'new');
  expect(screen.queryByText('보강 시작')).toBeNull();
  expect(mock.fetcher).toHaveBeenCalledTimes(2);
});

it('건수 변경으로 접수가 거절되면 다시 조회해야 한다', async () => {
  mock.fetcher
    .mockResolvedValueOnce(count(2))
    .mockResolvedValueOnce(Response.json({ detail: '장소 수가 변경되었습니다.' }, { status: 409 }))
    .mockResolvedValueOnce(count(4));
  mount();
  await press('장소 AI 일괄 보강');
  await press('보강 시작');
  await screen.findByText(/장소 수가 변경되었습니다/);
  expect(screen.queryByText('보강 시작')).toBeNull();
  await press('장소 AI 일괄 보강');
  await screen.findByText(/최대 8회의 유료 검색/);
  expect(mock.fetcher.mock.calls.map((call) => call[1].body)).toEqual([
    '{}',
    '{"maximum":2}',
    '{}',
  ]);
});

it('잘못된 건수는 요청 전에 차단하고 응답의 음수도 거부한다', async () => {
  const pois = poiApi(new ApiClient({ baseUrl: 'https://mock.invalid', fetcher: mock.fetcher }));
  for (const invalid of [0, -1, 1.5]) expect(() => pois.aiBackfill('id', invalid)).toThrow();
  expect(mock.fetcher).not.toHaveBeenCalled();
  mock.fetcher.mockResolvedValueOnce(count(-1));
  await expect(pois.aiBackfill('id')).rejects.toThrow();
});

it('복사 응답이 계정 변경 뒤에 도착해도 이전 여행으로 이동하지 않는다', async () => {
  let resolve!: (result: unknown) => void;
  mock.copy.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const { change } = mount();
  await press('여행 복사');
  await press('복사하기');
  await waitFor(() => expect(mock.copy).toHaveBeenCalledOnce());
  change('viewer');
  await act(async () => {
    resolve({ trip: { trip_id: 'old' } });
  });
  expect(mock.push).not.toHaveBeenCalled();
});
