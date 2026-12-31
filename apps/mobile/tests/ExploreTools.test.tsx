import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { useExploreTools } from '../components/ExploreTools';
import type { MapCamera } from '../lib/cameraBbox';

const mock = vi.hoisted(() => ({
  request: vi.fn(),
  suggest: undefined as string | string[] | undefined,
  visit: vi.fn(),
  undo: vi.fn(),
  press: vi.fn(),
  reset: vi.fn(),
}));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,

  useFocusEffect: (await import('react')).useEffect,
  useRouter: () => ({
    setParams: (params: { suggest?: string }) => {
      mock.suggest = params.suggest;
    },
  }),
  useLocalSearchParams: () => ({
    suggest: Array.isArray(mock.suggest) ? [...mock.suggest] : mock.suggest,
  }),
}));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: 'user' } }) }));
vi.mock('../lib/api', () => ({ apiClient: { request: mock.request } }));
vi.mock('../components/TransportInsights', () => ({ PlaceTransport: () => null }));
const camera: MapCamera = { center: [127, 37], zoom: 12, bounds: { sw: [126, 36], ne: [128, 38] } };
const items = ['숲', '호수', '공원'].map((name, index) => ({
  feature_id: String(index),
  name,
  kind: 'place' as const,
  marker_color: 'P-01',
  marker_icon: 'park',
  coord: { lon: 127, lat: index === 2 ? 37.1 : 37 },
}));
const weather = {
  items: [
    {
      location_id: 'here',
      name: '중구',
      temperature_c: 16.7,
      condition: 'rainy',
      coord: { lon: 127, lat: 37 },
      provider: 'python-kma-api',
    },
  ],
};
const results = [
  { ...items[0], feature_id: 'x', name: '서울숲', source: 'feature' },
  { name: '도로명', source: 'address', coord: { lon: 128, lat: 38 } },
  { name: '전시', source: 'feature', kind: 'event', feature_id: 'y', coord: null },
  {
    name: '가게',
    source: 'kakao',
    provider_url: 'https://example.org',
    coord: { lon: 127, lat: 37 },
  },
];
function Tools({ current }: { current: MapCamera }) {
  const tools = useExploreTools({
    camera: current,
    settled: camera,
    interacted: { current: false },
    visit: mock.visit,
    undo: mock.undo,
    onDetailClose: vi.fn(),
    places: { items },
    selection: { reset: mock.reset, press: mock.press },
  });
  return (
    <>
      {tools.controls}
      <button onClick={tools.suggest}>장소 제안</button>
      {tools.overlay}
      {tools.card}
      {tools.markers.map((m) => (
        <button key={m.id} onClick={() => tools.press(m.id)}>
          {m.label}
        </button>
      ))}
      {items.map((m) => (
        <button key={m.feature_id} onClick={() => tools.press('feature:' + m.feature_id)}>
          핀{m.feature_id}
        </button>
      ))}
    </>
  );
}
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (current: MapCamera) => (
    <QueryClientProvider client={client}>
      <Tools current={current} />
    </QueryClientProvider>
  );
  const view = render(tree(camera));
  return (current: MapCamera) => view.rerender(tree(current));
}
beforeEach(() => {
  vi.clearAllMocks();
  mock.suggest = undefined;
  mock.request.mockImplementation(async (path: string) => {
    if (path.startsWith('/weather/')) return weather;
    if (path.startsWith('/search?')) return { results, degraded_sources: [] };
    return null;
  });
});
const press = (name: string) => fireEvent.click(screen.getByText(name));
function search() {
  press('장소·주소 검색');
  fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: ' 서울 ' } });
}
it('지도 범위로 검색하고 출처를 표시하며 내부 장소는 실제 일정 추가 카드로 연다', async () => {
  mount();
  search();
  await screen.findByText('가게');
  expect(screen.getByText('카카오에서 보기')).toBeTruthy();
  const path = mock.request.mock.calls.find(([url]) => url.startsWith('/search?'))![0];
  const params = new URL(path, 'https://example.org').searchParams;
  expect(Object.fromEntries(params)).toEqual({
    q: '서울',
    limit: '8',
    bbox: '126.00000,36.00000,128.00000,38.00000',
  });
  press('서울숲');
  expect(mock.visit).toHaveBeenCalledWith(
    { lon: 127, lat: 37 },
    { type: 'search', bbox: '126.00000,36.00000,128.00000,38.00000', term: '서울' },
  );
  await screen.findByText('일정에 추가');
});
it('주소 선택은 지도만 이동하고 좌표 없는 내부 결과는 이동 없이 상세를 연다', async () => {
  mount();
  search();
  await screen.findByText('도로명');
  press('도로명');
  expect(mock.visit).toHaveBeenLastCalledWith({ lon: 128, lat: 38 }, expect.anything());
  search();
  await screen.findByText('전시');
  press('전시');
  await waitFor(() =>
    expect(mock.request.mock.calls.some(([url]) => url.includes('/features/y/detail-card'))).toBe(
      true,
    ),
  );
  expect(mock.visit).toHaveBeenLastCalledWith(null, expect.anything());
  expect(screen.queryByText('일정에 추가')).toBeNull();
});
it('같은 위치의 두 장소만 골라 일정에 추가할 수 있고 단독 핀은 기존 선택을 따른다', async () => {
  mount();
  press('핀0');
  expect(screen.getByText('같은 위치의 장소 2곳')).toBeTruthy();
  expect(screen.queryByText('공원')).toBeNull();
  press('호수');
  await screen.findByText('일정에 추가');
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
  press('핀2');
  expect(mock.press).toHaveBeenCalledWith('feature:2');
});
it('중앙 좌표를 확정한 후에만 제안을 등록하며 빈 이름은 거부한다', async () => {
  const move = mount();
  press('장소 제안');
  move({ ...camera, center: [128, 38] });
  press('이 위치 장소 제안');
  press('제안 등록');
  expect(screen.getByText('이름을 입력하세요.')).toBeTruthy();
  press('이벤트');
  fireEvent.change(screen.getByLabelText('이름'), { target: { value: ' 축제 ' } });
  fireEvent.change(screen.getByLabelText('카테고리(쉼표 구분, 선택)'), {
    target: { value: '꽃,꽃,정원' },
  });
  press('제안 등록');
  await screen.findByText('장소 제안이 접수됐습니다.');
  const requests = mock.request.mock.calls.filter(([url]) => url === '/features/requests');
  expect(requests).toHaveLength(1);
  expect(JSON.parse(requests[0]![1].body)).toMatchObject({
    title: '축제',
    kind: 'event',
    categories: ['꽃', '정원'],
    coord_source: 'map_pick',
    coord: { lon: 128, lat: 38 },
  });
});
it('제안 링크를 열기만 하면 요청을 발송하지 않는다', () => {
  mock.suggest = '127,37';
  mount();
  expect(screen.getByText('위도 37.00000 · 경도 127.00000')).toBeTruthy();
  press('취소');
  expect(mock.request.mock.calls.some(([url]) => url === '/features/requests')).toBe(false);
});
it('날씨 마커의 기온·출처를 열고 축소 직후 마커와 카드가 사라진다', async () => {
  const move = mount();
  await screen.findByText('17°C');
  press('17°C');
  expect(screen.getByText('출처: 기상청')).toBeTruthy();
  move({ ...camera, zoom: 7 });
  expect(screen.queryByText('17°C')).toBeNull();
  expect(screen.queryByText('출처: 기상청')).toBeNull();
});
it('검색어 변경 시 이전 요청을 취소한다', async () => {
  mock.request.mockImplementation((path: string) =>
    path.startsWith('/search') ? new Promise(() => {}) : Promise.resolve(weather),
  );
  mount();
  search();
  await waitFor(() =>
    expect(mock.request.mock.calls.some(([url]) => url.startsWith('/search?'))).toBe(true),
  );
  const signal = mock.request.mock.calls.find(([url]) => url.startsWith('/search?'))![1].signal;
  fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value: '서' } });
  expect(signal.aborted).toBe(true);
});

it('일부 검색 장애와 결과 없음은 구분한다', async () => {
  mock.request.mockImplementation(async (path: string) =>
    path.startsWith('/search') ? { results: [], degraded_sources: ['addresses'] } : weather,
  );
  mount();
  search();
  await screen.findByText('일부 검색이 응답하지 않아 결과를 확인하지 못했습니다.');
});
it('국내 범위 밖에서는 제안 좌표를 확정하지 않는다', () => {
  const move = mount();
  press('장소 제안');
  move({ ...camera, center: [0, 0] });
  press('이 위치 장소 제안');
  expect(screen.queryByLabelText('이름')).toBeNull();
  expect(screen.getByText('국내 서비스 범위에서 선택하세요.')).toBeTruthy();
});
it('축소하며 진행 중인 날씨 조회를 취소한다', async () => {
  mock.request.mockImplementation(() => new Promise(() => {}));
  const move = mount();
  const signal = mock.request.mock.calls.find(([url]) => url.startsWith('/weather/'))![1].signal;
  move({ ...camera, zoom: 7 });
  expect(signal.aborted).toBe(true);
});

it('중복 제안 매개변수는 첫 좌표만 열고 닫은 뒤 다시 열지 않는다', () => {
  mock.suggest = ['127,37', '128,38'];
  const move = mount();
  expect(screen.getByText('위도 37.00000 · 경도 127.00000')).toBeTruthy();
  press('취소');
  move({ ...camera, zoom: 10 });
  expect(screen.queryByLabelText('이름')).toBeNull();
});

const retryLabel = '날씨를 불러오지 못했어요 · 다시 시도';

it('날씨 조회 실패 시 한 번만 안내하고 같은 범위를 다시 조회해 마커를 복원한다', async () => {
  mock.request.mockRejectedValueOnce(new Error('일시 장애'));
  mount();
  await screen.findByText(retryLabel);
  expect(mock.request).toHaveBeenCalledOnce();
  expect(screen.queryByText('17°C')).toBeNull();
  press(retryLabel);
  await screen.findByText('17°C');
  expect(mock.request).toHaveBeenCalledTimes(2);
  expect(mock.request.mock.calls[1]?.[0]).toBe(mock.request.mock.calls[0]?.[0]);
  expect(screen.queryByText(retryLabel)).toBeNull();
});

it('날씨 조회가 성공하고 마커가 없으면 재시도 안내를 표시하지 않는다', async () => {
  mock.request.mockResolvedValueOnce({ items: [] });
  await act(async () => {
    mount();
  });
  expect(mock.request).toHaveBeenCalledOnce();
  expect(screen.queryByText(retryLabel)).toBeNull();
  expect(screen.queryByText('17°C')).toBeNull();
});

it('이동하거나 축소하면 직전 범위의 날씨 실패 안내를 즉시 숨긴다', async () => {
  mock.request.mockRejectedValueOnce(new Error('일시 장애'));
  const move = mount();
  await screen.findByText(retryLabel);
  move({ ...camera, bounds: { sw: [127, 37], ne: [129, 39] } });
  expect(screen.queryByText(retryLabel)).toBeNull();
  move({ ...camera, zoom: 7 });
  expect(screen.queryByText(retryLabel)).toBeNull();
  expect(mock.request).toHaveBeenCalledOnce();
});

it('검색 예시를 눌러 검색하고 지우면 빈 화면으로 돌아가지 않는다', async () => {
  mount();
  press('장소·주소 검색');
  press('강구항');
  await screen.findByText('검색 결과');
  fireEvent.click(screen.getByRole('button', { name: '검색어 지우기' }));
  expect(screen.getByText('검색 예시')).toBeTruthy();
  expect(screen.queryByText('검색 결과')).toBeNull();
});
