import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import NoticePlansScreen from '../app/(app)/notice-plans';

const mock = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  highlights: vi.fn(),
  copy: vi.fn(),
  listPage: vi.fn(),
  push: vi.fn(),
  trip: vi.fn(),
  create: vi.fn(),
}));
vi.mock('../lib/api', () => ({
  api: {
    noticePlans: mock,
    trips: { listPage: mock.listPage, get: mock.trip },
    pois: { create: mock.create },
  },
}));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: 'u' } }) }));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,
  useRouter: () => ({ push: mock.push }),
}));
const plan = {
  notice_plan_id: 'p',
  title: '동해안',
  destination: '강릉',
  summary: '바닷길',
  category: 'festival',
  source_name: 'Tour',
  starts_on: '2026-10-01',
  ends_on: '2026-10-03',
  pois: [],
};
const event = {
  name: '바다 축제',
  feature_id: 'e',
  start_date: '2026-10-03',
  end_date: null,
  lon: 128,
  lat: 37,
  distance_m: 1200,
  status: 'ongoing',
};
const highlights = {
  window_basis: 'plan',
  window_start: plan.starts_on,
  window_end: plan.ends_on,
  region_scope: 'sido',
  unavailable: ['curated'],
  events: [event],
  curated: [],
};
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <NoticePlansScreen />
    </QueryClientProvider>,
  );
  return client;
}
const click = async (label: string) => fireEvent.click(await screen.findByText(label));
beforeEach(() => {
  vi.resetAllMocks();
  mock.list.mockResolvedValue([plan]);
  mock.get.mockResolvedValue({
    ...plan,
    pois: [{ notice_poi_id: 'n', day_index: 2, feature_snapshot: { name: '솔숲' }, memo: '산책' }],
  });
  mock.highlights.mockResolvedValue(highlights);
  mock.copy.mockResolvedValue({ trip_id: 't', created_trip: true, copied_poi_ids: ['a'] });
  mock.listPage.mockResolvedValue({
    items: [{ trip_id: 't', title: '가을 여행' }],
    has_more: false,
  });
});
it('목적지와 출처를 함께 검색하고 분류를 바꿔도 검색을 유지한다', async () => {
  mount();
  await screen.findByText('동해안');
  const field = screen.getByLabelText('추천 여행 검색');
  fireEvent.change(field, { target: { value: '강릉 tour' } });
  expect(screen.getByText('동해안')).toBeTruthy();
  fireEvent.change(field, { target: { value: '서울' } });
  await screen.findByText('검색 결과가 없습니다.');
  await click('시즌');
  await waitFor(() =>
    expect(mock.list).toHaveBeenCalledWith(expect.objectContaining({ category: 'seasonal' })),
  );
  expect(screen.getByDisplayValue('서울')).toBeTruthy();
  await click('전체 보기');
  await screen.findByText('동해안');
  expect(mock.get).not.toHaveBeenCalled();
  expect(mock.highlights).not.toHaveBeenCalled();
});
it('상세에서 실제 일정과 일부 실패한 주변 정보를 분리하고 행사 시작일을 미리 고른다', async () => {
  mock.trip.mockResolvedValue({
    trip: { owner_user_id: 'u', title: '가을 여행' },
    companions: [],
    days: [{ day_index: 3, date: '2026-10-03', pois: [] }],
  });
  mount();
  await click('추천 상세·주변 행사');
  await screen.findByText('2일차 · 솔숲');
  await screen.findByText('바다 축제 · 진행 중');
  expect(screen.getByText(/일정 장소에서 1.2km/)).toBeTruthy();
  expect(screen.getByText('주변 정보 다시 시도')).toBeTruthy();
  await click('일정에 추가');
  await click('가을 여행');
  await click('선택한 일차에 추가');
  await waitFor(() =>
    expect(mock.create).toHaveBeenCalledWith(
      't',
      expect.objectContaining({ feature_id: 'e', day_index: 3 }),
    ),
  );
});
it('날짜 역전은 막고 수정한 제목과 날짜로 새 여행을 만든다', async () => {
  const client = mount();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  await click('내 여행으로 복사');
  const end = screen.getByLabelText('종료일');
  fireEvent.change(end, { target: { value: '2026-09-30' } });
  await click('복사하기');
  expect(mock.copy).not.toHaveBeenCalled();
  fireEvent.change(end, { target: { value: '2026-10-04' } });
  fireEvent.change(screen.getByLabelText('여행 제목'), { target: { value: ' 새 일정 ' } });
  await click('복사하기');
  await click('여행 보기');
  expect(mock.push).toHaveBeenCalledWith('/trips/t');
  expect(mock.copy).toHaveBeenCalledExactlyOnceWith(
    'p',
    {
      trip_title: '새 일정',
      trip_start_date: '2026-10-01',
      trip_end_date: '2026-10-04',
      poi_ids: [],
    },
    expect.anything(),
  );
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['trips'] });
});
it('기존 여행 복사는 내 여행을 골라 대상 번호만 보낸다', async () => {
  mount();
  await click('내 여행으로 복사');
  await click('기존 여행에 추가');
  await click('가을 여행');
  await click('복사하기');
  await waitFor(() =>
    expect(mock.copy).toHaveBeenCalledExactlyOnceWith(
      'p',
      { target_trip_id: 't', poi_ids: [] },
      expect.anything(),
    ),
  );
  expect(mock.listPage).toHaveBeenCalledWith(expect.objectContaining({ scope: 'owned' }));
});
it('복사하는 중에는 닫기와 뒤로 가기로 닫거나 취소하지 않는다', async () => {
  let finish!: (value: unknown) => void;
  mock.copy.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  mount();
  await click('내 여행으로 복사');
  await click('복사하기');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '닫기' }).getAttribute('aria-disabled')).toBe('true'),
  );
  await click('닫기');
  fireEvent.keyUp(document, { key: 'Escape' });
  expect(mock.copy.mock.calls[0]?.[2].signal.aborted).toBe(false);
  expect(screen.getByText('복사하기')).toBeTruthy();
  finish({ trip_id: 't', created_trip: true, copied_poi_ids: ['a'] });
  await click('여행 보기');
  expect(mock.push).toHaveBeenLastCalledWith('/trips/t');
});
