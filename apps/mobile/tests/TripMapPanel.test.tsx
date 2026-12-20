import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { VWorldTokenQuery } from '../lib/vworldToken';
import { TripMapPanel } from '../components/TripMap';

vi.mock('../components/ExplorePlaces', () => ({
  ExploreSelection: () => null,
  useExplorePlaces: () => ({ markers: [], items: [], clusters: [] }),
}));
vi.mock('../components/VWorldMap', () => ({ VWorldMapView: () => <div data-testid="canvas" /> }));
vi.mock('../components/TransportLayers', () => ({ TransportItemCard: () => null }));
vi.mock('../lib/poiWeather', () => ({ usePoiWeatherPeekAll: () => () => null }));

it('여행 장소가 없어도 안내를 덮지 않고 지도 로딩과 실패 시 재시도는 유지한다', () => {
  const refetch = vi.fn();
  const panel = (query: Partial<VWorldTokenQuery>) => (
    <TripMapPanel
      points={[]}
      selectedPoiId={null}
      focus={null}
      onSelectPoi={vi.fn()}
      vworldToken={{ refetch, ...query } as VWorldTokenQuery}
      collapsed={false}
      onToggleCollapsed={vi.fn()}
      width={390}
      height={260}
    />
  );
  const { rerender } = render(panel({ isPending: true }));
  expect(screen.getByText(/지도 키 발급 중/)).toBeTruthy();
  rerender(
    panel({
      isSuccess: true,
      data: { api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 },
    }),
  );
  expect(screen.getByTestId('canvas')).toBeTruthy();
  expect(screen.queryByText(/장소가 없습니다/)).toBeNull();
  rerender(panel({ isError: true }));
  fireEvent.click(screen.getByText('다시 시도'));
  expect(refetch).toHaveBeenCalledOnce();
});
