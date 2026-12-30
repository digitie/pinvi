import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import TripsScreen from '../app/(app)/trips/index';

vi.mock('lucide-react-native', () =>
  Object.fromEntries(
    [
      'ChevronDown',
      'Plus',
      'Check',
      'SlidersHorizontal',
      'Search',
      'X',
      'Trash2',
      'RefreshCw',
      'Map',
      'CalendarDays',
      'ChevronRight',
      'MapPin',
      'LayoutDashboard',
      'LogOut',
      'Paperclip',
      'Send',
      'UserRound',
    ].map((name) => [name, () => <span data-icon={name} />]),
  ),
);
const { get, focus } = vi.hoisted(() => ({ get: vi.fn(), focus: { active: true } }));
vi.mock('../lib/vworldToken', () => ({ useVWorldToken: () => ({ data: { api_key: 'mock' } }) }));
const { listPage, push } = vi.hoisted(() => ({ listPage: vi.fn(), push: vi.fn() }));
vi.mock('../lib/api', () => ({ api: { trips: { listPage, get } } }));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: 'me' } }) }));
vi.mock('expo-router', () => ({
  useIsFocused: () => focus.active,
  useRouter: () => ({ push }),
  useLocalSearchParams: () => ({}),
}));
function trip(title: string, date: string | null, status = 'planned') {
  return { trip_id: title, title, start_date: date, end_date: date, status, owner_user_id: 'me' };
}
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={client}>
      <TripsScreen />
    </QueryClientProvider>
  );
  const view = render(tree());
  return () => view.rerender(tree());
}
function cards() {
  return screen
    .getAllByRole('button', { name: /여행 열기/ })
    .map((button) => button.getAttribute('aria-label')?.split(',')[0]);
}

beforeEach(() => {
  listPage.mockReset();
  get.mockReset().mockResolvedValue({ trip: trip('기본', null), days: [] });
  focus.active = true;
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
  await screen.findByText(/^예정 4 ·/);
  expect(cards()).toEqual(['제주', '부산 2', '부산 10', '미정']);
  fireEvent.click(screen.getByLabelText('초안'));
  expect(cards()).toEqual(['서울', '미정']);
  fireEvent.click(screen.getByText('과거'));
  expect(cards()).toEqual(['경주', '서울']);
  fireEvent.click(screen.getByLabelText('여행 목록 더보기'));
  fireEvent.click(screen.getByLabelText('초안만 보기 (2)'));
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
  expect(screen.getByText(/· 과거 1 ·/)).toBeTruthy();
  expect(screen.getByText('동행')).toBeTruthy();
  expect(screen.getByText('부산')).toBeTruthy();
  expect(screen.getByText('해변 산책')).toBeTruthy();
  expect(listPage).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'next' }));
});

it('검색과 새로고침에 선택한 범위를 유지하고 닫으면 검색어를 지운다', async () => {
  listPage.mockResolvedValue({ items: [] });
  mount();
  await screen.findByText(/^예정 0 ·/);
  fireEvent.click(screen.getByText('전체 여행'));
  fireEvent.click(screen.getByText('동행 여행'));
  fireEvent.click(screen.getByLabelText('여행 검색'));
  fireEvent.change(screen.getByLabelText('여행 검색어'), { target: { value: ' 부산 ' } });
  await screen.findByText('검색 결과가 없습니다');
  const filtered = expect.objectContaining({ scope: 'joined', q: '부산' });
  expect(listPage).toHaveBeenLastCalledWith(filtered);
  const calls = listPage.mock.calls.length;
  fireEvent.click(screen.getByLabelText('여행 목록 더보기'));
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
  await screen.findByText(/^예정 1 ·/);
  expect(cards()).toEqual(['진행 중인 여행']);
  expect(screen.getByText(/· 과거 0 ·/)).toBeTruthy();
});

it('제목과 집계 아래 검색·더보기를 두고 새 여행은 분리한다', async () => {
  listPage.mockResolvedValue({
    items: Array.from({ length: 100 }, (_, i) => trip(String(i), null, 'draft')),
  });
  mount();
  await screen.findByText(/^예정 100 ·/);
  const summary = screen.getByTestId('trip-summary');
  const actions = screen.getByTestId('trip-actions');
  expect(summary.contains(actions)).toBe(false);
  expect(summary.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  for (const label of ['여행', '예정 100 · 과거 0 · 초안 100']) {
    expect(summary.contains(screen.getByText(label))).toBe(true);
  }
  const buttons = Array.from(actions.querySelectorAll<HTMLElement>('[role="button"]'));
  expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
    '여행 검색',
    '여행 목록 더보기',
  ]);
  expect(
    buttons.map((button) => button.querySelector('[data-icon]')?.getAttribute('data-icon')),
  ).toEqual(['Search', 'SlidersHorizontal']);
  for (const button of buttons) expect(button.style.height).toBe('48px');
  for (const button of buttons.slice(1)) expect(button.style.width).toBe('48px');
  expect(screen.queryByText(/초안도 종료일에/)).toBeNull();
  fireEvent.click(screen.getByLabelText('여행 목록 더보기'));
  fireEvent.click(screen.getByLabelText('여행 휴지통'));
  expect(push).toHaveBeenCalledWith('/trips/trash');
  expect(summary.contains(screen.getByLabelText('새 여행'))).toBe(false);
  fireEvent.click(screen.getByLabelText('새 여행'));
  expect(push).toHaveBeenCalledWith('/trips/new');
});

vi.mock('../lib/useMapStyle', () => ({ useMapStyle: () => ({ mapType: 'midnight' }) }));
vi.mock('../components/VWorldMap', () => ({
  VWorldMapView: ({ mapType }: { mapType: string }) => (
    <div data-testid="native-map" data-style={mapType} />
  ),
}));

it('지도는 요청 시에만 열고 화면 포커스를 잃으면 해제하며 복귀 후 탭을 유지한다', async () => {
  const item = trip('경주', '2002-03-01');
  listPage.mockResolvedValue({ items: [item] });
  get.mockResolvedValue({
    trip: item,
    days: [
      {
        day_index: 1,
        pois: [{ poi_id: 'poi', title: '첨성대', feature: { coord: { lon: 129.22, lat: 35.83 } } }],
      },
    ],
  });
  const refresh = mount();
  await screen.findByText(/· 과거 1 ·/);
  fireEvent.click(screen.getByText('과거'));
  await screen.findByText('지도 장소 1개');
  expect(screen.queryByTestId('native-map')).toBeNull();
  fireEvent.click(screen.getByLabelText('여행 목록 더보기'));
  fireEvent.click(screen.getByLabelText('지도에서 여행 보기'));
  expect((await screen.findByTestId('native-map')).getAttribute('data-style')).toBe('midnight');
  expect(get).toHaveBeenCalledWith('경주');
  expect(get).toHaveBeenCalledTimes(1);
  focus.active = false;
  refresh();
  expect(screen.queryByTestId('native-map')).toBeNull();
  expect(cards()).toEqual(['경주']);
  focus.active = true;
  refresh();
  await screen.findByTestId('native-map');
  fireEvent.click(screen.getByLabelText('여행 목록 더보기'));
  fireEvent.click(screen.getByLabelText('여행 지도 접기'));
  expect(screen.queryByTestId('native-map')).toBeNull();
  get.mockResolvedValue({ trip: item, days: [] });
  fireEvent.click(screen.getByLabelText('여행 목록 더보기'));
  fireEvent.click(screen.getByLabelText('새로고침'));
  await screen.findByText('지도 장소 0개');
});
it('여행 카드에 날짜 범위와 동행 여부를 표시하고 빈 설명은 생략한다', async () => {
  listPage.mockResolvedValue({
    items: [
      {
        ...trip('겨울 바다', '2099-02-01'),
        end_date: '2099-02-03',
        owner_user_id: 'friend',
        region_hint: '강릉',
        description: '  해변 산책  ',
      },
    ],
  });
  mount();
  await screen.findByText('2099년 2월 1일 - 2099년 2월 3일');
  expect(
    screen.getByRole('button', { name: /겨울 바다, 동행, 예정, 강릉, .*해변 산책, 여행 열기/ }),
  ).toBeTruthy();
});

it('연도를 넘긴 일정은 양쪽 연도를 표시하고 미정 날짜와 공백 설명을 구분한다', async () => {
  listPage.mockResolvedValue({
    items: [
      { ...trip('새해 여행', '2099-12-31'), end_date: '2100-01-02' },
      { ...trip('미정 여행', null, 'draft'), description: '   ' },
    ],
  });
  mount();
  await screen.findByText('2099년 12월 31일 - 2100년 1월 2일');
  expect(screen.getByText('미정 - 미정')).toBeTruthy();
  expect(
    screen.getByRole('button', {
      name: /미정 여행, 초안, 지역 미정, 미정 - 미정, 지도 장소 .*, 여행 열기/,
    }),
  ).toBeTruthy();
});
