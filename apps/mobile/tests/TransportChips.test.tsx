import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapCamera } from '../lib/cameraBbox';

vi.mock('expo-router', () => ({
  useIsFocused: () => true,
  useRouter: () => ({ push: vi.fn() }),
}));

const requests = vi.hoisted(() => ({
  paths: [] as string[],
  rest: 'cluster' as 'cluster' | 'visible' | 'empty' | 'error',
  pending: null as Promise<void> | null,
}));

vi.mock('../lib/api', () => ({
  apiClient: {
    request: async (path: string) => {
      requests.paths.push(path);
      if (path === '/transport/status') {
        return {
          enabled: true,
          layers: [
            { layer: 'fuel_station', available: true },
            { layer: 'highway_incident', available: true },
          ],
        };
      }
      if (path.startsWith('/features/in-bounds')) {
        const params = new URLSearchParams(path.split('?')[1]);
        if (params.has('recommendations') && requests.pending) await requests.pending;
        const restOnly = params.get('category_groups') === '06040100';
        if (restOnly && requests.rest === 'error') throw new Error('조회 실패');
        if (restOnly && requests.rest === 'empty') return { items: [], clusters: [] };
        if (restOnly || requests.rest === 'visible') {
          const coord = { lat: 37.5, lon: 127.08 };
          const [w, s, e, n] = params.get('bbox')!.split(',').map(Number);
          if (coord.lon < w! || coord.lon > e! || coord.lat < s! || coord.lat > n!)
            return { items: [], clusters: [] };
          if (requests.rest === 'cluster' && Number(params.get('zoom')) < 12)
            return { items: [], clusters: [{ cluster_key: 'r', feature_count: 2, coord }] };
          return {
            items: [
              {
                feature_id: 'rest-1',
                name: '솔빛휴게소',
                category: '06040101',
                marker_color: 'P-08',
                coord,
              },
            ],
            clusters: [],
            forest_truncated: params.has('forest_groups'),
          };
        }
        return {
          items: [
            {
              feature_id: 'a',
              name: '경복궁',
              marker_color: 'P-08',
              coord: { lat: 37.5, lon: 127 },
            },
          ],
          clusters: [{ cluster_key: 'b', feature_count: 12, coord: { lat: 37.5, lon: 127 } }],
        };
      }
      if (path.startsWith('/transport/markers-in-bounds') && requests.pending)
        await requests.pending;
      if (path.startsWith('/transport/markers-in-bounds'))
        return {
          layers: [
            {
              layer: 'fuel_station',
              status: 'ok',
              items: [
                {
                  feature_id: 'fuel-1',
                  layer: 'fuel_station',
                  coord: { lon: 127, lat: 37.5 },
                  marker_color: 'P-08',
                  name: '솔빛 주유소',
                  brand_code: 'RTX',
                  prices: [
                    { product_key: 'lpg', product_code: 'K015', price: 1268 },
                    { product_key: 'diesel', product_code: 'D047', price: 1779 },
                    { product_key: 'gasoline', product_code: 'B027', price: 1794 },
                    { product_key: 'kerosene', product_code: 'C004', price: 0 },
                  ],
                },
              ],
            },
          ],
        };
      return { layers: [] };
    },
  },
}));

const { useMapSelection } = await import('../components/useMapSelection');
const { useShelters } = await import('../lib/mobility');
const { useExplorePlaces } = await import('../components/ExplorePlaces');
const { TransportChips, useMobileTransport } = await import('../components/TransportLayers');

const CAMERA: MapCamera = {
  center: [127, 37.5],
  zoom: 13,
  bounds: { sw: [126.9, 37.4], ne: [127.1, 37.6] },
};

const map = { flyTo: vi.fn(), zoomTo: vi.fn(), fitBounds: vi.fn() };

function Harness({ camera }: { camera: MapCamera | null }) {
  const state = useMobileTransport(camera);
  const places = useExplorePlaces({
    mapRef: { current: map },
    initialZoom: 12,
    current: camera,
    settled: state.settled,
    startWithAll: true,
  });
  const shelters = useShelters(state.visible, state.bbox);
  const selection = useMapSelection(state, shelters, places);
  return (
    <>
      <TransportChips
        state={state}
        places={places}
        shelters={shelters}
        onReset={selection.reset}
        onMobilitySearch={selection.openSearch}
      />
      {!places.fetching && !places.failed && places.markers.length === 0 && <span>조회 완료</span>}
      {places.markers.map((marker) => (
        <button key={marker.id} onClick={() => selection.press(marker.id)}>
          {marker.ariaLabel}
        </button>
      ))}
      {places.feature && <span>선택한 장소 {places.feature.name}</span>}
      {state.markers.map((m) => (
        <button
          key={m.id}
          title={m.ariaLabel}
          data-prices={'fuel' in m ? m.fuel.priceLines.join('|') : ''}
          onClick={() => selection.press(m.id)}
        >
          주유소 마커
        </button>
      ))}
      {selection.selectedTransport?.layer === 'fuel_station' && (
        <span>{selection.selectedTransport.name}</span>
      )}
      {selection.searching && <span>검색 카드</span>}
      <output>{places.markers.map((m) => m.label).join(',')}</output>
    </>
  );
}

function renderHarness(camera: MapCamera | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<Harness camera={camera} />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return (next: MapCamera) => view.rerender(<Harness camera={next} />);
}

beforeEach(() => {
  map.flyTo.mockClear();
  map.zoomTo.mockClear();
  requests.paths = [];
  requests.rest = 'cluster';
  requests.pending = null;
});

describe('탐색 지도 교통 칩', () => {
  it('기능이 켜져 있으면 주유소·교통 돌발 칩을 그리고, 켠 레이어만 화면 범위로 조회한다', async () => {
    renderHarness(CAMERA);
    const fuel = await screen.findByRole('button', { name: '주유소' });
    expect(screen.getByRole('button', { name: '교통 돌발' })).toBeTruthy();
    // 켜기 전에는 마커를 조회하지 않는다.
    expect(requests.paths.some((p) => p.startsWith('/transport/markers'))).toBe(false);

    await screen.findByText('경복궁,12곳');
    const before = requests.paths.filter((p) => p.includes('features/in-bounds')).length;
    expect(before).toBe(1);
    fireEvent.click(fuel);
    expect(screen.queryByText('경복궁,12곳')).toBeNull();
    await waitFor(() =>
      expect(requests.paths.find((p) => p.startsWith('/transport/markers-in-bounds'))).toContain(
        'layers=fuel_station',
      ),
    );
    expect(requests.paths.find((p) => p.includes('markers-in-bounds'))).toContain('bbox=');
    expect(requests.paths.filter((p) => p.includes('features/in-bounds'))).toHaveLength(before);
    fireEvent.click(screen.getByRole('button', { name: '역' }));
    await waitFor(() =>
      expect(
        requests.paths.some((p) => p.includes('category_groups=06030300&category_groups=06030200')),
      ).toBe(true),
    );
    fireEvent.click(screen.getByRole('button', { name: '전체' }));
    await screen.findByText('경복궁,12곳');
    expect(fuel.hasAttribute('aria-selected')).toBe(false);
    expect(fuel.getAttribute('aria-pressed')).toBe('false');
  });
});

it('전체와 주유소 해제 후 캐시가 돌아와도 상세는 닫히고 전체는 검색도 초기화한다', async () => {
  renderHarness(CAMERA);
  const fuel = await screen.findByRole('button', { name: '주유소' });
  const all = screen.getByRole('button', { name: '전체' });
  fireEvent.click(fuel);
  for (const reset of [all, fuel]) {
    fireEvent.click(await screen.findByText('주유소 마커'));
    expect(screen.getByText('솔빛 주유소')).toBeTruthy();
    fireEvent.click(reset);
    expect(screen.queryByText('솔빛 주유소')).toBeNull();
    fireEvent.click(fuel);
    await screen.findByText('주유소 마커');
    expect(screen.queryByText('솔빛 주유소')).toBeNull();
  }
  fireEvent.click(screen.getByText('주유소 마커'));
  fireEvent.click(screen.getByText('주차·충전·뱃길 검색'));
  expect(screen.queryByText('솔빛 주유소')).toBeNull();
  expect(screen.getByText('검색 카드')).toBeTruthy();
  fireEvent.click(all);
  expect(screen.queryByText('검색 카드')).toBeNull();
  fireEvent.click(fuel);
  await screen.findByText('주유소 마커');
  expect(screen.queryByText('솔빛 주유소')).toBeNull();
});

it("마지막 칩을 끄거나 눌린 '전체'를 다시 누르면 장소를 비우고, 비운 동안 조회하지 않는다", async () => {
  renderHarness(CAMERA);
  const all = screen.getByRole('button', { name: '전체' });
  const food = screen.getByRole('button', { name: '음식점' });
  const count = () => requests.paths.filter((p) => p.startsWith('/features/in-bounds')).length;
  await screen.findByText('경복궁,12곳');
  expect(all.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(all);
  expect(all.getAttribute('aria-pressed')).toBe('false');
  expect(screen.queryByText('경복궁,12곳')).toBeNull();
  expect(count()).toBe(1);

  fireEvent.click(food);
  await screen.findByText('경복궁,12곳');
  expect(count()).toBe(2);
  fireEvent.click(food);
  expect(screen.queryByText('경복궁,12곳')).toBeNull();
  expect(all.getAttribute('aria-pressed')).toBe('false');
  expect(count()).toBe(2);
});

it('선택 레이어를 유지한 채 다른 레이어를 불러오면 새 응답에서 같은 ID를 다시 찾는다', async () => {
  renderHarness(CAMERA);
  fireEvent.click(await screen.findByRole('button', { name: '주유소' }));
  fireEvent.click(await screen.findByText('주유소 마커'));
  expect(screen.getByText('솔빛 주유소')).toBeTruthy();
  let resolve!: () => void;
  requests.pending = new Promise<void>((done) => {
    resolve = done;
  });
  fireEvent.click(screen.getByRole('button', { name: '교통 돌발' }));
  await waitFor(() => expect(screen.queryByText('주유소 마커')).toBeNull());
  expect(screen.queryByText('솔빛 주유소')).toBeNull();
  resolve();
  expect(await screen.findByText('솔빛 주유소')).toBeTruthy();
});

it('휴게소 다음 역을 선택해도 칩 순서로 요청하고 장소 전체에서는 분류를 생략한다', async () => {
  const move = renderHarness({ ...CAMERA, zoom: 8 });
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const lastQuery = () =>
    new URLSearchParams(
      requests.paths
        .filter((path) => path.startsWith('/features/in-bounds'))
        .at(-1)
        ?.split('?')[1],
    );
  click('휴게소');
  await waitFor(() => expect(lastQuery().get('category_groups')).toBe('06040100'));
  expect(lastQuery().get('zoom')).toBe('8');
  click('역');
  expect(map.zoomTo).toHaveBeenCalledExactlyOnceWith(13, 200);
  expect(lastQuery().getAll('category_groups')).toEqual(['06040100']);
  move(CAMERA);
  await waitFor(() =>
    expect(lastQuery().getAll('category_groups')).toEqual(['06030300', '06030200', '06040100']),
  );
  expect(lastQuery().get('zoom')).toBe('13');
  click('장소');
  await waitFor(() => expect(lastQuery().getAll('kinds')).toEqual(['place']));
  expect(lastQuery().has('category_groups')).toBe(false);
});

it('화장실은 장소를 켠 채로도 따로 골라 함께 조회한다', async () => {
  renderHarness(CAMERA);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const lastQuery = () =>
    requests.paths.filter((path) => path.startsWith('/features/in-bounds')).at(-1) ?? '';
  await screen.findByText('경복궁,12곳');
  expect(lastQuery()).not.toContain('05060000');
  click('장소');
  await waitFor(() => expect(lastQuery()).toContain('kinds=place'));
  expect(lastQuery()).not.toContain('05060000');
  click('화장실');
  await waitFor(() => expect(lastQuery()).toContain('kinds=place&category_groups=05060000'));
});

it.each([
  ['음식점', 12.75],
  ['역', 10],
  ['여객선', 8],
] as const)(
  '%s 칩을 켤 때만 현재 중심에서 개별 장소가 보이는 줌까지 한 번에 확대한다',
  async (label, zoom) => {
    renderHarness({ ...CAMERA, zoom });
    await screen.findByText('경복궁,12곳');
    expect(map.zoomTo).not.toHaveBeenCalled();
    const chip = screen.getByRole('button', { name: label });
    fireEvent.click(chip);
    expect(map.zoomTo).toHaveBeenCalledWith(13, 200);
    fireEvent.click(chip);
    fireEvent.click(screen.getByText('전체'));
    expect(map.zoomTo).toHaveBeenCalledOnce();
    expect(map.flyTo).not.toHaveBeenCalled();
  },
);

it('장소 전체에 포함되어 선택할 수 없는 분류는 지도를 움직이지 않는다', () => {
  renderHarness({ ...CAMERA, zoom: 8 });
  fireEvent.click(screen.getByText('장소'));
  fireEvent.click(screen.getByText('휴게소'));
  expect(map.zoomTo).not.toHaveBeenCalled();
  expect(map.flyTo).not.toHaveBeenCalled();
});

const restCamera: MapCamera = {
  center: [127.08, 37.5],
  zoom: 13,
  bounds: { sw: [127.07, 37.49], ne: [127.09, 37.51] },
};

it('보이는 휴게소로 한 번만 확대하고 실제로 좁아진 범위에서도 선택한다', async () => {
  requests.rest = 'visible';
  const move = renderHarness({ ...CAMERA, zoom: 8 });
  await screen.findByRole('button', { name: '솔빛휴게소' });
  fireEvent.click(screen.getByText('휴게소'));
  expect(map.flyTo).toHaveBeenCalledExactlyOnceWith({
    center: restCamera.center,
    durationMs: 200,
    zoom: 13,
  });
  expect(map.zoomTo).not.toHaveBeenCalled();
  expect(requests.paths.some((path) => path.includes('category_groups='))).toBe(false);
  move(restCamera);
  fireEvent.click(await screen.findByRole('button', { name: '솔빛휴게소' }));
  expect(screen.getByText('선택한 장소 솔빛휴게소')).toBeTruthy();
  move({ ...CAMERA, zoom: 9 });
  await waitFor(() =>
    expect(requests.paths.some((p) => p.includes('zoom=9') && p.includes('06040100'))).toBe(true),
  );
  expect(map.flyTo).toHaveBeenCalledOnce();
});

it('지도가 움직여도 연 상세와 "일부" 표시는 사라지지 않는다', async () => {
  requests.rest = 'visible';
  const move = renderHarness(CAMERA);
  fireEvent.click(screen.getByText('숲·산'));
  await screen.findAllByText('숲·산 · 일부');
  fireEvent.click(await screen.findByRole('button', { name: '솔빛휴게소' }));
  const sent = requests.paths.length;
  // 그 장소가 없는 자리로 옮긴다. 옮기는 동안에도, 새 답이 온 뒤에도 상세는 열려 있다.
  move({ ...CAMERA, bounds: { sw: [126.9, 37.4], ne: [127, 37.6] } });
  expect(screen.getAllByText('숲·산 · 일부').length).toBeGreaterThan(0);
  expect(screen.getByText('선택한 장소 솔빛휴게소')).toBeTruthy();
  await waitFor(() => expect(requests.paths.length).toBeGreaterThan(sent));
  await waitFor(() => expect(screen.queryByRole('button', { name: '솔빛휴게소' })).toBeNull());
  expect(screen.getByText('선택한 장소 솔빛휴게소')).toBeTruthy();
});

it('분류가 불명확한 묶음 대신 원래 범위를 조회하고 휴게소 묶음을 누를 때만 확대한다', async () => {
  const move = renderHarness({ ...CAMERA, zoom: 8 });
  await screen.findByText('12곳 확대');
  fireEvent.click(screen.getByText('휴게소'));
  const cluster = await screen.findByText('2곳 확대');
  const path = requests.paths.find((p) => p.includes('category_groups=06040100'))!;
  const params = new URLSearchParams(path.split('?')[1]);
  expect(params.get('bbox')).toBe('126.900,37.400,127.100,37.600');
  expect(params.get('zoom')).toBe('8');
  expect(map.flyTo).not.toHaveBeenCalled();
  expect(map.zoomTo).not.toHaveBeenCalled();
  fireEvent.click(cluster);
  expect(map.flyTo).toHaveBeenCalledExactlyOnceWith({
    center: restCamera.center,
    durationMs: 200,
    zoom: 13,
  });
  move(restCamera);
  await screen.findByRole('button', { name: '솔빛휴게소' });
});

it('낮은 줌의 정상 빈 결과는 오류가 아니고 실패 시에는 같은 범위에서 재시도한다', async () => {
  requests.rest = 'empty';
  const move = renderHarness({ ...CAMERA, zoom: 7 });
  await screen.findByText('12곳 확대');
  fireEvent.click(screen.getByText('휴게소'));
  await screen.findByText('조회 완료');
  expect(screen.queryByText('장소 다시 불러오기')).toBeNull();
  requests.rest = 'error';
  move({ ...CAMERA, zoom: 8 });
  const retry = await screen.findByText('장소 다시 불러오기');
  requests.rest = 'cluster';
  fireEvent.click(retry);
  await screen.findByText('2곳 확대');
  expect(screen.queryByText('장소 다시 불러오기')).toBeNull();
  expect(map.flyTo).not.toHaveBeenCalled();
  expect(map.zoomTo).not.toHaveBeenCalled();
});

it('묶음을 누르면 그 좌표로 이동하고 개별 장소가 보이는 줌까지 바로 확대한다', async () => {
  renderHarness({ ...CAMERA, center: [126, 36], zoom: 6 });
  fireEvent.click(await screen.findByText('12곳 확대'));
  expect(map.flyTo).toHaveBeenCalledExactlyOnceWith({
    center: [127, 37.5],
    zoom: 13,
    durationMs: 200,
  });
  expect(screen.queryByText('12곳 확대')).toBeNull();
  fireEvent.click(screen.getByText('카페'));
  expect(map.zoomTo).not.toHaveBeenCalled();
});

it('직접 확대한 직후에는 이전 묶음을 숨기고 새 범위에서만 분류를 조회한다', async () => {
  const move = renderHarness({ ...CAMERA, zoom: 7 });
  await screen.findByText('12곳 확대');
  move({ center: [128, 36], zoom: 16.5 });
  expect(screen.queryByText('12곳 확대')).toBeNull();
  fireEvent.click(screen.getByText('휴게소'));
  expect(map.zoomTo).not.toHaveBeenCalled();
  expect(map.flyTo).not.toHaveBeenCalled();
  const queries = () => requests.paths.filter((path) => path.includes('category_groups=06040100'));
  expect(queries()).toHaveLength(0);
  await waitFor(() => expect(queries()).toHaveLength(1));
  const query = new URLSearchParams(queries()[0]?.split('?')[1]);
  expect(query.get('zoom')).toBe('17');
  expect(query.get('bbox')).toBe('127.996,35.997,128.004,36.003');
});

it('이동 도중 축소로 멈추면 그 범위를 조회하고 다음 분류를 켤 때 다시 확대한다', async () => {
  const move = renderHarness({ ...CAMERA, zoom: 7 });
  await screen.findByText('12곳 확대');
  fireEvent.click(screen.getByText('숙박'));
  move({ ...CAMERA, zoom: 10 });
  fireEvent.click(screen.getByText('역'));
  expect(map.zoomTo).toHaveBeenCalledOnce();
  expect(screen.queryByText('12곳 확대')).toBeNull();
  await screen.findByText('12곳 확대');
  expect(requests.paths.find((path) => path.includes('category_groups='))).toContain('zoom=10');
  fireEvent.click(screen.getByText('음식점'));
  expect(map.zoomTo).toHaveBeenCalledTimes(2);
});

it('카메라 응답이 없어도 대기를 풀고 캐시된 묶음을 다시 쓸 수 있다', async () => {
  renderHarness({ ...CAMERA, zoom: 7 });
  await screen.findByText('12곳 확대');
  vi.useFakeTimers();
  try {
    fireEvent.click(screen.getByText('숙박'));
    fireEvent.click(screen.getByText('전체'));
    expect(screen.queryByText('12곳 확대')).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.getByText('12곳 확대')).toBeTruthy();
    fireEvent.click(screen.getByText('카페'));
    expect(map.zoomTo).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it('탐색 주유소에는 웹과 같은 브랜드·가격 순서와 유종별 낭독 이름을 전달한다', async () => {
  renderHarness(CAMERA);
  fireEvent.click(await screen.findByRole('button', { name: '주유소' }));
  const marker = await screen.findByText('주유소 마커');
  expect(marker.dataset.prices).toBe('휘 1,794|경 1,779|LPG 1,268');
  expect(marker.title).toContain(
    '고속도로알뜰 (EX-OIL) 휘발유 1,794원, 경유 1,779원, LPG 1,268원 상세 보기',
  );
});

it('추천여행지는 체크 즉시 조회하고 연속 선택과 해제, 초기화 뒤에도 일반 분류를 보존한다', async () => {
  renderHarness({ ...CAMERA, zoom: 14 });
  fireEvent.click(await screen.findByRole('button', { name: '장소' }));
  fireEvent.click(screen.getByText('추천여행지'));
  expect(screen.queryByText('지도에 적용')).toBeNull();
  const last = () =>
    new URLSearchParams(
      requests.paths
        .filter((p) => p.startsWith('/features/in-bounds'))
        .at(-1)
        ?.split('?')[1],
    );
  fireEvent.click(screen.getByText('한국관광 100선'));
  await waitFor(() => expect(last().getAll('recommendations')).toEqual(['tourism100']));
  fireEvent.click(screen.getByText('숲 여행'));
  await waitFor(() => expect(last().getAll('recommendations')).toEqual(['tourism100', 'forest']));
  fireEvent.click(screen.getByText('한국관광 100선'));
  await waitFor(() => expect(last().getAll('recommendations')).toEqual(['forest']));
  fireEvent.click(screen.getByText('초기화'));
  expect(screen.queryAllByRole('checkbox', { checked: true })).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
  expect(screen.getByRole('button', { name: '장소' }).getAttribute('aria-pressed')).toBe('true');
});
it('추천여행지와 숲·산은 하나를 켜면 다른 하나가 풀린다', async () => {
  renderHarness({ ...CAMERA, zoom: 14 });
  const last = () => {
    const path = requests.paths.filter((p) => p.startsWith('/features/in-bounds')).at(-1);
    const asked = new URLSearchParams(path?.split('?')[1]);
    return [asked.getAll('recommendations'), asked.getAll('forest_groups').length];
  };
  fireEvent.click(await screen.findByText('추천여행지'));
  fireEvent.click(screen.getByText('숲 여행'));
  await waitFor(() => expect(last()).toEqual([['forest'], 0]));
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
  fireEvent.click(screen.getByRole('button', { name: '숲·산' }));
  await waitFor(() => expect(last()).toEqual([[], 4]));
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
  fireEvent.click(screen.getByText('추천여행지'));
  fireEvent.click(screen.getByText('한국관광 100선'));
  await waitFor(() => expect(last()).toEqual([['tourism100'], 0]));
});
it('숲·산은 누르면 편의시설만 빼고 켜지고, 고른 것이 모두 숨는 확대이면 묻지 않는다', async () => {
  const move = renderHarness({ ...CAMERA, zoom: 14 });
  const forest = () =>
    new URLSearchParams(
      requests.paths
        .filter((p) => p.startsWith('/features/in-bounds'))
        .at(-1)
        ?.split('?')[1],
    ).getAll('forest_groups');
  fireEvent.click(await screen.findByRole('button', { name: '숲·산' }));
  await waitFor(() => expect(forest()).toEqual(['trail', 'forest', 'park', 'view']));
  expect(screen.getByRole('button', { name: '전체' }).getAttribute('aria-pressed')).toBe('false');
  for (const name of [/숲·정원/, /안내소/, /볼거리/])
    fireEvent.click(screen.getByRole('checkbox', { name }));
  await waitFor(() => expect(forest()).toEqual(['trail']));
  const asked = requests.paths.length;
  move({ ...CAMERA, zoom: 8 });
  expect(await screen.findByText('숲·산 · 확대')).toBeTruthy();
  expect(requests.paths).toHaveLength(asked);
  fireEvent.click(screen.getByText('초기화'));
  expect(screen.queryAllByRole('checkbox', { checked: true })).toHaveLength(0);
});
it('지연된 추천 조회는 목록을 닫아도 진행 중 표시가 남고 응답 완료 시 사라진다', async () => {
  renderHarness(CAMERA);
  let finish!: () => void;
  requests.pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  fireEvent.click(await screen.findByText('추천여행지'));
  fireEvent.click(screen.getByText('한국관광 100선'));
  expect(screen.queryByLabelText('추천여행지 적용 중')).toBeNull();
  await screen.findByLabelText('추천여행지 적용 중');
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
  expect(screen.getByLabelText('추천여행지 적용 중')).toBeTruthy();
  finish();
  await waitFor(() => expect(screen.queryByLabelText('추천여행지 적용 중')).toBeNull());
});

it('연속 확대·축소는 마지막 화면이 멈춘 뒤 100ms에 한 번만 조회한다', async () => {
  const move = renderHarness(CAMERA);
  await screen.findByText('12곳 확대');
  const paths = () => requests.paths.filter((p) => p.startsWith('/features/in-bounds'));
  const before = paths().length;
  vi.useFakeTimers();
  try {
    move({ ...CAMERA, zoom: 16 });
    await act(() => vi.advanceTimersByTimeAsync(60));
    move({ ...CAMERA, zoom: 9 });
    await act(() => vi.advanceTimersByTimeAsync(99));
    expect(paths()).toHaveLength(before);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(paths()).toHaveLength(before + 1);
    expect(paths().at(-1)).toContain('zoom=9');
  } finally {
    vi.useRealTimers();
  }
});
