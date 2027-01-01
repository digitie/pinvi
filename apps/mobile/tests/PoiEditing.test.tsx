import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { queryKeys } from '@pinvi/api-client';
import TripEditScreen from '../app/(app)/trips/[tripId]/edit';
import PoiEditScreen from '../app/(app)/trips/[tripId]/poi/[poiId]';

const server = vi.hoisted(() => ({
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  request: vi.fn(),
  back: vi.fn(),
}));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,

  useLocalSearchParams: () => ({ tripId: 'trip', poiId: 'poi' }),
  useRouter: () => ({ back: server.back, canGoBack: () => true }),
}));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: 'owner' } }) }));
vi.mock('../lib/api', () => ({
  apiClient: { request: server.request },
  api: { trips: { get: server.get }, pois: { create: server.create, update: server.update } },
}));
const poi = {
  poi_id: 'poi',
  title: '경포대',
  user_note: '첫 방문',
  budget_amount: '9000',
  actual_amount: '10',
  currency: 'KRW',
  marker_color: 'P-08',
  marker_icon: 'marker',
  sort_order: 'a',
  version: 3,
  planned_arrival_at: '2026-03-01T03:00:30Z',
};
const view = {
  trip: {
    owner_user_id: 'owner',
    title: '강릉 여행',
    visibility: 'private',
    status: 'draft',
    version: 1,
  },
  companions: [],
  days: [
    { day_index: 1, pois: [poi] },
    { day_index: 3, pois: [] },
  ],
};
beforeEach(() => {
  vi.resetAllMocks();
  server.get.mockResolvedValue(view);
  server.create.mockResolvedValue({});
  server.update.mockResolvedValue({});
});
function open(Screen: typeof TripEditScreen) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Screen />
    </QueryClientProvider>,
  );
  return client;
}
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = async (label: string) =>
  fireEvent.click(await screen.findByRole('button', { name: label }));

it('일차·마커·시간·비용·URL을 같은 버전으로 저장한다', async () => {
  open(PoiEditScreen);
  await press('3일차');
  type('실제 비용 (원)', '1200.50');
  type('도착 예정', '2026-04-02 09:30');
  type('출발 예정', '2026-04-02 10:35');
  type('참고 URL', 'https://example.org');
  await press('마커 변경');
  await press('빨강');
  await press('숙소');
  await press('저장');
  await waitFor(() => expect(server.back).toHaveBeenCalledOnce());
  expect(server.update).toHaveBeenCalledExactlyOnceWith('trip', 'poi', 3, {
    day_index: 3,
    custom_marker_color: 'P-01',
    custom_marker_icon: 'lodging',
    planned_arrival_at: new Date(2026, 3, 2, 9, 30).toISOString(),
    planned_departure_at: new Date(2026, 3, 2, 10, 35).toISOString(),
    budget_amount: 9000,
    actual_amount: 1200.5,
    user_note: '첫 방문',
    user_url: 'https://example.org',
  });
});
it('메모만 바꾸면 원래 시간의 초 단위와 자동 마커 스타일을 덮지 않는다', async () => {
  open(PoiEditScreen);
  await screen.findByText('경포대');
  type('메모', '변경');
  await press('저장');
  await waitFor(() => expect(server.update).toHaveBeenCalledOnce());
  const body = server.update.mock.calls[0]?.[3];
  for (const name of [
    'custom_marker_color',
    'custom_marker_icon',
    'planned_arrival_at',
    'day_index',
  ])
    expect(body).not.toHaveProperty(name);
});
it.each([
  ['실제 비용 (원)', '-1', '0 이상의 숫자'],
  ['참고 URL', 'javascript:alert(1)', 'https 주소'],
  ['출발 예정', '2026-02-30 09:00', '유효한 날짜'],
])('잘못된 %s 저장을 막는다', async (label, value, pattern) => {
  open(PoiEditScreen);
  await screen.findByText('경포대');
  type(label, value);
  await press('저장');
  expect(screen.getByText(new RegExp(pattern))).toBeTruthy();
  expect(server.update).not.toHaveBeenCalled();
});
it('수동 장소는 유효한 좌표와 이름을 확인하고 최신 일차 끝에 한 번만 추가한다', async () => {
  const client = open(TripEditScreen);
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  await press('장소 직접 추가');
  type('장소 이름', '  만남의 장소 ');
  type('위도', '37.8');
  type('경도', '0');
  await press('장소 추가');
  expect(server.create).not.toHaveBeenCalled();
  type('경도', '128.9');
  const button = screen.getByText('장소 추가');
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(server.create).toHaveBeenCalledOnce());
  expect(server.create).toHaveBeenCalledWith('trip', {
    day_index: 1,
    sort_order: 'am',
    source: 'manual',
    is_private: false,
    user_note: null,
    feature_id: null,
    custom_marker_icon: 'marker',
    custom_marker_color: 'P-08',
    currency: 'KRW',
    feature_snapshot: {
      name: '만남의 장소',
      title: '만남의 장소',
      kind: 'place',
      source: 'manual',
      marker_color: 'P-08',
      marker_icon: 'marker',
      coord: { lon: 128.9, lat: 37.8 },
    },
  });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.trips.detail('trip') });
  expect(server.request).not.toHaveBeenCalled();
});
it('선택한 일차에 주소를 이름으로 쓰고 역지오코딩 출처도 저장한다', async () => {
  server.request.mockResolvedValue({
    candidates: [{ address: { road: '강릉시 해안로' }, source: 'map', distance_m: 4 }],
  });
  open(TripEditScreen);
  await press('장소 직접 추가');
  await press('3일차');
  type('경도', '128.9');
  type('위도', '37.8');
  await press('주소 확인');
  await screen.findByText(/강릉시 해안로/);
  await press('장소 추가');
  await waitFor(() => expect(server.create).toHaveBeenCalledOnce());
  expect(server.create.mock.calls[0]?.[1]).toMatchObject({
    day_index: 3,
    feature_snapshot: {
      name: '강릉시 해안로',
      address_label: '강릉시 해안로',
      reverse_geocode: { source: 'map', distance_m: 4 },
    },
  });
});
it('수동 추가 직전 권한이 사라지면 생성하지 않는다', async () => {
  open(TripEditScreen);
  await press('장소 직접 추가');
  type('장소 이름', '전망대');
  type('경도', '128.9');
  type('위도', '37.8');
  server.get.mockResolvedValueOnce({ ...view, trip: { ...view.trip, owner_user_id: 'other' } });
  await press('장소 추가');
  await screen.findByText('여행을 편집할 권한이 없습니다.');
  expect(server.create).not.toHaveBeenCalled();
});

it.each([false, true])(
  '수동 장소를 저장할 때 개인 장소(%s), 메모와 Common 코드를 구분한다',
  async (isPrivate) => {
    open(TripEditScreen);
    await press('장소 직접 추가');
    type('장소 이름', '산책로');
    type('위도', '37.8');
    type('경도', '128.9');
    type('메모', '  북문 집결  ');
    fireEvent.click(screen.getByText('자연명소'));
    expect(screen.getByText(/카테고리와 메모.*자동 보강/)).toBeTruthy();
    if (isPrivate) {
      fireEvent.click(screen.getByText('개인 장소'));
      expect(screen.getByText(/메모는 항상 제외/)).toBeTruthy();
    }
    await press('장소 추가');
    await waitFor(() => expect(server.create).toHaveBeenCalledOnce());
    expect(server.create.mock.calls[0]?.[1]).toMatchObject({
      is_private: isPrivate,
      user_note: '북문 집결',
      feature_snapshot: { category: '01050000' },
    });
  },
);
