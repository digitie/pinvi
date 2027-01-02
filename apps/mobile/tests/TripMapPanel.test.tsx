import type { TripTransportState } from '../lib/useTripTransport';
import { transportMarkerId } from '@pinvi/domain';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { PlatformMarkerItem } from '../components/VWorldMap.types';
import type { VWorldTokenQuery } from '../lib/vworldToken';
import { TripMapPanel } from '../components/TripMap';

const route = vi.hoisted(() => ({ focused: true }));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,
  useIsFocused: () => route.focused,
}));

const places = vi.hoisted(() => ({
  items: [] as { feature_id: string; same_feature_ids?: string[] }[],
  picked: undefined as { feature_id: string; same_feature_ids?: string[] } | undefined,
  close: vi.fn(() => {
    places.picked = undefined;
  }),
}));
vi.mock('../components/ExploreSearch', () => ({
  ExploreSearch: ({ choose }: { choose: (row: unknown) => void }) => (
    <button onClick={() => choose({ name: '검색 위치', coord: { lon: 128, lat: 37 } })}>
      결과 선택
    </button>
  ),
}));
vi.mock('../components/ExplorePlaces', () => ({
  ExploreSelection: () => (places.picked ? <div>{places.picked.feature_id}</div> : null),
  useExplorePlaces: () => ({
    markers: places.items.map((item, index) => ({
      coordinate: [127 + index, 37],
      id: 'feature:' + item.feature_id,
      label: item.feature_id,
    })),
    items: places.items,
    clusters: [],
    feature: places.picked,
    closeFeature: places.close,
    press: vi.fn(),
  }),
}));
vi.mock('../components/VWorldMap', () => ({
  VWorldMapView: ({
    markers,
    onFeaturePress,
  }: {
    markers: PlatformMarkerItem[];
    onFeaturePress?: (marker: PlatformMarkerItem) => void;
  }) => (
    <div data-testid="canvas">
      {markers.map((marker) => (
        <button
          key={marker.id}
          onClick={() => onFeaturePress?.(marker)}
          aria-label={marker.ariaLabel}
          aria-pressed={marker.selected}
          data-z={marker.zIndex}
          data-brand={marker.fuel?.brand?.logo}
          data-prices={marker.fuel?.priceLines.join('|')}
        >
          {marker.label}
        </button>
      ))}
    </div>
  ),
}));
vi.mock('../components/TransportLayers', () => ({ TransportItemCard: () => null }));
vi.mock('../lib/poiWeather', () => ({ usePoiWeatherPeekAll: () => () => null }));

it('전체 지도 검색 결과를 지도에 표시하고 검색을 닫는다', () => {
  const onSearch = vi.fn();
  render(
    <TripMapPanel
      fullscreen
      search={{}}
      onSearch={onSearch}
      points={[]}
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
      width={393}
      height={851}
    />,
  );
  fireEvent.click(screen.getByText('결과 선택'));
  expect(onSearch).toHaveBeenCalledWith(null, true);
  expect(within(screen.getByTestId('canvas')).getByText('검색 위치')).toBeTruthy();
  fireEvent.click(screen.getByText('장소·주소 검색'));
  expect(onSearch).toHaveBeenLastCalledWith({});
});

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
  expect(screen.getByLabelText('불러오는 중')).toBeTruthy();
  rerender(
    panel({
      isSuccess: true,
      data: { api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 },
    }),
  );
  expect(screen.getByTestId('canvas')).toBeTruthy();
  expect(screen.queryByText(/장소가 없습니다/)).toBeNull();
  route.focused = false;
  const ready = panel({
    isSuccess: true,
    data: { api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 },
  });
  rerender(ready);
  expect(screen.queryByTestId('canvas')).toBeNull();
  route.focused = true;
  rerender(<TripMapPanel {...ready.props} />);
  expect(screen.getByTestId('canvas')).toBeTruthy();
  // 키를 다시 받지 못해도 보던 지도는 둔다.
  rerender(panel({ ...ready.props.vworldToken, isSuccess: false, isError: true }));
  expect(screen.getByTestId('canvas')).toBeTruthy();
  rerender(panel({ isError: true, isLoadingError: true }));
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
  expect(
    within(screen.getByTestId('canvas'))
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label')),
  ).toEqual(['other', 'old-api']);
  expect(screen.getByTestId('canvas').textContent).toBe('');
  expect(places.close).toHaveBeenCalledOnce();
});

it('주변 장소는 카드에만 이름을 쓰고 선택한 핀을 위로 올린다', () => {
  places.items = [{ feature_id: '솔숲' }, { feature_id: '바다' }];
  places.picked = places.items[0];
  render(
    <TripMapPanel
      points={[]}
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
  const active = screen.getByRole('button', { name: '솔숲', pressed: true });
  const other = screen.getByRole('button', { name: '바다', pressed: false });
  expect(Number(active.dataset.z)).toBeGreaterThan(Number(other.dataset.z));
  expect(screen.getAllByText('솔숲')).toHaveLength(1);
  expect(active.textContent).toBe('');
});

it('여행 근처 주유소에 브랜드와 판매 가격을 붙인다', () => {
  places.items = [];
  places.picked = undefined;
  const id = transportMarkerId('fuel_station', 'f');
  const transport = {
    visible: false,
    markers: [{ id, coordinate: [127, 37], ariaLabel: '솔빛' }],
    results: [
      {
        status: 'ok',
        layer: 'fuel_station',
        items: [
          {
            layer: 'fuel_station',
            feature_id: 'f',
            coord: { lon: 127, lat: 37 },
            name: '솔빛',
            brand_code: 'SOL',
            prices: [{ product_code: 'B027', product_key: 'gasoline', price: 1833 }],
          },
        ],
      },
    ],
  } as unknown as TripTransportState;
  render(
    <TripMapPanel
      points={[]}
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
      transport={transport}
    />,
  );
  const button = screen.getByRole('button', { name: /솔빛 S-OIL/ });
  expect(button.dataset.brand).toBe('soil.gif');
  expect(button.dataset.prices).toBe('휘 1,833');
});

it('공유 지도에서 핀을 선택하고 미리보기를 닫아도 지도는 유지된다', () => {
  const select = vi.fn();
  render(
    <TripMapPanel
      points={[
        {
          poiId: 'p',
          featureId: null,
          dayIndex: 2,
          title: '경포대',
          lon: 128,
          lat: 37,
          color: '#000000',
          markerColor: 'P-02',
          labelColor: '#ffffff',
          markerSource: 'fallback',
          icon: 'cafe',
          category: null,
          kind: null,
          featureResolutionState: 'not_linked',
        },
      ]}
      selectedPoiId="p"
      focus={null}
      onSelectPoi={select}
      vworldToken={
        {
          isSuccess: true,
          data: { api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 },
        } as VWorldTokenQuery
      }
      collapsed={false}
      onToggleCollapsed={vi.fn()}
      width={320}
      height={260}
    />,
  );
  const canvas = screen.getByTestId('canvas');
  fireEvent.click(within(canvas).getByRole('button', { name: '경포대' }));
  expect(select).toHaveBeenCalledWith('p');
  expect(screen.getByTestId('trip-map-preview').textContent).toContain('2일차 · 경포대');
  fireEvent.click(screen.getByLabelText('장소 미리보기 닫기'));
  expect(screen.queryByTestId('trip-map-preview')).toBeNull();
  expect(screen.getByTestId('canvas')).toBe(canvas);
});
