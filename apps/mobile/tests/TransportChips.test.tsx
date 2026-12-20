import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapCamera } from '../lib/cameraBbox';

const requests = vi.hoisted(() => ({ paths: [] as string[] }));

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
      return { layers: [] };
    },
  },
}));

const { useExplorePlaces } = await import('../components/ExplorePlaces');
const { TransportChips, useMobileTransport } = await import('../components/TransportLayers');

const CAMERA: MapCamera = {
  center: [127, 37.5],
  zoom: 12,
  bounds: { sw: [126.9, 37.4], ne: [127.1, 37.6] },
};

function Harness({ camera }: { camera: MapCamera | null }) {
  const state = useMobileTransport(camera);
  const places = useExplorePlaces(state.bbox, state.zoom, state.enabled.size > 0);
  return (
    <>
      <TransportChips state={state} places={places} />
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
