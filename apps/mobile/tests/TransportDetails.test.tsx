import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent } from '@testing-library/react';
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ApiError } from '@pinvi/api-client';
import { TransportMenus } from '../components/RecommendedMenus';
import { PlaceTransport } from '../components/TransportInsights';
import { PlaceDetailCardSchema } from '@pinvi/schemas';

const request = vi.hoisted(() => vi.fn());
vi.mock('react-native-svg', () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Path: ({ d }: { d: string }) => <span data-testid="price-path">{d}</span>,
}));
vi.mock('../lib/api', () => ({ apiClient: { request } }));
vi.mock('../components/PlaceSources', () => ({ PlaceSources: () => null }));

beforeEach(() => {
  request.mockReset();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T08:00:00+09:00'));
});
afterEach(() => vi.useRealTimers());

function mount(panel: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{panel}</QueryClientProvider>);
}
function place(card: object) {
  const info = {
    place: PlaceDetailCardSchema.parse({
      kind: 'place',
      feature_id: 'here',
      name: '중앙역',
      ...card,
    }),
    menuRef: null,
    airport: null,
  };
  return <PlaceTransport info={info} name="중앙역" />;
}

const station = {
  item: {
    layer: 'fuel_station',
    feature_id: 'state',
    natural_key: ' UNI ',
    prices: [
      { product_code: 'B027', price: 1700 },
      { product_code: 'D047', price: 1600 },
    ],
  },
  fuel_insights_available: true,
};
const trend = {
  items: [
    { product_code: 'B027', price: null, observed_at: '2026-12-26T16:00:00Z' },
    { product_code: 'B027', price: 1700, observed_at: '2026-12-27T16:00:00Z' },
    { product_code: 'D047', price: 1600, observed_at: '2026-12-27T15:00:00Z' },
  ],
};
function comparison(product_code: string) {
  return {
    distribution: {
      product_code,
      station: {
        price: 1700,
        comparisons: [
          {
            scope: 'sigungu',
            label: '중구',
            grade: 'A',
            grade_label: '저렴',
            sufficient: true,
            difference: -10,
          },
        ],
      },
      sigungu: {
        label: '중구',
        sufficient: true,
        station_count: 3,
        minimum_price: 1650,
        average_price: 1680,
        maximum_price: 1700,
        histogram: [{ start: 1650, end: 1700, count: 3 }],
      },
    },
  };
}
it('상태 ID로 상세를 조회하고 오피넷 키로 비교하며 유종이 바뀌면 이력은 다시 부르지 않는다', async () => {
  request.mockImplementation(async (path: string) => {
    if (path.endsWith('/state')) return station;
    if (path.endsWith('price-history')) return trend;
    return comparison(path.endsWith('D047') ? 'D047' : 'B027');
  });
  mount(<TransportMenus layer="fuel_station" featureId="state" />);
  fireEvent.click(await screen.findByText('중구 가격 분포'));
  expect(screen.getByText(/이하 · 3곳 · 이 주유소/)).toBeTruthy();
  expect(screen.getByText(/A 저렴 · 평균 -10원/)).toBeTruthy();
  fireEvent.click(await screen.findByText('관측값 표 · 1건'));
  expect(screen.getByText('2026-12-28 01:00 · 1,700원/L')).toBeTruthy();
  fireEvent.click(screen.getByText('경유'));
  await screen.findByText(/경유 최근 30일 1건/);
  expect(request.mock.calls.map(([path]) => path)).toEqual([
    '/transport/fuel-stations/state',
    '/transport/fuel-stations/opinet/UNI/price-distribution',
    '/transport/fuel-stations/opinet/UNI/price-history',
    '/transport/fuel-stations/opinet/UNI/price-distribution?product_code=D047',
  ]);
});
it('제공 플래그가 꺼진 주유소·역·항구는 추가 조회하지 않는다', async () => {
  request.mockResolvedValue({ ...station, fuel_insights_available: false });
  mount(
    <>
      <TransportMenus showFuel layer="fuel_station" featureId="state" />
      {place({
        transport_ref: { kind: 'ferry_port', source: 'ports', port_id: '1', port_key: 'p' },
      })}
      {place(rail('one', false))}
    </>,
  );
  await screen.findByText('1,700원/L');
  expect(request).toHaveBeenCalledTimes(1);
});

function rail(id: string, enabled = true) {
  return {
    kind: 'place',
    station_timetable_available: enabled,
    transport_ref: {
      kind: 'rail_station',
      anchor_identity_key: id,
      lines: [
        { source: 'rail', identity_key: 'blocked', timetable_supported: false },
        { source: 'rail', identity_key: id, line_name: '2호선', timetable_supported: true },
      ],
    },
  };
}
const detail = {
  station_name: '중앙',
  routes: [
    {
      route_code: '2',
      previous: { stops: [] },
      next: {
        stops: [
          {
            station_name: '시청(본관)',
            identity_key: 'two',
            place: { feature_id: 'city', coord: null },
          },
        ],
      },
    },
  ],
  amenities: [
    {
      code: 'elevator',
      name: '승강기',
      items: [{ ground: '지하', floor: '2', exit_number: '3', operation_status: '미운행' }],
      reference_date: '2025-12-31',
    },
    { code: 'toilet', name: '화장실', items: [] },
  ],
};
it(
  '지원 노선만 불러오고 시설 원문과 인접역을 표시하며 돌아오면 원래 노선을 복원한다',
  { timeout: 15000 },
  async () => {
    const waitForStation = { timeout: 5000 };
    request.mockImplementation(async (path: string) => {
      if (path.startsWith('/features/')) return rail('two');
      if (path.includes('timetable')) return { groups: [], status: 'not_collected' };
      return path.endsWith('two')
        ? {
            station_name: '시청',
            routes: [],
            amenities: [
              { code: 'customer_center', name: '시청역 고객센터', items: [{ floor: '1' }] },
            ],
          }
        : detail;
    });
    mount(place(rail('one')));
    fireEvent.click(await screen.findByText(/승강기 · 지하 2층/, {}, waitForStation));
    expect(screen.getByText('3번 출구')).toBeTruthy();
    expect(screen.getByText(/화장실 · 자료 없음/)).toBeTruthy();
    expect(screen.getByText(/기준일 2025년 12월 31일/)).toBeTruthy();
    fireEvent.click(screen.getByText('시청'));
    // 장소 카드와 노선 상세가 차례로 도착한 뒤에만 나타나는 시설을 기다린다.
    await screen.findByText(/시청역 고객센터/, {}, waitForStation);
    expect(request.mock.calls.map(([path]) => path)).toContain(
      '/transport/rail-stations/detail?identity_key=two',
    );
    fireEvent.click(screen.getByText('이전 역으로 · 중앙역'));
    await screen.findByText(/승강기 · 지하 2층/, {}, waitForStation);
    expect(screen.queryByText(/시청역 고객센터/)).toBeNull();
    expect(request.mock.calls.every(([path]) => !path.includes('blocked'))).toBe(true);
  },
);

const port = {
  ferry_timetable_available: true,
  transport_ref: { kind: 'ferry_port', source: 'ports', port_id: '1', port_key: 'P' },
};
const boat = {
  destinations: [{ port_name: '섬', fare_krw: null }],
  forecast_status: 'unknown',
  departure_time: '2026-12-28T08:30:00+09:00',
};
const schedule = {
  service_date: '2026-12-28',
  status: 'available',
  departures: [
    {
      ...boat,
      departure_time: '2026-12-28T08:10:00+09:00',
      forecast_status: 'not_operating',
      forecast_reason: '풍랑',
    },
    boat,
  ],
};
it('결항을 다음 배에서 제외하고 한국 날짜로 다른 날만 추가 조회한다', async () => {
  request
    .mockResolvedValueOnce(schedule)
    .mockResolvedValueOnce({ status: 'not_collected', departures: [] });
  mount(place(port));
  await screen.findByText('08:30 · 30분 뒤 · 요금 정보 없음');
  expect(screen.getByText('결항 08:10 (풍랑)')).toBeTruthy();
  fireEvent.click(screen.getByText('전체 시간표'));
  expect(screen.getByText('결항 풍랑')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText(/내일 29일/));
  await screen.findByText(/이날 시간표를 아직/);
  expect(request).toHaveBeenLastCalledWith(
    '/transport/ferry-ports/timetable?port_key=P&date=2026-12-29',
    expect.anything(),
  );
  fireEvent.click(screen.getByText(/오늘 28일/));
  expect(screen.getByText('결항 풍랑')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(2);
});
it('일시 장애는 재시도하고 등록된 배편이 없는 날을 구별한다', async () => {
  request
    .mockRejectedValueOnce(new ApiError('UNAVAILABLE', '일시 장애', 503))
    .mockResolvedValueOnce({ ...schedule, status: 'no_departures', departures: [] });
  mount(place(port));
  fireEvent.click(await screen.findByText('다시 시도'));
  await screen.findByText('오늘은 등록된 배편이 없어요.');
});
