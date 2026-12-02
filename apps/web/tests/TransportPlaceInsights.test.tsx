import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type {
  AirportFlightsResponse,
  AirportParkingResponse,
  FeatureDetailCard,
  RailStationTimetableResponse,
} from '@pinvi/schemas';

const airportFlights = vi.fn();
const airportParking = vi.fn();
const railStationTimetable = vi.fn();
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pinvi/api-client')>();
  return {
    ...actual,
    transportApi: () => ({ airportFlights, airportParking, railStationTimetable }),
  };
});

import { ApiError } from '@pinvi/api-client';
import { FeatureDetailCardSchema } from '@pinvi/schemas';
import { FeatureDetailCardBody } from '@/components/map/FeatureDetailCardBody';

const ID = 'feature-detail-card-body';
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
  railStationTimetable.mockReset();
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
    expect(screen.getByTestId(`${ID}-airport-flights-meta`)).toHaveTextContent(
      '지난 출발 1편은 접었습니다',
    );
    fireEvent.click(screen.getByTestId(`${ID}-airport-flights-more`));
    expect(within(list).getAllByTestId(`${ID}-airport-flights-flight`)).toHaveLength(12);
    expect(screen.queryByTestId(`${ID}-airport-flights-more`)).toBeNull();
  });

  it('도착으로 바꾸면 같은 응답에서 도착편 — 변경 시각과 상태 원문', async () => {
    airportFlights.mockResolvedValue(flights());
    airportParking.mockResolvedValue(parking());
    render(<FeatureDetailCardBody card={card()} />);
    await screen.findByTestId(`${ID}-airport-flights-list`);
    const arrival = screen.getByTestId(`${ID}-airport-flights-direction-arrival`);
    expect(arrival).toHaveAttribute('aria-pressed', 'false');
    expect(arrival).toHaveTextContent('도착 1편');
    fireEvent.click(arrival);
    expect(arrival).toHaveAttribute('aria-pressed', 'true');
    const rows = screen.getAllByTestId(`${ID}-airport-flights-flight`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('예정 10:40, 변경 11:05');
    expect(rows[0]).toHaveTextContent('지연');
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
    expect(screen.queryByRole('heading', { name: '오늘 운항' })).toBeNull();
  });
});

describe('공항 — 주차장 현황·통계', () => {
  const card = () => placeCard({ transport_ref: AIRPORT_REF, airport_insights_available: true });

  it('합계·평소 대비·주차장별 여유/전체·오래된 관측·요일 패턴(오늘 = 수요일)', async () => {
    airportFlights.mockResolvedValue(flights());
    airportParking.mockResolvedValue(parking());
    render(<FeatureDetailCardBody card={card()} />);
    const section = await screen.findByTestId(`${ID}-airport-parking`);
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
    await screen.findByTestId(`${ID}-airport-parking-lots`);
    expect(screen.queryByTestId(`${ID}-airport-parking-pattern`)).toBeNull();
    expect(screen.queryByTestId(`${ID}-airport-parking-typical-now`)).toBeNull();
    expect(screen.getByTestId(`${ID}-airport-parking-stale`)).toBeInTheDocument();
  });
});

describe('지하철역 — 노선별 시간표', () => {
  const card = () =>
    placeCard({ name: '서울역', transport_ref: STATION_REF, station_timetable_available: true });

  it('일반철도·KTX 노선은 부르지도 그리지도 않고, 도시철도 노선마다 다음 열차 3개·첫차·막차', async () => {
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
    expect(railStationTimetable).toHaveBeenCalledTimes(2);
    const keys = railStationTimetable.mock.calls.map((call) => call[0]);
    expect(keys).toEqual(['서울교통공사|1호선|133|서울역', '서울교통공사|4호선|426|서울역']);
    expect(station.querySelector('[data-identity-key^="kric_general_portal"]')).toBeNull();
    const group = await screen.findByTestId(`${ID}-station-line-group`);
    expect(within(group).getByRole('heading', { name: '인천 방면' })).toBeInTheDocument();
    const next = within(group).getByRole('list', { name: '다음 열차' });
    expect(
      within(next)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['10:03', '10:11', '10:19']);
    expect(group).toHaveTextContent('첫차 05:20 · 막차 23:51');
    expect(
      within(station).getByRole('heading', { name: '서울교통공사 1호선' }),
    ).toBeInTheDocument();
    const notice = await screen.findByTestId(`${ID}-station-line-notice`);
    expect(notice).toHaveAttribute('data-status', 'not_collected');
    expect(notice).toHaveTextContent('아직 이 노선의 시간표를 수집하지 않았습니다');
    expect(station).toHaveTextContent('실시간 도착 정보가 아닙니다');
  });

  it('전체 시간표는 펼친 뒤에만 공통 표로 그린다', async () => {
    railStationTimetable.mockResolvedValue(timetable());
    render(
      <FeatureDetailCardBody
        card={placeCard({
          transport_ref: { ...STATION_REF, lines: [STATION_REF.lines[1]] },
          station_timetable_available: true,
        })}
      />,
    );
    const full = await screen.findByTestId(`${ID}-station-line-full`);
    expect(full).toHaveTextContent('전체 시간표 3회');
    expect(within(full).queryByRole('table')).toBeNull();
    (full as HTMLDetailsElement).open = true;
    fireEvent(full, new Event('toggle'));
    const table = await within(full).findByRole('table', { name: '인천 방면 오늘 전체 시간표' });
    expect(within(table).getAllByRole('row').length).toBeGreaterThanOrEqual(4);
  });

  it('404(노선 시간표 없음)면 그 노선만 사라진다', async () => {
    railStationTimetable.mockImplementation((key: string) =>
      key.includes('4호선')
        ? Promise.reject(
            new ApiError('RAIL_STATION_TIMETABLE_UNAVAILABLE', 'x', 404, {
              reason: 'station_not_found',
            }),
          )
        : Promise.resolve(timetable()),
    );
    render(<FeatureDetailCardBody card={card()} />);
    await screen.findByTestId(`${ID}-station-line-group`);
    await waitFor(() => expect(screen.getAllByTestId(`${ID}-station-line`)).toHaveLength(1));
    expect(screen.queryByRole('heading', { name: '서울교통공사 4호선' })).toBeNull();
  });
});
