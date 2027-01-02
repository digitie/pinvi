import { Linking } from 'react-native';
import { restAreaFood } from './fixtures/restAreaFood';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ApiError } from '@pinvi/api-client';
import { TransportItemCard } from '../components/TransportLayers';
import { TransportMenus } from '../components/RecommendedMenus';
import { PlaceTransport } from '../components/TransportInsights';
import { PlaceDetailCardSchema } from '@pinvi/schemas';

vi.mock('expo-router', () => ({
  useIsFocused: () => true,
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('../lib/accountWeb', () => ({ accountWebOrigin: () => 'https://pinvi.example.test' }));
const request = vi.hoisted(() => vi.fn());
vi.mock('react-native-svg', () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Path: ({ d }: { d: string }) => <span data-testid="price-path">{d}</span>,
}));
/** 항구에 덧붙이는 자료의 답. 정하지 않으면 없는 항구다. */
const supplement = vi.hoisted(() => vi.fn(async (): Promise<unknown> => Promise.reject()));
vi.mock('../lib/api', () => ({
  apiClient: {
    request: (path: string, ...rest: unknown[]) =>
      path.includes('/ferry-ports/supplement') ? supplement() : request(path, ...rest),
  },
}));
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
  expect(screen.getByLabelText(/A 저렴 · 평균 -10원/)).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: '관측값 표 · 2건' }));
  expect(screen.getByText('2026-12-28 01:00')).toBeTruthy();
  expect(screen.getByText('경유 · 1,600원/L')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '경유' }));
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
    fireEvent.click(await screen.findByLabelText(/승강기 · 지하 2층/, {}, waitForStation));
    expect(screen.getByText('3번 출구')).toBeTruthy();
    expect(screen.getByLabelText(/화장실 · 자료 없음/)).toBeTruthy();
    expect(screen.getByText(/기준일 2025년 12월 31일/)).toBeTruthy();
    fireEvent.click(screen.getByText('시청'));
    // 장소 카드와 노선 상세가 차례로 도착한 뒤에만 나타나는 시설을 기다린다.
    await screen.findByText(/시청역 고객센터/, {}, waitForStation);
    expect(request.mock.calls.map(([path]) => path)).toContain(
      '/transport/rail-stations/detail?identity_key=two',
    );
    fireEvent.click(screen.getByText('이전 역으로 · 중앙역'));
    await screen.findByLabelText(/승강기 · 지하 2층/, {}, waitForStation);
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
it('들르는 항구와 시설을 접어 보이고 차량 대수와 안내 링크를 적는다', async () => {
  supplement.mockResolvedValueOnce({
    port_key: 'P',
    port_name: '인천',
    routes: [
      {
        licensed_route_code: 'A',
        licensed_route_name: '인천 - 덕적도',
        recently_operated: true,
        monthly: [
          {
            month: '202611',
            planned_sailings: 60,
            operated_sailings: 51,
            weather_cancellations: null,
          },
        ],
        services: [
          {
            name: null,
            stops: [
              { port_name: '인천', stops_forward: true, stops_reverse: true },
              { port_name: '소이작', stops_forward: false, stops_reverse: true },
            ],
          },
        ],
      },
    ],
    facilities: [],
    collected_at: { routes: '2026-12-20T00:00:00Z', route_monthly: null },
  });
  request.mockResolvedValueOnce({
    ...schedule,
    departures: [{ ...boat, vehicle_capacity: 40, booking_url: 'https://example.com/book' }],
    notices: [
      {
        title: '인천 여객선 운임 지원',
        provider: '인천광역시',
        url: 'https://example.com/fare',
        checked_on: '2026-12-20',
      },
    ],
  });
  mount(place(port));
  expect(await screen.findByLabelText(/들르는 항구 · 최근 1년 안에 다닌 항로 1개/)).toBeTruthy();
  expect(screen.getByText(/소이작/).parentElement!.textContent).toContain('(올 때만)');
  fireEvent.click(screen.getByText('달마다 보기'));
  expect(screen.getByText('2026년 11월')).toBeTruthy();
  expect(screen.queryByText('항구 시설')).toBeNull();
  expect(screen.getByLabelText(/인천 뱃삯 지원/)).toBeTruthy();
  fireEvent.click(screen.getByText('전체 시간표'));
  expect(screen.getByText('차량 40대까지 싣는 배')).toBeTruthy();
  expect(screen.getByText('예약 사이트')).toBeTruthy();
});
it('일시 장애는 재시도하고 등록된 배편이 없는 날을 구별한다', async () => {
  request
    .mockRejectedValueOnce(new ApiError('UNAVAILABLE', '일시 장애', 503))
    .mockResolvedValueOnce({ ...schedule, status: 'no_departures', departures: [] });
  mount(place(port));
  fireEvent.click(await screen.findByText('다시 시도'));
  await screen.findByText('오늘은 등록된 배편이 없어요.');
});

const area = {
  layer: 'rest_area',
  feature_id: 'area',
  route_name: '경부고속도로',
  direction: '부산',
  has_gas_station: true,
  has_ev_charger: false,
  fuel_prices: [
    {
      service_area_name: '서울만남(부산)주유소',
      direction: '하',
      oil_company: 'AD',
      observed_at: '2026-12-28T06:00:00+09:00',
      gasoline_price: 1794,
      diesel_price: 0,
    },
    {
      direction: '서울',
      oil_company: 'GS칼텍스',
      observed_at: '2026-12-10T06:00:00+09:00',
      gasoline_price: 1780,
      lpg_price: 990,
    },
  ],
};
it('휴게소는 방향별로 가격과 관측 시각을 구분하고 공식 메뉴를 표시한다', async () => {
  request.mockResolvedValue({
    item: area,
    fuel_price_freshness: { stale: true },
    food: {
      ...restAreaFood,
      price_min: 5000,
      price_max: 9000,
      price_median: 7000,
      menus: [{ name: '비빔밥', tags: ['best'], season: 'summer', price: 9000 }],
      menu_updated_on: '2026-12-20',
    },
  });
  mount(<TransportMenus showFuel layer="rest_area" featureId="area" />);
  await screen.findByText('부산 방향');
  expect(screen.getByText('휴게소 주유·먹거리')).toBeTruthy();
  const blocks = screen.getAllByTestId('rest-area-station');
  expect(blocks).toHaveLength(2);
  expect(
    screen.getByText('경부고속도로 (부산 방향)').compareDocumentPosition(blocks[0]!) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(blocks[0]?.textContent).toContain('1,794원/L');
  expect(blocks[0]?.textContent).not.toMatch(/경유|오래됨/);
  expect(blocks[1]?.textContent).toMatch(/서울 방향.*오래됨.*1,780원.*990원/);
  expect(screen.getByText(/유가 정보가 늦게/)).toBeTruthy();
  expect(screen.getByText('경부고속도로 (부산 방향)')).toBeTruthy();
  expect(screen.getByText('대표·여름')).toBeTruthy();
  expect(screen.getByText('9,000원')).toBeTruthy();
  expect(screen.getByText(/가격대 5,000~9,000원 · 중앙 7,000원/)).toBeTruthy();
  expect(screen.getByText(/메뉴 갱신 2026-12-20/)).toBeTruthy();
  fireEvent.click(screen.getByText('데이터 출처'));
  expect(screen.getByText('고속도로 휴게소 유가 정보 · 한국도로공사')).toBeTruthy();
});
it('유가가 없는 휴게소도 대표·계절 메뉴를 따로 펼친다', async () => {
  const list = Array.from({ length: 7 }, (_, i) => ({ name: '음식' + i, tags: [] }));
  request.mockResolvedValue({
    item: { ...area, fuel_prices: [], has_gas_station: false },
    food: {
      ...restAreaFood,
      menus: undefined,
      featured: list,
      seasonal: [{ name: '떡국', season: 'winter', tags: [] }],
    },
  });
  mount(<TransportMenus showFuel layer="rest_area" featureId="area" />);
  await screen.findByText('이 휴게소에는 주유소가 없습니다.');
  expect(screen.queryByText('음식6')).toBeNull();
  fireEvent.click(screen.getByText('1개 더 보기'));
  expect(screen.getByText('음식6')).toBeTruthy();
  expect(screen.getByText('겨울')).toBeTruthy();
  expect(screen.getAllByText('가격 정보 없음')).toHaveLength(8);
});
it('주유소에는 연결된 휴게소명과 거리를 표시하고 동일 가격의 등급만 붙인다', async () => {
  const data = comparison('B027');
  request.mockImplementation(async (path: string) =>
    path.endsWith('/state')
      ? { ...station, food: { ...restAreaFood, paired_distance_m: 15.6 } }
      : path.endsWith('price-history')
        ? trend
        : {
            distribution: {
              ...data.distribution,
              station: {
                ...data.distribution.station,
                product_grades: [
                  { product_code: 'B027', price: 1700, grade: 'A', grade_label: '저렴' },
                  { product_code: 'D047', price: 999, grade: 'B' },
                ],
              },
            },
          },
  );
  mount(<TransportMenus showFuel layer="fuel_station" featureId="state" />);
  await screen.findByText('A 저렴');
  expect(screen.getByText(restAreaFood.rest_area_name + ' 먹거리')).toBeTruthy();
  expect(screen.getByText('이 주유소가 있는 휴게소 · 16m')).toBeTruthy();
  expect(screen.getByTestId('transport-fuel-price-D047').textContent).not.toContain('B');
});

function mountStationMarker() {
  return mount(
    <TransportItemCard
      item={{
        layer: 'fuel_station',
        feature_id: 'state',
        category: '06020000',
        marker_icon: 'fuel',
        marker_color: 'P-08',
        coord: { lon: 127, lat: 37 },
        name: '지도 주유소',
        address: { road: '서울로', jibun: null },
        brand_name: '마커 상표',
        prices: [
          {
            product_key: 'gasoline',
            product_code: 'B027',
            product_name: '휘발유',
            price: 1689,
            collected_at: '2026-12-27T16:00:00Z',
          },
        ],
      }}
      state={{ results: [], receivedAt: null }}
      onClose={vi.fn()}
    />,
  );
}

it('주유소 마커 가격을 즉시 표시하고 상세와 등급이 도착하면 가격표 하나만 갱신한다', async () => {
  let resolveDetail!: (value: typeof station) => void;
  const pending = new Promise<typeof station>((resolve) => {
    resolveDetail = resolve;
  });
  const data = comparison('B027');
  request.mockImplementation((path: string) => {
    if (path.endsWith('/state')) return pending;
    if (path.endsWith('price-history')) return Promise.resolve(trend);
    return Promise.resolve({
      distribution: {
        ...data.distribution,
        station: {
          ...data.distribution.station,
          product_grades: [
            { product_code: 'B027', price: 1700, grade: 'A', grade_label: '저렴' },
            { product_code: 'D047', price: 1500, grade: 'B', grade_label: '보통' },
          ],
        },
      },
    });
  });
  mountStationMarker();
  expect(screen.getByText('1,689원/L')).toBeTruthy();
  expect(screen.getByText('마커 상표')).toBeTruthy();
  await act(async () => resolveDetail(station));
  await screen.findByText('A 저렴');
  expect(screen.getByTestId('transport-fuel-price-B027').textContent).toContain('1,700원/L');
  expect(screen.getByTestId('fuel-selected-price').textContent).toContain('1,700원/L (A)');
  expect(screen.queryByText('1,689원/L')).toBeNull();
  expect(screen.queryByText('B 보통')).toBeNull();
  expect(screen.queryByText('주유소 유가')).toBeNull();
  expect(request.mock.calls.filter(([path]) => path.endsWith('/state'))).toHaveLength(1);
});
it('주유소 상세 요청이 실패해도 마커의 유가와 상표가 남는다', async () => {
  request.mockRejectedValueOnce(new Error('조회 실패'));
  await act(async () => {
    mountStationMarker();
  });
  expect(request).toHaveBeenCalledOnce();
  expect(screen.getByText('1,689원/L')).toBeTruthy();
  expect(screen.getByText('마커 상표')).toBeTruthy();
});

it('확인된 인증과 주유소 연락처를 표시하고 공개 키로만 Fuel을 연다', async () => {
  const open = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  request.mockImplementation(async (path: string) =>
    path.endsWith('/state')
      ? {
          ...station,
          operation_unconfirmed: true,
          item: {
            ...station.item,
            name: '서울 주유소',
            address: { road: '서울로 12' },
            phone: '02-123-4567',
            coord: { lat: 37, lon: 127 },
          },
        }
      : path.endsWith('price-history')
        ? trend
        : {
            ...comparison('B027'),
            station_id: 'UNI',
            station: { is_kpetro: true, is_electronic: false },
            public_station_key: '123',
          },
  );
  mount(<TransportMenus showFuel layer="fuel_station" featureId="state" />);
  expect(await screen.findByText('품질인증')).toBeTruthy();
  expect(screen.queryByText('전산보고')).toBeNull();
  expect(screen.getByText(/운영 여부 확인 필요/)).toBeTruthy();
  for (const label of ['주소 복사', '주소 공유', '서울로 12', '02-123-4567'])
    expect(screen.getByText(label)).toBeTruthy();
  fireEvent.click(await screen.findByText('Fuel에서 열기'));
  expect(open).toHaveBeenCalledWith(
    'https://fuel.example.test/?latitude=37&longitude=127&product=B027&station=123',
  );
  open.mockRestore();
});

it('그래프에서 관측 시각을 옮기고 다른 주유소 공개 키는 숨긴다', async () => {
  request.mockImplementation(async (path: string) =>
    path.endsWith('/state')
      ? { ...station, item: { ...station.item, coord: { lat: 37, lon: 127 } } }
      : path.endsWith('price-history')
        ? trend
        : {
            ...comparison('B027'),
            station_id: 'OTHER',
            station: { is_electronic: true },
            public_station_key: '123',
          },
  );
  mount(<TransportMenus showFuel layer="fuel_station" featureId="state" />);
  await screen.findByText('전산보고');
  fireEvent.click(await screen.findByLabelText('유가 그래프에서 관측값 확인'));
  expect(screen.getByText(/01:00 · 휘발유 1,700원/)).toBeTruthy();
  fireEvent.click(screen.getByText('이전 관측'));
  expect(screen.getByText(/00:00 · 경유 1,600원/)).toBeTruthy();
  expect(screen.queryByText('Fuel에서 열기')).toBeNull();
});

it('기본 가격 추이는 펼칠 때만 조회하고 미판매 가격을 제외한다', async () => {
  request
    .mockResolvedValueOnce({ ...station, fuel_insights_available: false })
    .mockResolvedValueOnce({
      feature_id: 'state',
      status: 'available',
      items: [0, 1555].map((price) => ({
        price,
        product_key: 'gasoline',
        observed_at: '2026-12-27T16:00:00Z',
      })),
    });
  mount(<TransportMenus showFuel layer="fuel_station" featureId="state" />);
  fireEvent.click(await screen.findByText('가격 추이 보기'));
  await screen.findByText('1,555원/L');
  expect(screen.queryByText('0원/L')).toBeNull();
  expect(request.mock.calls[1]?.[0]).toBe('/transport/fuel-stations/state/price-history?days=30');
  fireEvent.click(screen.getByText('가격 추이 접기'));
  expect(screen.queryByText('1,555원/L')).toBeNull();
});

it('일시 오류 후 휴게소의 노선과 충전 정보를 다시 불러온다', async () => {
  request
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ item: { ...area, has_ev_charger: true } });
  mount(<TransportMenus showFuel layer="rest_area" featureId="area" />);
  await screen.findByText('휴게소 정보를 잠시 불러올 수 없습니다.');
  fireEvent.click(screen.getByText('다시 시도'));
  await screen.findByText('노선');
  expect(screen.getByText('전기차 충전').parentElement?.textContent).toContain('있음');
});
