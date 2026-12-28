import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import TripsScreen from '../app/(app)/trips/index';

const { listPage, push } = vi.hoisted(() => ({ listPage: vi.fn(), push: vi.fn() }));
vi.mock('../lib/api', () => ({ api: { trips: { listPage } } }));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: 'me' } }) }));
vi.mock('expo-router', () => ({ useRouter: () => ({ push }), useLocalSearchParams: () => ({}) }));
function trip(title: string, date: string | null, status = 'planned') {
  return { trip_id: title, title, start_date: date, end_date: date, status, owner_user_id: 'me' };
}
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TripsScreen />
    </QueryClientProvider>,
  );
}
function cards() {
  return screen
    .getAllByRole('button', { name: /여행 열기/ })
    .map((button) => button.getAttribute('aria-label')?.split(',')[0]);
}

beforeEach(() => {
  listPage.mockReset();
  push.mockReset();
});

it('초안을 일정에도 집계하고 예정은 빠른 순, 과거는 최근 순으로 표시한다', async () => {
  listPage.mockResolvedValue({
    items: [
      trip('미정', null, 'draft'),
      trip('부산 10', '2099-04-01'),
      trip('부산 2', '2099-04-01'),
      trip('서울', '2000-01-01', 'draft'),
      trip('경주', '2002-03-01'),
      trip('제주', '2099-01-01'),
    ],
  });
  mount();
  await screen.findByText('예정 4');
  expect(cards()).toEqual(['제주', '부산 2', '부산 10', '미정']);
  fireEvent.click(screen.getByText('과거 2'));
  expect(cards()).toEqual(['경주', '서울']);
  fireEvent.click(screen.getByText('초안 2'));
  expect(cards()).toEqual(['서울', '미정']);
  expect(listPage).toHaveBeenCalledTimes(1);
  expect(listPage).toHaveBeenCalledWith(expect.objectContaining({ bucket: 'all' }));
  fireEvent.click(screen.getByText('미정'));
  expect(push).toHaveBeenCalledWith('/trips/미정');
});

it('현재 탭이 비어도 다음 페이지 재시도가 가능하고 중복을 제거한다', async () => {
  const past = trip('서울', '2000-01-01');
  listPage
    .mockResolvedValueOnce({ items: [past], has_more: true, cursor: 'next' })
    .mockRejectedValueOnce(new Error('실패'))
    .mockResolvedValueOnce({
      items: [
        past,
        {
          ...trip('바다', null),
          owner_user_id: 'other',
          primary_region_code: '부산',
          description: '해변 산책',
        },
      ],
    });
  mount();
  fireEvent.click(await screen.findByText('더보기'));
  fireEvent.click(await screen.findByText('더보기 다시 시도'));
  await screen.findByText('바다');
  expect(screen.getByText('과거 1')).toBeTruthy();
  expect(screen.getByText('동행')).toBeTruthy();
  expect(screen.getByText('부산')).toBeTruthy();
  expect(screen.getByText('해변 산책')).toBeTruthy();
  expect(listPage).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'next' }));
});

it('검색과 새로고침에 선택한 범위를 유지하고 닫으면 검색어를 지운다', async () => {
  listPage.mockResolvedValue({ items: [] });
  mount();
  await screen.findByText('예정 0');
  fireEvent.click(screen.getByText('동행 여행'));
  fireEvent.click(screen.getByLabelText('여행 검색'));
  fireEvent.change(screen.getByLabelText('여행 검색어'), { target: { value: ' 부산 ' } });
  await screen.findByText('검색 결과가 없습니다');
  const filtered = expect.objectContaining({ scope: 'joined', q: '부산' });
  expect(listPage).toHaveBeenLastCalledWith(filtered);
  const calls = listPage.mock.calls.length;
  fireEvent.click(screen.getByLabelText('새로고침'));
  await waitFor(() => expect(listPage).toHaveBeenCalledTimes(calls + 1));
  expect(listPage).toHaveBeenLastCalledWith(filtered);
  fireEvent.click(screen.getByLabelText('검색 닫기'));
  await waitFor(() =>
    expect(listPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: 'joined', q: undefined }),
    ),
  );
});

it('시작일이 지나도 오늘 끝나는 여행은 예정에 남긴다', async () => {
  const now = new Date();
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
  listPage.mockResolvedValue({
    items: [{ ...trip('진행 중인 여행', '2000-01-01', 'in_progress'), end_date: today }],
  });
  mount();
  await screen.findByText('예정 1');
  expect(cards()).toEqual(['진행 중인 여행']);
  expect(screen.getByText('과거 0')).toBeTruthy();
});

it('제목과 세 개수는 한 행에, 검색·새로고침·새 여행은 다음 행에 표시한다', async () => {
  listPage.mockResolvedValue({
    items: Array.from({ length: 100 }, (_, i) => trip(String(i), null, 'draft')),
  });
  mount();
  await screen.findByText('예정 100');
  const summary = screen.getByTestId('trip-summary');
  const actions = screen.getByTestId('trip-actions');
  expect(summary.nextElementSibling).toBe(actions);
  for (const label of ['여행', '예정 100', '과거 0', '초안 100']) {
    expect(summary.contains(screen.getByText(label))).toBe(true);
  }
  for (const label of ['여행 검색', '새로고침', '+ 새 여행']) {
    expect(actions.contains(screen.getByRole('button', { name: label }))).toBe(true);
  }
  fireEvent.click(screen.getByText('+ 새 여행'));
  expect(push).toHaveBeenCalledWith('/trips/new');
});

vi.mock('../components/VWorldMap', () => ({ VWorldMapView: () => null }));
