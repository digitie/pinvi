import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type {
  AirportFlightsResponse,
  AirportParkingResponse,
  FeatureDetailCard,
  RailStationAmenity,
  RailStationDetailResponse,
  RailStationStop,
  RailStationTimetableResponse,
} from '@pinvi/schemas';

const airportFlights = vi.fn();
const airportParking = vi.fn();
const airportDeparture = vi.fn();
const airportBuses = vi.fn();
const railStationTimetable = vi.fn();
const railStationDetail = vi.fn();
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pinvi/api-client')>();
  return {
    ...actual,
    transportApi: () => ({
      airportFlights,
      airportParking,
      airportDeparture,
      airportBuses,
      railStationTimetable,
      railStationDetail,
    }),
  };
});

import { ApiError } from '@pinvi/api-client';
import { FeatureDetailCardSchema } from '@pinvi/schemas';
import { FeatureDetailCardBody } from '@/components/map/FeatureDetailCardBody';
import { useStationTrail, type StationTrail } from '@/lib/useStationTrail';

const ID = 'feature-detail-card-body';
const pickTab = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
/** 2026-12-02(수) 10:00 KST. */
const NOW = Date.parse('2026-12-02T01:00:00Z');

function placeCard(extra: Record<string, unknown>): FeatureDetailCard {
  return FeatureDetailCardSchema.parse({
    kind: 'place',
    feature_id: 'feat-airport',
    name: '김포국제공항',
    category_label: '공항',
    address_line: '서울 강서구 하늘길 112',
    ...extra,
  });
}

const AIRPORT_REF = { kind: 'airport', iata_code: 'GMP', icao_code: 'RKSS' };
const STATION_REF = {
  kind: 'rail_station',
  anchor_identity_key: '서울교통공사|1호선|133|서울역',
  lines: [
    {
      identity_key: 'kric_general_portal:NAT010000',
      source: 'kric_general_portal',
      timetable_supported: false,
    },
    {
      identity_key: '서울교통공사|1호선|133|서울역',
      source: 'kric_public_file',
      operator_name: '서울교통공사',
      line_name: '1호선',
      timetable_supported: true,
    },
    {
      identity_key: '서울교통공사|4호선|426|서울역',
      source: 'kric_public_file',
      operator_name: '서울교통공사',
      line_name: '4호선',
      timetable_supported: true,
    },
  ],
};

function flight(number: string, direction: string, scheduledUtc: string, extra = {}) {
  return {
    direction,
    flight_number: number,
    codeshare_flight_numbers: [number],
    airline: '대한항공',
    scheduled_at: scheduledUtc,
    estimated_at: null,
    origin_airport: direction === 'arrival' ? '제주' : '김포',
    destination_airport: direction === 'arrival' ? '김포' : '제주',
    status: direction === 'arrival' ? '도착' : '출발',
    line_type: '국내',
    ...extra,
  };
}

function flights(): AirportFlightsResponse {
  // 07:00 KST(지난 편) 하나 + 10:20부터 10분 간격 출발 12편 + 도착 1편.
  const departures = Array.from({ length: 12 }, (_, i) =>
    flight(`KE${1200 + i}`, 'departure', new Date(NOW + (20 + i * 10) * 60_000).toISOString()),
  );
  return {
    iata_code: 'GMP',
    local_date: '2026-12-02',
    sample: false,
    collected_at: '2026-12-02T00:58:00Z',
    items: [
      flight('KE1100', 'departure', '2026-12-01T22:00:00Z'),
      ...departures,
      flight('OZ8902', 'arrival', '2026-12-02T01:40:00Z', {
        estimated_at: '2026-12-02T02:05:00Z',
        status: '지연',
      }),
    ],
  };
}

function lot(name: string, available: number, total: number, extra = {}) {
  return {
    parking_lot_name: name,
    terminal: '국내선',
    category: '단기',
    available_spaces: available,
    total_spaces: total,
    occupied_spaces: total - available,
    occupancy_ratio: (100 * (total - available)) / total,
    congestion_label: '혼잡',
    observed_at: '2026-12-02T00:55:00Z',
    fresh: true,
    typical: { sample_days: 4, occupancy_ratio: 85 },
    comparison: 'busier',
    ...extra,
  };
}

function parking(extra: Partial<AirportParkingResponse> = {}): AirportParkingResponse {
  return {
    iata_code: 'GMP',
    airport_name: '김포국제공항',
    stale: false,
    totals: {
      lot_count: 2,
      available_spaces: 310,
      total_spaces: 2400,
      occupancy_ratio: 87.1,
      observed_at: '2026-12-02T00:55:00Z',
    },
    lots: [
      lot('국내선 제1주차장', 27, 1200),
      lot('국내선 제2주차장', 283, 1200, {
        fresh: false,
        comparison: 'insufficient',
        typical: null,
      }),
    ],
    typical_now: {
      weekday: 2,
      hour: 10,
      history_days: 28,
      threshold_points: 10,
      lot_count: 2,
      occupancy_ratio: 87.1,
      typical_occupancy_ratio: 74.6,
      difference_points: 12.5,
      comparison: 'busier',
      label: '평소보다 붐빔',
    },
    weekday_hour_available: true,
    weekday_hour: {
      history_days: 14,
      rows: [
        {
          weekday: 0,
          weekday_name: '월',
          observations: 10,
          average_available_spaces: Array.from({ length: 24 }, () => 300),
        },
        {
          weekday: 2,
          weekday_name: '수',
          observations: 10,
          average_available_spaces: Array.from({ length: 24 }, (_, h) =>
            h < 6 ? null : 400 - h * 10,
          ),
        },
      ],
    },
    ...extra,
  } as AirportParkingResponse;
}

type Neighbor = RailStationDetailResponse['routes'][number]['previous'];

function neighbor(name: string | null, status: Neighbor['status'] = 'list_end'): Neighbor {
  return name === null
    ? { status, stops: [] }
    : { status: 'known', stops: [{ station_name: name, identity_key: null, place: null }] };
}

function neighbors(
  previous: string | null,
  next: string | null,
  extra: Partial<RailStationDetailResponse> = {},
): RailStationDetailResponse {
  return {
    identity_key: '서울교통공사|1호선|133|서울역',
    station_name: '서울역',
    status: 'stored',
    stale: false,
    collected_at: '2026-12-22T20:50:00Z',
    source_name: 'KRIC',
    amenities: [],
    routes: [
      {
        route_code: '1',
        route_name: '1호선',
        previous: neighbor(previous),
        next: neighbor(next),
      },
    ],
    ...extra,
  };
}

function timetable(
  extra: Partial<RailStationTimetableResponse> = {},
): RailStationTimetableResponse {
  const train = (number: string, time: string, destination: string) => ({
    train_number: number,
    departure_time: time,
    arrival_time: null,
    origin_name: '소요산',
    destination_name: destination,
  });
  return {
    identity_key: '서울교통공사|1호선|133|서울역',
    station_name: '서울역',
    line_name: '1호선',
    service_date: '2026-12-02',
    basis: 'calendar',
    status: 'stored',
    collection_status: 'stored',
    stale: false,
    collected_at: '2026-12-01T17:00:00Z',
    source_name: 'KRIC',
    next_departures_available: true,
    groups: [
      {
        destination_name: '인천',
        arrival_only: false,
        first_time: '05:20',
        last_time: '23:51',
        next_departures: [
          train('K101', '10:03', '인천'),
          train('K103', '10:11', '인천'),
          train('K105', '10:19', '인천'),
        ],
        departures: [
          train('K001', '05:20', '인천'),
          train('K101', '10:03', '인천'),
          train('K999', '23:51', '인천'),
        ],
      },
    ],
    ...extra,
  };
}

beforeEach(() => {
  airportFlights.mockReset();
  airportParking.mockReset();
  airportDeparture.mockReset().mockRejectedValue(new ApiError('X', 'x', 404));
  airportBuses.mockReset().mockRejectedValue(new ApiError('X', 'x', 404));
  railStationTimetable.mockReset();
  railStationDetail.mockReset();
  railStationDetail.mockResolvedValue(neighbors(null, null));
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('공항·역 상세 칸 — 꺼진 배포·옛 서버의 첫 화면(ADR-086)', () => {
  it.each([
    ['서버가 꺼짐을 알림', { transport_ref: AIRPORT_REF, airport_insights_available: false }],
    ['옛 서버(플래그 없음)', { transport_ref: AIRPORT_REF }],
    ['역인데 시간표 불가', { transport_ref: STATION_REF, station_timetable_available: false }],
    ['transport_ref 없음', { airport_insights_available: true }],
    [
      '모르는 kind는 null로 읽는다',
      { transport_ref: { kind: 'bus_terminal' }, airport_insights_available: true },
    ],
  ])('%s — 칸도 요청도 없다', (_name, extra) => {
    render(<FeatureDetailCardBody card={placeCard(extra)} />);
    expect(screen.getByTestId(ID)).toBeInTheDocument();
    expect(screen.queryByTestId(`${ID}-airport-flights`)).toBeNull();
    expect(screen.queryByTestId(`${ID}-airport-parking`)).toBeNull();
    expect(screen.queryByTestId(`${ID}-station`)).toBeNull();
    expect(airportFlights).not.toHaveBeenCalled();
    expect(airportParking).not.toHaveBeenCalled();
    expect(railStationTimetable).not.toHaveBeenCalled();
  });
});

describe('공항 — 오늘 운항', () => {
  const card = () => placeCard({ transport_ref: AIRPORT_REF, airport_insights_available: true });

  it('오늘만 한 번씩 부르고, 지난 편은 접고 앞으로의 출발 10편 + 더 보기', async () => {
    airportFlights.mockResolvedValue(flights());
    airportParking.mockResolvedValue(parking());
    render(<FeatureDetailCardBody card={card()} />);
    expect(screen.getByTestId(`${ID}-airport-flights-loading`)).toHaveTextContent(
      '운항 정보 불러오는 중',
    );
    const list = await screen.findByTestId(`${ID}-airport-flights-list`);
    expect(airportFlights).toHaveBeenCalledTimes(1);
    expect(airportFlights.mock.calls[0]?.[0]).toBe('GMP');
    expect(airportParking).toHaveBeenCalledTimes(1);
    const rows = within(list).getAllByTestId(`${ID}-airport-flights-flight`);
    expect(rows).toHaveLength(10);
    expect(rows[0]).toHaveAttribute('data-flight-number', 'KE1200');
    expect(rows[0]).toHaveTextContent('10:20');
    expect(rows[0]).toHaveTextContent('제주');
    expect(screen.getByTestId(`${ID}-airport-flights-direction-departure`)).toHaveTextContent(
      '출발 · 남은 12편',
    );
    fireEvent.click(screen.getByTestId(`${ID}-airport-flights-more`));
    expect(within(list).getAllByTestId(`${ID}-airport-flights-flight`)).toHaveLength(12);
    expect(screen.queryByTestId(`${ID}-airport-flights-more`)).toBeNull();
    // 지난 편은 접혀 있다가 "지난 편 보기"로 펼친다.
    const past = screen.getByTestId(`${ID}-airport-flights-past-toggle`);
    expect(past).toHaveAttribute('aria-expanded', 'false');
    expect(past).toHaveTextContent('지난 출발 1편 보기');
    expect(screen.queryByTestId(`${ID}-airport-flights-past-list`)).toBeNull();
    fireEvent.click(past);
    expect(past).toHaveAttribute('aria-expanded', 'true');
    const pastList = screen.getByTestId(`${ID}-airport-flights-past-list`);
    expect(within(pastList).getAllByTestId(`${ID}-airport-flights-flight`)[0]).toHaveAttribute(
      'data-flight-number',
      'KE1100',
    );
  });

  it('도착으로 바꾸면 같은 응답에서 도착편 — 변경 시각과 상태 원문', async () => {
    airportFlights.mockResolvedValue(flights());
    airportParking.mockResolvedValue(parking());
    render(<FeatureDetailCardBody card={card()} />);
    await screen.findByTestId(`${ID}-airport-flights-list`);
    const arrival = screen.getByTestId(`${ID}-airport-flights-direction-arrival`);
    expect(arrival).toHaveAttribute('aria-pressed', 'false');
    expect(arrival).toHaveTextContent('도착 · 남은 1편');
    fireEvent.click(arrival);
    expect(arrival).toHaveAttribute('aria-pressed', 'true');
    const rows = screen.getAllByTestId(`${ID}-airport-flights-flight`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('예정 10:40, 변경 11:05');
    expect(rows[0]).toHaveTextContent('지연');
    // 보이는 두 시각은 화면 읽기에서 빠지고 문장 하나만 읽힌다.
    const hidden = rows[0]!.querySelectorAll('[aria-hidden="true"]');
    expect(Array.from(hidden).map((el) => el.textContent)).toEqual(['10:40', '11:05']);
    expect(airportFlights).toHaveBeenCalledTimes(1);
  });

  it('503이면 다시 시도(Retry-After 동안 잠김) — 주차 칸은 그대로', async () => {
    airportFlights.mockRejectedValueOnce(
      new ApiError(
        'TRANSPORT_EXPORT_UNAVAILABLE',
        'x',
        503,
        { reason: 'flights_rate_limited' },
        30,
      ),
    );
    airportParking.mockResolvedValue(parking());
    render(<FeatureDetailCardBody card={card()} />);
    const error = await screen.findByTestId(`${ID}-airport-flights-error`);
    expect(error).toHaveTextContent('운항 정보를 잠시 불러올 수 없습니다');
    expect(within(error).getByRole('button')).toBeDisabled();
    expect(within(error).getByRole('button')).toHaveTextContent('30초 후');
    pickTab('주차장');
    expect(await screen.findByTestId(`${ID}-airport-parking-lots`)).toBeInTheDocument();
  });

  it('404(이 공항은 운항 정보 없음)면 운항 칸 전체가 없다', async () => {
    airportFlights.mockRejectedValue(
      new ApiError('AIRPORT_FLIGHTS_UNAVAILABLE', 'x', 404, { reason: 'flights_unsupported' }),
    );
    airportParking.mockResolvedValue(parking());
    render(<FeatureDetailCardBody card={card()} />);
    await screen.findByTestId(`${ID}-airport-parking-lots`);
    await waitFor(() => expect(screen.queryByTestId(`${ID}-airport-flights`)).toBeNull());
    expect(screen.queryByRole('button', { name: '오늘 운항' })).toBeNull();
    expect(screen.queryByRole('heading', { name: '오늘 운항' })).toBeNull();
  });
});

describe('공항 — 출발 수속과 공항버스', () => {
  const card = () => placeCard({ transport_ref: AIRPORT_REF, airport_insights_available: true });
  const at = (minutes: number) => ({
    observed_at: new Date(NOW - minutes * 60_000).toISOString(),
    collected_at: new Date(NOW - minutes * 60_000).toISOString(),
    is_stale: false,
  });
  const departure = {
    airport_code: 'GMP',
    congestion: {
      ...at(5),
      overall_label: '보통',
      sections: [{ name: '신분확인~보안검색', label: '혼잡' }],
    },
    process_time: {
      ...at(34),
      operating: true,
      total_seconds: 1500,
      sections: [
        { name: '신분확인~보안검색', seconds: 540 },
        { name: '탑승~출발', seconds: 900 },
      ],
    },
    departure_gates: [],
  };
  const bus = {
    provider_id: '1',
    name: '6000',
    category: '시내',
    boarding_location: '1층 6번',
    route: '공항 → 솔빛역',
    suspended: false,
    cash_fare: null,
    card_fare: 1500,
    first_time: '05:00',
    last_time: '24:10',
    interval: '20~30분',
    contact: null,
  };

  it('출발 수속을 맨 위에 두고 15분이 지난 값은 흐리게 적는다', async () => {
    airportFlights.mockResolvedValue(flights());
    airportParking.mockResolvedValue(parking());
    airportDeparture.mockResolvedValue(departure);
    render(<FeatureDetailCardBody card={card()} />);
    const now = await screen.findByTestId('airport-now');
    expect(now).toHaveTextContent('혼잡도보통09:55 기준');
    expect(now).toHaveTextContent('체크인부터 탑승까지약 25분34분 전 값');
    expect(within(now).getByText('약 25분')).toHaveClass('text-muted');
    expect(within(now).getByText('보통')).toHaveClass('text-ink');
    fireEvent.click(within(now).getByRole('button', { name: '구간별로 보기' }));
    expect(now).toHaveTextContent('신분 확인 → 보안 검색혼잡 · 약 9분');
    expect(now).not.toHaveTextContent('탑승~출발');
    expect(screen.queryByRole('button', { name: '공항버스' })).toBeNull();
  });

  it('공항버스는 찾을 수 있고 운행 중지 노선은 따로 접는다', async () => {
    airportFlights.mockResolvedValue(flights());
    airportParking.mockResolvedValue(parking());
    airportBuses.mockResolvedValue({
      airport_code: 'GMP',
      provider: '한국공항공사',
      collected_at: new Date(NOW).toISOString(),
      items: [
        bus,
        { ...bus, provider_id: '2', name: '6001', route: '공항 → 달빛역' },
        { ...bus, provider_id: '3', name: '7000', suspended: true, interval: '잠정 중단' },
      ],
    });
    render(<FeatureDetailCardBody card={card()} />);
    fireEvent.click(await screen.findByRole('button', { name: '공항버스' }));
    const panel = screen.getByTestId('airport-buses');
    expect(panel).toHaveTextContent('12월 2일 수집 · 출처: 한국공항공사');
    fireEvent.click(within(panel).getByRole('button', { name: /6000/ }));
    expect(panel).toHaveTextContent('요금카드 1,500원');
    fireEvent.change(within(panel).getByRole('textbox'), { target: { value: '달빛' } });
    expect(within(panel).queryByRole('button', { name: /6000/ })).toBeNull();
    expect(within(panel).getByRole('button', { name: /6001/ })).toBeInTheDocument();
    fireEvent.change(within(panel).getByRole('textbox'), { target: { value: '없는 곳' } });
    expect(panel).toHaveTextContent('맞는 노선이 없어요.');
    fireEvent.click(within(panel).getByRole('button', { name: /운행 중지로 안내된 노선 1개/ }));
    expect(panel).toHaveTextContent('안내 원문: 잠정 중단');
  });
});

describe('공항 — 주차장 현황·통계', () => {
  const card = () => placeCard({ transport_ref: AIRPORT_REF, airport_insights_available: true });

  it('합계·평소 대비·주차장별 여유/전체·오래된 관측·요일 패턴(오늘 = 수요일)', async () => {
    airportFlights.mockResolvedValue(flights());
    airportParking.mockResolvedValue(parking());
    render(<FeatureDetailCardBody card={card()} />);
    pickTab('주차장');
    const section = await screen.findByTestId(`${ID}-airport-parking`);
    await within(section).findByTestId(`${ID}-airport-parking-lots`);
    expect(within(section).getByRole('heading', { name: '주차장 현황' })).toBeInTheDocument();
    expect(screen.getByTestId(`${ID}-airport-parking-totals`)).toHaveTextContent(
      '주차장 2곳 여유 310 / 전체 2,400면',
    );
    const typical = screen.getByTestId(`${ID}-airport-parking-typical-now`);
    expect(typical).toHaveAttribute('data-comparison', 'busier');
    expect(typical).toHaveTextContent('지금 평소보다 붐빔');
    expect(typical).toHaveTextContent('지금 87% · 평소 75% · +12.5%p');
    const lots = screen.getAllByTestId(`${ID}-airport-parking-lot`);
    expect(lots[0]).toHaveTextContent('여유 27 / 전체 1,200면 · 점유 98%');
    expect(within(lots[0]!).getByTestId(`${ID}-airport-parking-lot-comparison`)).toHaveTextContent(
      '평소보다 붐빔',
    );
    expect(lots[1]).toHaveAttribute('data-fresh', 'false');
    expect(lots[1]).toHaveTextContent('30분 넘게 지난 관측');
    expect(within(lots[1]!).queryByTestId(`${ID}-airport-parking-lot-comparison`)).toBeNull();
    const pattern = screen.getByTestId(`${ID}-airport-parking-pattern`);
    const wednesday = within(pattern).getByRole('button', { name: /수/ });
    expect(wednesday).toHaveAttribute('aria-pressed', 'true');
    expect(wednesday).toHaveTextContent('(오늘)');
    const cells = screen
      .getByTestId(`${ID}-airport-parking-pattern-strip`)
      .querySelectorAll('[data-level]');
    expect(cells).toHaveLength(24);
    expect(cells[0]).toHaveAttribute('data-level', 'none');
    // 수요일 23시(여유 170면)가 이 공항에서 가장 붐빈다 → 4단계.
    expect(cells[23]).toHaveAttribute('data-level', '4');
    fireEvent.click(within(pattern).getByRole('button', { name: '월' }));
    expect(within(pattern).getByRole('button', { name: '월' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByTestId(`${ID}-airport-parking-pattern-table`)).toHaveTextContent(
      '월요일 시간대별 숫자 보기',
    );
  });

  it('사전집계가 없으면(weekday_hour_available=false) 패턴 칸만 숨긴다 · 비교 부족이면 배지를 숨긴다', async () => {
    airportFlights.mockResolvedValue(flights());
    const base = parking();
    airportParking.mockResolvedValue(
      parking({
        weekday_hour_available: false,
        weekday_hour: null,
        stale: true,
        typical_now: { ...base.typical_now, comparison: 'insufficient', label: null },
      }),
    );
    render(<FeatureDetailCardBody card={card()} />);
    pickTab('주차장');
    await screen.findByTestId(`${ID}-airport-parking-lots`);
    expect(screen.queryByTestId(`${ID}-airport-parking-pattern`)).toBeNull();
    expect(screen.queryByTestId(`${ID}-airport-parking-typical-now`)).toBeNull();
    expect(screen.getByTestId(`${ID}-airport-parking-stale`)).toBeInTheDocument();
  });
});

describe('지하철역 — 노선별 시간표', () => {
  const card = () =>
    placeCard({ name: '서울역', transport_ref: STATION_REF, station_timetable_available: true });

  it('고른 도시철도 노선만 부르고 방향마다 다음 열차 두 편·첫차·막차를 보인다', async () => {
    railStationTimetable.mockImplementation((key: string) =>
      key.includes('4호선')
        ? Promise.resolve(
            timetable({
              identity_key: key,
              status: 'not_collected',
              groups: [],
              next_departures_available: false,
            }),
          )
        : Promise.resolve(timetable()),
    );
    render(<FeatureDetailCardBody card={card()} />);
    const station = screen.getByTestId(`${ID}-station`);
    // 일반철도·KTX 노선은 전환 버튼에도 없고, 고르지 않은 노선은 부르지 않는다.
    const lines = within(within(station).getByRole('group', { name: '노선' }));
    expect(lines.getAllByRole('button').map((button) => button.textContent)).toEqual([
      '1호선',
      '4호선',
    ]);
    expect(railStationTimetable.mock.calls.map((call) => call[0])).toEqual([
      '서울교통공사|1호선|133|서울역',
    ]);
    const group = await screen.findByTestId(`${ID}-station-group`);
    expect(within(group).getByRole('heading', { name: '인천행' })).toBeInTheDocument();
    expect(
      within(within(group).getByRole('list', { name: '다음 열차' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['10:033분 뒤', '10:1111분 뒤']);
    expect(group).toHaveTextContent('첫차 05:20 · 막차 23:51');
    expect(screen.getByTestId(`${ID}-station-meta`)).toHaveTextContent(
      '시간표 기준 예정 시각 · 실시간 아님',
    );

    fireEvent.click(lines.getByRole('button', { name: '4호선' }));
    const notice = await screen.findByTestId(`${ID}-station-notice`);
    expect(notice).toHaveAttribute('data-status', 'not_collected');
    expect(notice).toHaveTextContent('아직 이 노선의 시간표를 수집하지 않았습니다');
    // "실시간 아님" 안내와 "전체 시간표"는 시간표를 보인 노선에만 있다.
    expect(screen.getByTestId(`${ID}-station-meta`)).not.toHaveTextContent('실시간');
    expect(screen.queryByTestId('station-timetable-toggle')).toBeNull();
    expect(railStationTimetable).toHaveBeenCalledTimes(2);
  });

  it('며칠 전에 받은 오래된 시간표도 받은 날짜와 다음 열차를 함께 보인다', async () => {
    railStationTimetable.mockResolvedValue(
      timetable({
        stale: true,
        collected_at: new Date(Date.now() - 5 * 86_400_000).toISOString(),
        collection_status: 'error',
      }),
    );
    render(<FeatureDetailCardBody card={card()} />);
    const meta = await screen.findByTestId(`${ID}-station-meta`);
    expect(meta).toHaveTextContent(/오래된 시간표 · \d+월 \d+일 수집/);
    expect(meta).not.toHaveTextContent('24시간');
    expect(screen.getByRole('list', { name: '다음 열차' })).toBeInTheDocument();
  });

  it('전체 시간표는 동작 줄의 버튼을 누른 뒤에만 공통 표로 그린다', async () => {
    railStationTimetable.mockResolvedValue(timetable());
    render(<FeatureDetailCardBody card={{ ...card(), coord: { lon: 126.97, lat: 37.55 } }} />);
    const toggle = await screen.findByTestId('station-timetable-toggle');
    expect(within(screen.getByTestId('place-actions')).getAllByRole('button')).toEqual([
      screen.getByTestId('place-info-maps-toggle'),
      toggle,
      screen.getByTestId('feature-detail-card-body-load-enrichment'),
    ]);
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(toggle);
    const full = within(screen.getByTestId('station-timetable'));
    expect(full.getByRole('heading', { name: '인천행 3회' })).toBeInTheDocument();
    const table = await full.findByRole('table', { name: '인천행 오늘 전체 시간표' });
    expect(within(table).getAllByRole('row').length).toBeGreaterThanOrEqual(4);
  });

  it('404(노선 시간표 없음)면 다른 노선은 고를 수 있게 남기고, 하나뿐인 노선이면 칸을 없앤다', async () => {
    railStationTimetable.mockRejectedValue(
      new ApiError('RAIL_STATION_TIMETABLE_UNAVAILABLE', 'x', 404, { reason: 'station_not_found' }),
    );
    const { unmount } = render(<FeatureDetailCardBody card={card()} />);
    expect(await screen.findByTestId(`${ID}-station-notice`)).toHaveTextContent(
      '이 노선은 시간표가 없어요.',
    );
    expect(screen.getByRole('button', { name: '4호선' })).toBeVisible();
    unmount();
    render(
      <FeatureDetailCardBody
        card={placeCard({
          transport_ref: { ...STATION_REF, lines: [STATION_REF.lines[1]] },
          station_timetable_available: true,
          phone: '02-000-0000',
          coord: { lon: 126.97, lat: 37.55 },
        })}
      />,
    );
    await waitFor(() => expect(screen.queryByTestId(`${ID}-station`)).toBeNull());
    expect(screen.getByTestId('place-info-maps-toggle')).toBeVisible();
  });
});

/** 처음 연 역에서 `stations`를 지나온 길. */
const trailOf = (extra: Partial<StationTrail> = {}): StationTrail => ({
  stations: [],
  current: null,
  lineKey: null,
  chooseLine: vi.fn(),
  open: vi.fn(),
  back: vi.fn(),
  reset: vi.fn(),
  ...extra,
});

describe('지하철역 — 앞뒤 역', () => {
  const BAND = `${ID}-station-neighbors`;
  const card = () =>
    placeCard({ name: '서울역', transport_ref: STATION_REF, station_timetable_available: true });
  const names = () =>
    within(screen.getByRole('list', { name: '앞뒤 역' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);

  it('확인된 양쪽 이름을 보이고, 장소를 모르는 역은 누를 수 없다', async () => {
    railStationTimetable.mockResolvedValue(timetable());
    railStationDetail.mockResolvedValue(neighbors('시청', '남영'));
    render(<FeatureDetailCardBody card={card()} trail={trailOf()} />);
    const band = await screen.findByTestId(BAND);
    expect(names()).toEqual(['시청', '서울역', '남영']);
    expect(within(band).queryByRole('button')).toBeNull();
    expect(within(band).queryByRole('link')).toBeNull();
    // 지금 역은 가운데 하나다.
    expect(band.querySelector('[aria-current="location"]')).toHaveTextContent('서울역');
    // 띠가 보일 때 방향 카드도 함께 있다.
    expect(screen.getByTestId(`${ID}-station-group`)).toBeInTheDocument();
  });

  it('한쪽만 확인되면 그쪽만 보이고 까닭을 적지 않는다', async () => {
    railStationTimetable.mockResolvedValue(timetable());
    railStationDetail.mockResolvedValue(neighbors('시청', null));
    render(<FeatureDetailCardBody card={card()} />);
    const band = await screen.findByTestId(BAND);
    expect(names()).toEqual(['시청', '서울역']);
    expect(band).not.toHaveTextContent('종점');
  });

  it('고른 노선의 색으로 그리고, 지금 역 칸은 테두리만 칠한다', async () => {
    railStationTimetable.mockImplementation((key: string) =>
      Promise.resolve(timetable({ identity_key: key })),
    );
    railStationDetail.mockImplementation((key: string) =>
      Promise.resolve(neighbors('시청', '남영', { identity_key: key })),
    );
    render(<FeatureDetailCardBody card={card()} />);
    const band = () => screen.getByRole('list', { name: '앞뒤 역' });
    const button = (line: string) => screen.getByRole('button', { name: line });
    await screen.findByTestId(BAND);
    expect(band()).toHaveStyle({ backgroundColor: '#004A85', color: '#FFFFFF' });
    const here = band().querySelector<HTMLElement>('[aria-current="location"]')!;
    expect(here).toHaveStyle({ borderColor: '#004A85' });
    expect(here.style.backgroundColor).toBe('');
    expect(button('1호선')).toHaveStyle({ backgroundColor: '#004A85' });
    expect(button('4호선').getAttribute('style')).toBeFalsy();
    fireEvent.click(button('4호선'));
    await screen.findByTestId(BAND);
    expect(band()).toHaveStyle({ backgroundColor: '#009BCE', color: '#000000' });
    expect(button('4호선')).toHaveStyle({ backgroundColor: '#009BCE' });
    expect(button('1호선').getAttribute('style')).toBeFalsy();
  });

  it('색을 모르는 노선은 원래의 검은색이다', async () => {
    railStationTimetable.mockResolvedValue(timetable());
    railStationDetail.mockResolvedValue(
      neighbors('시청', '남영', { identity_key: '새운영기관|새노선|1|서울역' }),
    );
    const line = { ...STATION_REF.lines[1], identity_key: '새운영기관|새노선|1|서울역' };
    render(
      <FeatureDetailCardBody
        card={placeCard({
          transport_ref: { ...STATION_REF, lines: [line] },
          station_timetable_available: true,
        })}
      />,
    );
    await screen.findByTestId(BAND);
    const band = screen.getByRole('list', { name: '앞뒤 역' });
    expect(band.style.backgroundColor).toBe('');
    expect(band).toHaveClass('bg-ink', 'text-canvas');
  });

  it('뒤 역만 확인되면 오른쪽에 보인다', async () => {
    railStationTimetable.mockResolvedValue(timetable());
    railStationDetail.mockResolvedValue(neighbors(null, '남영'));
    render(<FeatureDetailCardBody card={card()} />);
    await screen.findByTestId(BAND);
    expect(names()).toEqual(['서울역', '남영']);
    expect(screen.getByText('남영').closest('li')).toHaveClass('col-start-3');
  });

  it('옮겨 온 역은 앞뒤 역이 늦어도 띠를 먼저 그리고, 오면 이름만 채운다', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      const late = deferred<RailStationDetailResponse>();
      railStationTimetable.mockResolvedValue(timetable());
      railStationDetail.mockReturnValue(late.promise);
      const current = { featureId: 'f', name: '서울역', lngLat: null, lineKey: null };
      render(<FeatureDetailCardBody card={card()} trail={trailOf({ current })} />);
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(screen.queryByTestId(BAND)).toBeNull();
      await act(() => vi.advanceTimersByTimeAsync(500));
      expect(names()).toEqual(['서울역']);
      late.resolve(neighbors('시청', '남영'));
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(names()).toEqual(['시청', '서울역', '남영']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('장소가 있는 역만 눌러 옮기고, 갈라지는 쪽은 두 역을 모두 보인다', async () => {
    railStationTimetable.mockResolvedValue(timetable());
    const stop = (name: string, id: string | null): RailStationStop => ({
      station_name: name,
      identity_key: name,
      place: id === null ? null : { feature_id: id, coord: { lon: 126.88, lat: 37.5 } },
    });
    const branches = [stop('구일', 'f-guil'), stop('가산디지털단지(마리오)', 'f-gasan')];
    railStationDetail.mockResolvedValue(
      neighbors(null, null, {
        routes: [
          {
            route_code: '1',
            route_name: '1호선',
            previous: { status: 'known', stops: [stop('신도림', null)] },
            next: { status: 'branched', stops: branches },
          },
        ],
      }),
    );
    const open = vi.fn();
    render(<FeatureDetailCardBody card={card()} trail={trailOf({ open })} />);
    const band = within(await screen.findByTestId(BAND));
    expect(band.getAllByRole('listitem')).toHaveLength(4);
    expect(band.getByText('신도림')).toBeVisible();
    const buttons = band.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([
      '구일 상세 보기',
      '가산디지털단지가산디지털단지(마리오) 상세 보기',
    ]);
    fireEvent.click(buttons[1]!);
    expect(open.mock.calls).toEqual([[branches[1]]]);
  });

  it('따라온 노선으로 이어 열고, 돌아가면 그 역에서 보던 노선이 나온다', async () => {
    const stationLine = (name: string, number: string) => ({
      identity_key: `서울교통공사|${number}호선||${name}`,
      source: 'kric_public_file',
      operator_name: '서울교통공사',
      line_name: `${number}호선`,
      timetable_supported: true,
    });
    const LINES: Record<string, string[]> = {
      강남: ['4', '2'],
      교대: ['3', '2'],
      양재: ['5', '3'],
      // 따라온 3호선이 이 역의 자료에 없다.
      매봉: ['5', '4'],
    };
    const NEXT: Record<string, string> = {
      '2호선||강남': '교대',
      '3호선||교대': '양재',
      '3호선||양재': '매봉',
    };
    railStationTimetable.mockImplementation((key: string) =>
      Promise.resolve(timetable({ identity_key: key })),
    );
    railStationDetail.mockImplementation((key: string) => {
      const [, line, , name] = key.split('|');
      const next = NEXT[`${line}||${name}`];
      const stop = next && {
        station_name: next,
        identity_key: `서울교통공사|${line}||${next}`,
        place: { feature_id: next, coord: null },
      };
      return Promise.resolve(
        neighbors(null, null, {
          identity_key: key,
          station_name: name!,
          routes: [
            {
              route_code: line!,
              route_name: line!,
              previous: neighbor('이전'),
              next: stop ? { status: 'known', stops: [stop] } : neighbor(null),
            },
          ],
        }),
      );
    });
    function Station() {
      const trail = useStationTrail('강남');
      const name = trail.current?.featureId ?? '강남';
      const lines = LINES[name]!.map((number) => stationLine(name, number));
      return (
        <>
          <button type="button" onClick={trail.back}>
            뒤로
          </button>
          <FeatureDetailCardBody
            key={name}
            card={placeCard({
              name,
              transport_ref: {
                kind: 'rail_station',
                anchor_identity_key: lines[0]!.identity_key,
                lines,
              },
              station_timetable_available: true,
            })}
            trail={trail}
          />
        </>
      );
    }
    render(<Station />);
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    // jsdom의 접근성 이름은 숨긴 글자 앞의 빈칸을 뺀다.
    const move = async (name: string) =>
      fireEvent.click(
        await screen.findByRole('button', { name: new RegExp(`^${name} ?상세 보기$`) }),
      );
    const shown = async (name: string, line: string) => {
      await waitFor(() =>
        expect(screen.getByTestId(BAND).querySelector('[aria-current]')).toHaveTextContent(name),
      );
      expect(
        within(screen.getByRole('group', { name: '노선' })).getByRole('button', { pressed: true }),
      ).toHaveTextContent(line);
    };
    await shown('강남', '4호선');
    press('2호선');
    await move('교대');
    await shown('교대', '2호선');
    press('3호선');
    await move('양재');
    await shown('양재', '3호선');
    await move('매봉');
    // 없는 노선이면 대표 노선으로 연다.
    await shown('매봉', '5호선');
    press('뒤로');
    await shown('양재', '3호선');
    press('뒤로');
    await shown('교대', '3호선');
    press('뒤로');
    await shown('강남', '2호선');
  });

  it.each([
    ['양쪽 모두 모름', () => Promise.resolve(neighbors(null, null))],
    [
      '아직 받지 않은 노선',
      () => Promise.resolve(neighbors(null, null, { status: 'not_collected', routes: [] })),
    ],
    ['404', () => Promise.reject(new ApiError('RAIL_STATION_DETAIL_UNAVAILABLE', 'x', 404, {}))],
    ['503', () => Promise.reject(new ApiError('TRANSPORT_EXPORT_UNAVAILABLE', 'x', 503, {}))],
  ])('%s — 띠도 다시 시도도 없고 시간표는 그대로다', async (_name, answer) => {
    railStationTimetable.mockResolvedValue(timetable());
    railStationDetail.mockImplementation(answer);
    render(<FeatureDetailCardBody card={card()} />);
    expect(await screen.findByTestId(`${ID}-station-group`)).toHaveTextContent('인천행');
    expect(screen.queryByTestId(BAND)).toBeNull();
    expect(screen.queryByRole('button', { name: /다시 시도/ })).toBeNull();
    expect(railStationDetail).toHaveBeenCalledTimes(1);
  });

  it('괄호가 붙은 이름은 짧게 보이고 화면 낭독기에는 전체를 준다', async () => {
    railStationTimetable.mockResolvedValue(timetable());
    railStationDetail.mockResolvedValue(neighbors('교대(법원.검찰청)', null));
    render(<FeatureDetailCardBody card={card()} />);
    const band = await screen.findByTestId(BAND);
    expect(within(band).getByText('교대')).toHaveAttribute('aria-hidden', 'true');
    expect(within(band).getByText('교대(법원.검찰청)')).toHaveClass('sr-only');
  });

  it('노선 자료가 둘이면 이웃을 아는 것마다 노선 이름을 붙여 한 줄씩 보인다', async () => {
    railStationTimetable.mockResolvedValue(timetable());
    railStationDetail.mockResolvedValue(
      neighbors(null, null, {
        routes: [
          { route_code: 'a', route_name: '본선', previous: neighbor('가'), next: neighbor('나') },
          { route_code: 'b', route_name: '지선', previous: neighbor('다'), next: neighbor(null) },
          { route_code: 'c', route_name: '모름', previous: neighbor(null), next: neighbor(null) },
        ],
      }),
    );
    render(<FeatureDetailCardBody card={card()} />);
    await screen.findByTestId(BAND);
    expect(screen.getByRole('list', { name: '본선 앞뒤 역' })).toHaveTextContent('가서울역나');
    expect(screen.getByRole('list', { name: '지선 앞뒤 역' })).toHaveTextContent('다서울역');
    expect(screen.queryByText('모름')).toBeNull();
  });

  it('노선을 바꾸면 그 노선의 이웃만 보인다', async () => {
    railStationTimetable.mockImplementation((key: string) =>
      Promise.resolve(timetable({ identity_key: key })),
    );
    railStationDetail.mockImplementation((key: string) =>
      Promise.resolve(
        key.includes('4호선') ? neighbors('회현', '숙대입구') : neighbors('시청', '남영'),
      ),
    );
    render(<FeatureDetailCardBody card={card()} />);
    await screen.findByTestId(BAND);
    fireEvent.click(screen.getByRole('button', { name: '4호선' }));
    expect(screen.queryByTestId(BAND)).toBeNull();
    await screen.findByTestId(BAND);
    expect(names()).toEqual(['회현', '서울역', '숙대입구']);
    expect(railStationDetail).toHaveBeenCalledTimes(2);
  });

  it('앞뒤 역이 늦으면 그 노선을 보는 동안은 넣지 않고, 노선을 바꿨다가 돌아오면 넣는다', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      const late = deferred<RailStationDetailResponse>();
      railStationTimetable.mockResolvedValue(timetable());
      railStationDetail.mockReturnValue(late.promise);
      render(<FeatureDetailCardBody card={card()} />);
      // 시간표가 온 때부터 센다.
      await act(() => vi.advanceTimersByTimeAsync(0));
      await act(() => vi.advanceTimersByTimeAsync(499));
      expect(screen.getByTestId(`${ID}-station-loading`)).toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(screen.getByTestId(`${ID}-station-group`)).toBeInTheDocument();
      late.resolve(neighbors('시청', '남영'));
      await act(() => vi.advanceTimersByTimeAsync(0));
      // 이미 보이는 카드를 밀지 않는다.
      expect(screen.queryByTestId(BAND)).toBeNull();
      vi.mocked(Date.now).mockReturnValue(NOW + 60_000);
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(railStationTimetable).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId(BAND)).toBeNull();
      // 이미 고른 노선을 다시 눌러도 그대로다.
      const pick = async (name: string) => {
        fireEvent.click(screen.getByRole('button', { name }));
        await act(() => vi.advanceTimersByTimeAsync(0));
      };
      await pick('1호선');
      expect(screen.queryByTestId(BAND)).toBeNull();
      expect(railStationDetail).toHaveBeenCalledTimes(1);
      await pick('4호선');
      await pick('1호선');
      expect(names()).toEqual(['시청', '서울역', '남영']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('지하철역 — 편의시설', () => {
  const SECTION = `${ID}-station-amenities`;
  const card = () =>
    placeCard({ name: '서울역', transport_ref: STATION_REF, station_timetable_available: true });
  const amenity = (
    code: string,
    name: string,
    items: RailStationAmenity['items'] = [],
  ): RailStationAmenity => ({
    code,
    name,
    status: items.length > 0 ? 'listed' : 'no_data',
    items,
    reference_date: items.length > 0 ? '2025-12-31' : null,
  });
  const show = async (amenities: RailStationAmenity[]) => {
    railStationTimetable.mockResolvedValue(timetable());
    railStationDetail.mockResolvedValue(neighbors(null, null, { amenities }));
    render(<FeatureDetailCardBody card={card()} />);
    await screen.findByTestId(`${ID}-station-group`);
  };

  it('자주 찾는 시설을 먼저 보이고, 누르면 위치를 펼친다', async () => {
    await show([
      amenity('escalator', '에스컬레이터', [{ ground: '지하', floor: '1' }]),
      amenity('toilet', '화장실', [
        { gate: '내부', ground: '지하', floor: '2', kind: '남녀' },
        { gate: '외부', ground: '지하', floor: '1', exit_number: '2' },
      ]),
      amenity('elevator', '엘리베이터', [{ ground: '지하', floor: '1', end_ground: '지상' }]),
      amenity('nursing_room', '수유실'),
    ]);
    const section = within(screen.getByTestId(SECTION));
    const rows = () => section.getAllByTestId(`${SECTION}-item`).map((row) => row.dataset.code);
    expect(rows()).toEqual(['elevator', 'toilet', 'nursing_room']);
    expect(section.getByText('KRIC 공개 자료 · 기준일 2025년 12월 31일')).toBeVisible();
    // 자료가 없는 시설은 펼칠 것이 없다.
    expect(section.queryByRole('button', { name: /수유실/ })).toBeNull();
    const toilet = section.getByRole('button', { name: '화장실개찰구 안 1곳, 밖 1곳' });
    expect(section.queryByRole('list', { name: '화장실 위치' })).toBeNull();
    fireEvent.click(toilet);
    expect(toilet).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(section.getByRole('list', { name: '화장실 위치' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['개찰구 안 · 지하 2층남녀', '개찰구 밖 · 지하 1층2번 출구']);
    fireEvent.click(section.getByRole('button', { name: '나머지 시설 1가지 보기' }));
    expect(rows()).toEqual(['elevator', 'toilet', 'nursing_room', 'escalator']);
  });

  it.each([
    ['옛 transport', []],
    ['이 역의 자료가 하나도 없음', [amenity('toilet', '화장실')]],
  ])('%s — 칸이 없다', async (_name, amenities) => {
    await show(amenities);
    expect(screen.queryByTestId(SECTION)).toBeNull();
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('시간·전환·강등 — 리뷰 반영', () => {
  it('다음 열차를 계산했는데 남은 열차가 없으면 "오늘 운행이 끝났어요"', async () => {
    const base = timetable();
    railStationTimetable.mockResolvedValue(
      timetable({ groups: [{ ...base.groups[0]!, next_departures: [] }] }),
    );
    render(
      <FeatureDetailCardBody
        card={placeCard({
          transport_ref: { ...STATION_REF, lines: [STATION_REF.lines[1]] },
          station_timetable_available: true,
        })}
      />,
    );
    const group = await screen.findByTestId(`${ID}-station-group`);
    expect(group).toHaveTextContent('오늘 운행이 끝났어요');
    expect(group).not.toHaveTextContent('전체 시간표를 확인해');
  });

  it('역 A → B: A의 늦은 응답이 B 칸에 새지 않는다', async () => {
    const lateA = deferred<RailStationTimetableResponse>();
    railStationTimetable.mockImplementation((key: string) =>
      key.includes('1호선')
        ? lateA.promise
        : Promise.resolve(timetable({ identity_key: key, station_name: '시청' })),
    );
    const cardFor = (line: (typeof STATION_REF.lines)[number], name: string) =>
      placeCard({
        name,
        transport_ref: { ...STATION_REF, anchor_identity_key: line.identity_key, lines: [line] },
        station_timetable_available: true,
      });
    const { rerender } = render(
      <FeatureDetailCardBody card={cardFor(STATION_REF.lines[1]!, '서울역')} />,
    );
    rerender(<FeatureDetailCardBody card={cardFor(STATION_REF.lines[2]!, '시청역')} />);
    await screen.findByTestId(`${ID}-station-group`);
    lateA.resolve(
      timetable({ groups: [{ ...timetable().groups[0]!, destination_name: '서울에서온값' }] }),
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId(`${ID}-station`)).not.toHaveTextContent('서울에서온값');
    expect(screen.getByRole('heading', { name: '서울교통공사 4호선 시간표' })).toBeInTheDocument();
  });

  it('공항 A → B: A의 늦은 출도착이 B 칸에 새지 않는다', async () => {
    const lateA = deferred<AirportFlightsResponse>();
    airportFlights.mockImplementation((iata: string) =>
      iata === 'GMP'
        ? lateA.promise
        : Promise.resolve({
            ...flights(),
            iata_code: 'CJU',
            items: [flight('CJ9', 'departure', new Date(NOW + 600_000).toISOString())],
          }),
    );
    airportParking.mockResolvedValue(parking());
    const { rerender } = render(
      <FeatureDetailCardBody
        card={placeCard({ transport_ref: AIRPORT_REF, airport_insights_available: true })}
      />,
    );
    rerender(
      <FeatureDetailCardBody
        card={placeCard({
          feature_id: 'feat-cju',
          name: '제주국제공항',
          transport_ref: { kind: 'airport', iata_code: 'CJU', icao_code: null },
          airport_insights_available: true,
        })}
      />,
    );
    const list = await screen.findByTestId(`${ID}-airport-flights-list`);
    lateA.resolve(flights());
    await new Promise((r) => setTimeout(r, 0));
    expect(
      within(list)
        .getAllByTestId(`${ID}-airport-flights-flight`)
        .map((r) => r.dataset.flightNumber),
    ).toEqual(['CJ9']);
  });

  it('숫자가 든 IATA·422(서버가 키 형식 거절)는 칸이 없고 다시 시도를 반복하지 않는다', async () => {
    render(
      <FeatureDetailCardBody
        card={placeCard({
          transport_ref: { kind: 'airport', iata_code: 'A1B' },
          airport_insights_available: true,
        })}
      />,
    );
    expect(airportFlights).not.toHaveBeenCalled();
    expect(screen.queryByTestId(`${ID}-airport-flights`)).toBeNull();
  });

  it('422는 "다시 시도"가 아니라 칸을 숨긴다', async () => {
    railStationTimetable.mockRejectedValue(new ApiError('VALIDATION_ERROR', 'x', 422));
    render(
      <FeatureDetailCardBody
        card={placeCard({
          transport_ref: { ...STATION_REF, lines: [STATION_REF.lines[1]] },
          station_timetable_available: true,
        })}
      />,
    );
    await waitFor(() => expect(railStationTimetable).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByTestId(`${ID}-station-line-0`)).toBeNull());
    expect(screen.queryByText(/다시 시도/)).toBeNull();
  });

  it('자정을 넘긴 지연 편은 "+1일"', async () => {
    const late = {
      ...flights(),
      items: [
        flight('KE7', 'departure', '2026-12-02T14:50:00Z', {
          estimated_at: '2026-12-02T15:20:00Z',
          status: '지연',
        }),
      ],
    };
    airportFlights.mockResolvedValue(late);
    airportParking.mockResolvedValue(parking());
    render(
      <FeatureDetailCardBody
        card={placeCard({ transport_ref: AIRPORT_REF, airport_insights_available: true })}
      />,
    );
    const row = await screen.findByTestId(`${ID}-airport-flights-flight`);
    expect(row).toHaveTextContent('23:50');
    expect(row).toHaveTextContent('00:20+1일');
    expect(row).toHaveTextContent('예정 23:50, 변경 1일 뒤 00:20');
  });
});

describe('시계 — 분 단위 갱신·자정', () => {
  beforeEach(() => {
    vi.mocked(Date.now).mockRestore();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('열어 둔 채 시간이 지나면 떠난 편이 접히고, 한국 자정을 넘기면 새 날의 출도착을 다시 부른다', async () => {
    // 2026-12-02 23:40 KST.
    vi.setSystemTime(Date.parse('2026-12-02T14:40:00Z'));
    airportFlights.mockResolvedValue({
      ...flights(),
      items: [flight('KE1', 'departure', '2026-12-02T14:45:00Z')],
    });
    airportParking.mockResolvedValue(parking());
    render(
      <FeatureDetailCardBody
        card={placeCard({ transport_ref: AIRPORT_REF, airport_insights_available: true })}
      />,
    );
    await screen.findByTestId(`${ID}-airport-flights-list`);
    expect(airportFlights).toHaveBeenCalledTimes(1);
    // 23:40 → 00:20(다음 날): 23:45 편은 유예 30분이 지나 접히고 날짜가 바뀌어 다시 부른다.
    airportFlights.mockResolvedValue({
      ...flights(),
      local_date: '2026-12-03',
      items: [flight('KE2', 'departure', '2026-12-03T00:00:00Z')],
    });
    await act(async () => {
      vi.advanceTimersByTime(40 * 60_000);
    });
    await waitFor(() => expect(airportFlights).toHaveBeenCalledTimes(2));
    const row = await screen.findByTestId(`${ID}-airport-flights-flight`);
    expect(row).toHaveAttribute('data-flight-number', 'KE2');
    expect(airportParking).toHaveBeenCalledTimes(1);
  });

  it('역 시간표는 열린 동안 1분마다 다시 부르고, 새 응답이 올 때까지 앞 응답을 그대로 보인다', async () => {
    vi.setSystemTime(NOW);
    railStationTimetable.mockResolvedValue(timetable());
    render(
      <FeatureDetailCardBody
        card={placeCard({
          transport_ref: { ...STATION_REF, lines: [STATION_REF.lines[1]] },
          station_timetable_available: true,
        })}
      />,
    );
    await screen.findByTestId(`${ID}-station-group`);
    expect(railStationTimetable).toHaveBeenCalledTimes(1);
    const next = deferred<RailStationTimetableResponse>();
    railStationTimetable.mockReturnValue(next.promise);
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(railStationTimetable).toHaveBeenCalledTimes(2);
    // 다시 부르는 동안에도 앞 시간표가 남는다(깜빡이지 않는다).
    expect(screen.getByTestId(`${ID}-station-group`)).toHaveTextContent('10:03');
    const base = timetable();
    await act(async () => {
      next.resolve(
        timetable({
          groups: [{ ...base.groups[0]!, next_departures: [base.groups[0]!.next_departures[2]!] }],
        }),
      );
    });
    const list = within(screen.getByTestId(`${ID}-station-group`)).getByRole('list', {
      name: '다음 열차',
    });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['10:1918분 뒤']);
  });

  it('다시 부르기가 실패하는 동안 떠난 열차를 다음 열차로 보이지 않는다', async () => {
    vi.setSystemTime(NOW);
    railStationTimetable.mockResolvedValueOnce(timetable());
    railStationTimetable.mockRejectedValue(new ApiError('UPSTREAM', 'x', 503));
    render(
      <FeatureDetailCardBody
        card={placeCard({
          transport_ref: { ...STATION_REF, lines: [STATION_REF.lines[1]] },
          station_timetable_available: true,
        })}
      />,
    );
    const group = await screen.findByTestId(`${ID}-station-group`);
    const pass = (minutes: number) =>
      act(async () => {
        vi.advanceTimersByTime(minutes * 60_000);
      });
    await pass(5);
    expect(
      within(group)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['10:116분 뒤', '10:1914분 뒤']);
    // 받은 열차가 모두 떠나면 운행이 끝났다고 하지 않는다.
    await pass(15);
    expect(group).toHaveTextContent('전체 시간표를 확인해 주세요.');
  });
});
