import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { VWorldTokenQuery } from '../lib/vworldToken';
import { TripMapPanel } from '../components/TripMap';

const places = vi.hoisted(() => ({
  items: [] as { feature_id: string; same_feature_ids?: string[] }[],
  picked: undefined as { feature_id: string; same_feature_ids?: string[] } | undefined,
  close: vi.fn(() => {
    places.picked = undefined;
  }),
}));
vi.mock('../components/ExplorePlaces', () => ({
  ExploreSelection: () => null,
  useExplorePlaces: () => ({
    markers: places.items.map((item) => ({ id: 'feature:' + item.feature_id })),
    items: places.items,
    clusters: [],
    feature: places.picked,
    closeFeature: places.close,
  }),
}));
vi.mock('../components/VWorldMap', () => ({
  VWorldMapView: ({ markers }: { markers: { id: string }[] }) => (
    <div data-testid="canvas">{markers.map((marker) => marker.id).join(' ')}</div>
  ),
}));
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

it('담은 곳은 그 번호나 그 번호를 대신하는 표시로 다시 그리지 않는다', () => {
  places.items = [
    { feature_id: 'saved' },
    { feature_id: 'shown', same_feature_ids: ['tour', 'saved'] },
    { feature_id: 'other', same_feature_ids: ['tour'] },
    { feature_id: 'old-api' },
  ];
  // 고른 표시가 지도에서 빠지면 카드도 닫는다.
  places.picked = places.items[1];
  render(
    <TripMapPanel
      points={[]}
      savedFeatures={new Set(['saved'])}
      selectedPoiId={null}
      focus={null}
      onSelectPoi={vi.fn()}
      vworldToken={
        {
          isSuccess: true,
          data: { api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 },
        } as VWorldTokenQuery
      }
      collapsed={false}
      onToggleCollapsed={vi.fn()}
      width={390}
      height={260}
    />,
  );
  expect(screen.getByTestId('canvas').textContent).toBe('feature:other feature:old-api');
  expect(places.close).toHaveBeenCalledOnce();
});
