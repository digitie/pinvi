import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapCamera } from '../lib/cameraBbox';

const requests = vi.hoisted(() => ({
  paths: [] as string[],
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
      if (path.startsWith('/features/in-bounds'))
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
  zoom: 12,
  bounds: { sw: [126.9, 37.4], ne: [127.1, 37.6] },
};

function Harness({ camera }: { camera: MapCamera | null }) {
  const state = useMobileTransport(camera);
  const places = useExplorePlaces(state.bbox, state.zoom, true);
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
      {state.markers.map((m) => (
        <button key={m.id} onClick={() => selection.press(m.id, null)}>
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
  return render(
    <QueryClientProvider client={client}>
      <Harness camera={camera} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  requests.paths = [];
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
    expect(requests.paths.find((p) => p.includes('markers-in-bounds'))).toContain('min_lon=');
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
  fireEvent.click(screen.getByText('주차·충전 검색'));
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
  renderHarness(CAMERA);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const lastQuery = () =>
    new URLSearchParams(
      requests.paths
        .filter((path) => path.startsWith('/features/in-bounds'))
        .at(-1)
        ?.split('?')[1],
    );
  click('휴게소');
  click('역');
  await waitFor(() =>
    expect(lastQuery().getAll('category_groups')).toEqual(['06030300', '06030200', '06040100']),
  );
  click('장소');
  await waitFor(() => expect(lastQuery().getAll('kinds')).toEqual(['place']));
  expect(lastQuery().has('category_groups')).toBe(false);
});
