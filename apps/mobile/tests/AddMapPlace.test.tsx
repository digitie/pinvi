import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { queryKeys } from '@pinvi/api-client';
import type { FeatureSummary } from '@pinvi/schemas';
import AddMapPlace from '../components/AddMapPlace';

const mock = vi.hoisted(() => ({ user: 'u', listPage: vi.fn(), get: vi.fn(), create: vi.fn() }));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ user: mock.user ? { user_id: mock.user } : null }),
}));
vi.mock('../lib/api', () => ({
  api: { trips: { listPage: mock.listPage, get: mock.get }, pois: { create: mock.create } },
}));
const place: FeatureSummary = {
  feature_id: 'f',
  same_feature_ids: ['alias'],
  name: '강릉숲',
  kind: 'place',
  coord: { lon: 128, lat: 37 },
  marker_icon: 'park',
  marker_color: 'P-08',
  category: '0101',
};
const view = {
  trip: { trip_id: 't', title: '강릉 여행', owner_user_id: 'u' },
  companions: [],
  days: [
    { day_index: 1, pois: [{ feature_id: 'alias' }] },
    { day_index: 3, pois: [{ feature_id: 'other', sort_order: 'aa' }] },
  ],
};
function mount(tripId?: string, item = place) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AddMapPlace item={item} tripId={tripId} />
    </QueryClientProvider>,
  );
  return client;
}
const press = async (text: string) => fireEvent.click(await screen.findByText(text));
beforeEach(() => {
  vi.resetAllMocks();
  mock.user = 'u';
  mock.listPage.mockResolvedValue({ items: [view.trip], has_more: false });
  mock.get.mockResolvedValue(view);
  mock.create.mockResolvedValue({ attachment_id: 'new' });
});
it('탐색 지도에서 여행과 일차를 골라 최신 순서 뒤에 한 번만 추가하고 캐시를 갱신한다', async () => {
  const client = mount();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  expect(mock.listPage).not.toHaveBeenCalled();
  await press('일정에 추가');
  await press('강릉 여행');
  await press('1일차');
  expect(screen.getByText('이 일차에 이미 추가된 장소입니다.')).toBeTruthy();
  await press('선택한 일차에 추가');
  expect(mock.create).not.toHaveBeenCalled();
  await press('3일차');
  mock.get.mockResolvedValueOnce({
    ...view,
    days: [{ day_index: 3, pois: [{ feature_id: 'new', sort_order: 'zz' }] }],
  });
  const button = screen.getByText('선택한 일차에 추가');
  fireEvent.click(button);
  fireEvent.click(button);
  await screen.findByText('3일차에 추가했습니다.');
  expect(mock.create).toHaveBeenCalledExactlyOnceWith('t', {
    day_index: 3,
    sort_order: 'zzm',
    feature_id: 'f',
    source: 'feature',
    external_ref: null,
    currency: 'KRW',
    feature_snapshot: {
      name: '강릉숲',
      title: '강릉숲',
      coord: place.coord,
      category: '0101',
      marker_icon: 'park',
      marker_color: 'P-08',
      kind: 'place',
    },
  });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.trips.detail('t') });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.trips.list({}) });
});
it('여행 지도에서 현재 여행을 먼저 열고 조회 전용 사용자는 다른 여행만 선택한다', async () => {
  mock.user = 'viewer';
  mock.get.mockResolvedValue({
    ...view,
    companions: [{ user_id: 'viewer', role: 'viewer', joined_at: 'today' }],
  });
  mount('t');
  await press('일정에 추가');
  await screen.findByText('이 여행을 편집할 권한이 없습니다.');
  expect(mock.listPage).not.toHaveBeenCalled();
  expect(screen.queryByText('선택한 일차에 추가')).toBeNull();
  await press('다른 여행 선택');
  await waitFor(() => expect(mock.listPage).toHaveBeenCalledOnce());
  expect(mock.create).not.toHaveBeenCalled();
});
it('편집 동행이라도 저장 직전에 권한을 잃으면 쓰지 않는다', async () => {
  mock.user = 'editor';
  mock.get.mockResolvedValueOnce({
    ...view,
    companions: [{ user_id: 'editor', role: 'editor', joined_at: 'today' }],
  });
  mount('t');
  await press('일정에 추가');
  await press('3일차');
  await press('선택한 일차에 추가');
  await screen.findByText('이 여행을 편집할 권한이 없습니다.');
  expect(mock.create).not.toHaveBeenCalled();
});
it.each([null, { lon: 0, lat: 0 }, { lon: 127, lat: NaN }])(
  '좌표가 유효하지 않으면 추가할 수 없다 %j',
  (coord) => {
    mount(undefined, { ...place, coord });
    expect(screen.queryByText('일정에 추가')).toBeNull();
  },
);
it('로그인하지 않은 사용자는 일정 추가를 보지 않는다', () => {
  mock.user = '';
  mount();
  expect(screen.queryByText('일정에 추가')).toBeNull();
  expect(mock.listPage).not.toHaveBeenCalled();
});

it('저장 직전에 동행이 같은 장소의 다른 번호를 추가하면 다시 저장하지 않는다', async () => {
  mock.get.mockResolvedValueOnce(view).mockResolvedValueOnce({
    ...view,
    days: [{ day_index: 3, pois: [{ feature_id: 'other', same_feature_ids: ['alias'] }] }],
  });
  mount('t');
  await press('일정에 추가');
  await press('3일차');
  await press('선택한 일차에 추가');
  await screen.findByText('일정이 변경되었습니다. 일차를 다시 확인하세요.');
  expect(mock.create).not.toHaveBeenCalled();
});
