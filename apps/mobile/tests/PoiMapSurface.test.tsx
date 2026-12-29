import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { PoiMapSurface, type PoiTarget, type TripPoiTarget } from '../components/PoiMapSurface';

const mock = vi.hoisted(() => ({
  get: vi.fn(),
  listPage: vi.fn(),
  create: vi.fn(),
  request: vi.fn(),
  alert: vi.fn(),
  os: 'android',
  point: [128.9, 37.8],
}));
vi.mock('@react-native-picker/picker', () => ({
  Picker: Object.assign(
    ({
      children,
      prompt,
      selectedValue,
      onValueChange,
    }: {
      children: React.ReactNode;
      prompt: string;
      selectedValue: string;
      onValueChange: (value: string) => void;
    }) => (
      <select
        aria-label={prompt}
        value={selectedValue}
        onChange={(e) => onValueChange(e.target.value)}
      >
        {children}
      </select>
    ),
    { Item: 'option' },
  ),
}));
vi.mock('../components/MapSurface', () => ({ MapSurface: () => <div>map</div> }));
vi.mock('../lib/api', () => ({
  apiClient: { request: mock.request },
  api: { trips: { get: mock.get, listPage: mock.listPage }, pois: { create: mock.create } },
}));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: 'u' } }) }));
vi.mock('react-native', async (importOriginal) => {
  const rn = await importOriginal<typeof import('react-native')>();
  return {
    ...rn,
    Platform: {
      ...rn.Platform,
      get OS() {
        return mock.os;
      },
    },
    Alert: { alert: mock.alert },
    View: ({
      onLongPress,
      ...props
    }: React.ComponentProps<typeof rn.View> & { onLongPress?: (event: unknown) => void }) =>
      onLongPress ? (
        <div>
          <button onClick={() => onLongPress({ nativeEvent: { lngLat: mock.point } })}>
            long press
          </button>
          {props.children}
        </div>
      ) : (
        <rn.View {...props} />
      ),
  };
});
const view = {
  trip: { trip_id: 't', owner_user_id: 'u', title: '강릉 여행' },
  companions: [],
  days: [
    { day_index: 1, pois: [] },
    { day_index: 3, pois: [{ sort_order: 'a' }] },
  ],
};
const target = {
  userId: 'u',
  tripId: 't',
  tripTitle: '강릉 여행',
  initialDay: 3,
  days: view.days,
} as TripPoiTarget;
function mount(destination?: PoiTarget) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PoiMapSurface target={destination} mapRef={null} apiKey="test" markers={[]} />
    </QueryClientProvider>,
  );
}
const click = async (text: string) => fireEvent.click(await screen.findByText(text));
beforeEach(() => {
  vi.resetAllMocks();
  mock.os = 'android';
  mock.point = [128.9, 37.8];
  mock.get.mockResolvedValue(view);
  mock.listPage.mockResolvedValue({ items: [view.trip], has_more: false });
  mock.request.mockResolvedValue({
    candidates: [{ address: { road: '강릉시 해안로' }, source: 'map', distance_m: 4 }],
  });
  mock.create.mockResolvedValue({});
});
it('uses the trip map day and native longitude/latitude, then confirms before adding', async () => {
  mount(target);
  await click('long press');
  await screen.findByText(/강릉시 해안로/);
  expect(mock.request.mock.calls[0]?.[0]).toContain('coord_source=map_pick');
  expect(mock.listPage).not.toHaveBeenCalled();
  expect(mock.create).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('카테고리'), { target: { value: '02020000' } });
  await click('개인 장소');
  await click('장소 추가');
  await waitFor(() =>
    expect(mock.create).toHaveBeenCalledWith(
      't',
      expect.objectContaining({
        day_index: 3,
        sort_order: 'am',
        source: 'manual',
        is_private: true,
        feature_snapshot: expect.objectContaining({
          coord: { lon: 128.9, lat: 37.8 },
          category: '02020000',
          address_label: '강릉시 해안로',
        }),
      }),
    ),
  );
});
it('explore picks an editable trip and day and allows a name when reverse lookup fails', async () => {
  mock.request.mockRejectedValue(new Error('offline'));
  mount({ userId: 'u' });
  await click('long press');
  await click('강릉 여행');
  await screen.findByText(/주소를 조회하지/);
  await click('3일차');
  fireEvent.change(screen.getByLabelText('장소 이름'), { target: { value: '전망대' } });
  await click('장소 추가');
  await waitFor(() =>
    expect(mock.create).toHaveBeenCalledWith(
      't',
      expect.objectContaining({
        day_index: 3,
        feature_snapshot: expect.objectContaining({
          name: '전망대',
          coord: { lon: 128.9, lat: 37.8 },
        }),
      }),
    ),
  );
});
it('blocks read-only trips in explore and checks permission again before creating', async () => {
  const readOnly = { ...view, trip: { ...view.trip, owner_user_id: 'other' } };
  mock.get
    .mockResolvedValueOnce(readOnly)
    .mockResolvedValueOnce(view)
    .mockResolvedValueOnce(readOnly);
  mount({ userId: 'u' });
  await click('long press');
  await click('강릉 여행');
  await screen.findByText(/편집할 권한이 없습니다/);
  expect(mock.request).not.toHaveBeenCalled();
  await click('다른 여행 선택');
  await click('강릉 여행');
  await screen.findByText(/강릉시 해안로/);
  await click('장소 추가');
  await waitFor(() => expect(mock.get).toHaveBeenCalledTimes(3));
  expect(mock.create).not.toHaveBeenCalled();
});
it('ignores out of range points and does not register on shared or non-Android maps', async () => {
  const shared = mount();
  expect(screen.queryByText('long press')).toBeNull();
  shared.unmount();
  mock.os = 'ios';
  const ios = mount(target);
  expect(screen.queryByText('long press')).toBeNull();
  ios.unmount();
  mock.os = 'android';
  mock.point = [37, 128];
  mount(target);
  await click('long press');
  expect(mock.alert).toHaveBeenCalledOnce();
  expect(mock.request).not.toHaveBeenCalled();
});
