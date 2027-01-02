import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@pinvi/api-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { AirportInsights } from '../components/TransportInsights';

vi.mock('@pinvi/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pinvi/hooks')>()),
  useMinuteNow: () => Date.parse('2026-12-20T14:30:00Z'),
}));
const request = vi.hoisted(() =>
  vi.fn(async (path: string, ..._rest: unknown[]): Promise<unknown> => {
    if (path.endsWith('/flights'))
      return { iata_code: 'GMP', local_date: '2026-12-20', sample: false, items: [] };
    return {
      stale: true,
      totals: { lot_count: 0, available_spaces: null, total_spaces: null },
      typical_now: { comparison: 'insufficient' },
      weekday_hour_available: false,
      lots: [
        {
          parking_lot_name: '국내선',
          available_spaces: 0,
          total_spaces: 250,
          comparison: 'insufficient',
          occupied_spaces: 250,
          observed_at: '2026-12-20T10:00:00+09:00',
          fresh: false,
        },
      ],
    };
  }),
);
/** 덧붙이는 칸의 답. 정하지 않으면 이 공항에는 없는 자료다. */
const extra = vi.hoisted(() => vi.fn(async (_path: string): Promise<unknown> => Promise.reject()));
vi.mock('../lib/api', () => ({
  apiClient: {
    request: (path: string, ...rest: unknown[]) =>
      /\/(departure|buses)$/.test(path) ? extra(path) : request(path, ...rest),
  },
}));
it('공항 주차는 고를 때 펼치고 남은 자리 0과 오래된 관측을 표시한다', async () => {
  const client = new QueryClient();
  const panel = (iata: string) => (
    <QueryClientProvider client={client}>
      <AirportInsights iata={iata} />
    </QueryClientProvider>
  );
  const { rerender } = render(panel('A12'));
  expect(screen.queryByText('주차장')).toBeNull();
  expect(request).not.toHaveBeenCalled();
  rerender(panel('GMP'));
  expect(screen.queryByText(/국내선 · 여유/)).toBeNull();
  fireEvent.click(screen.getByText('주차장'));
  await screen.findByText('국내선 · 여유 0 / 250면');
  expect(screen.getByText(/오래된 정보/)).toBeTruthy();
  expect(screen.getByText(/10:00 KST/)).toBeTruthy();
  expect(screen.getByText(/점유 100%/)).toBeTruthy();
  expect(screen.queryByText('요일·시간대 통계')).toBeNull();
  expect(screen.queryByText(/평소/)).toBeNull();
  expect(request).toHaveBeenCalledWith('/transport/airports/iata/GMP/parking', expect.anything());
});

it('긴 공항명과 변경된 운항 시각을 표시하고 20편 다음 목록을 펼치고 접는다', async () => {
  const flight = {
    scheduled_at: '2026-12-20T14:30:00Z',
    estimated_at: '2026-12-20T14:45:00Z',
    origin_airport: '김포국제공항 국내선 제1여객터미널',
    destination_airport: '제주국제공항',
    direction: 'departure',
    status: '지연',
  };
  const flights = {
    iata_code: 'GMP',
    local_date: '2026-12-20',
    sample: false,
    items: Array.from({ length: 21 }, (_, i) => ({ ...flight, flight_number: 'KP' + (100 + i) })),
  };
  vi.mocked(request).mockImplementationOnce(async () => flights);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AirportInsights iata="GMP" />
    </QueryClientProvider>,
  );
  const toggle = screen.getByRole('button', { name: '오늘 운항' });
  await screen.findByText('23:45 · KP100');
  expect(screen.getAllByText('기존 예정 23:30')).toHaveLength(20);
  expect(screen.getAllByText(/김포국제공항 국내선 제1여객터미널 → 제주국제공항/)).toHaveLength(20);
  expect(screen.queryByText(/KP120/)).toBeNull();
  fireEvent.click(screen.getByText('운항 더 보기'));
  expect(screen.getByText('23:45 · KP120')).toBeTruthy();
  fireEvent.click(toggle);
  expect(screen.queryByText(/KP100/)).toBeNull();
});

it('방향 변경은 같은 응답을 쓰고 지연으로 자정을 넘긴 편은 지난 편에서 제외한다', async () => {
  const item = {
    scheduled_at: '2026-12-20T10:00:00Z',
    origin_airport: '김포',
    destination_airport: '제주',
    direction: 'departure',
  };
  vi.mocked(request)
    .mockClear()
    .mockImplementationOnce(async () => ({
      iata_code: 'GMP',
      local_date: '2026-12-20',
      items: [
        { ...item, flight_number: 'AA1' },
        {
          ...item,
          direction: 'arrival',
          flight_number: 'AB2',
          estimated_at: '2026-12-20T15:10:00Z',
        },
      ],
    }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AirportInsights iata="GMP" />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByText('지난 편 보기 · 1편'));
  expect(screen.getByText('19:00 · AA1')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '도착' }));
  expect(screen.queryByText(/AA1/)).toBeNull();
  expect(screen.getByText('00:10 (+1일) · AB2')).toBeTruthy();
  expect(request.mock.calls.filter(([path]) => path.endsWith('/flights'))).toHaveLength(1);
});

it('이 공항에 없는 자료는 단추를 만들지 않고, 잠깐 읽지 못한 것은 무엇인지 적는다', async () => {
  const fail = (flights: number, parking: number) => async (path: string) => {
    throw new ApiError('FAILED', '실패', path.endsWith('/flights') ? flights : parking);
  };
  request.mockImplementation(fail(404, 503));
  const show = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AirportInsights iata="GMP" />
      </QueryClientProvider>,
    );
  const { unmount } = show();
  await waitFor(() => expect(screen.queryByText('오늘 운항')).toBeNull());
  // 운항 자료가 없으면 첫 단추인 주차장을 연다. 직접 접으면 접은 대로 둔다.
  await screen.findByText('주차장 정보를 잠시 불러올 수 없습니다.');
  fireEvent.click(screen.getByText('주차장'));
  expect(screen.queryByText('다시 시도')).toBeNull();
  unmount();
  request.mockImplementation(fail(503, 404));
  show();
  await screen.findByText('운항 정보를 잠시 불러올 수 없습니다.');
  await waitFor(() => expect(screen.queryByText('주차장')).toBeNull());
  expect(screen.getByText('다시 시도')).toBeTruthy();
});

it('출발 수속을 맨 위에 두고 공항버스는 고를 때 펼친다', async () => {
  const seen = { collected_at: null, is_stale: false };
  extra.mockImplementation(async (path) =>
    path.endsWith('/departure')
      ? {
          airport_code: 'GMP',
          congestion: {
            ...seen,
            observed_at: '2026-12-20T14:25:00Z',
            overall_label: '보통',
            sections: [],
          },
          process_time: {
            ...seen,
            observed_at: '2026-12-20T13:20:00Z',
            operating: true,
            total_seconds: 1500,
            sections: [],
          },
          departure_gates: [],
        }
      : {
          airport_code: 'GMP',
          provider: '한국공항공사',
          collected_at: '2026-12-20T01:00:00Z',
          items: [
            {
              provider_id: '1',
              name: '6000',
              category: '시내',
              route: '공항 → 솔빛역',
              boarding_location: '1층 6번',
              suspended: false,
              cash_fare: null,
              card_fare: 1500,
              first_time: '05:00',
              last_time: null,
              interval: null,
              contact: null,
            },
          ],
        },
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AirportInsights iata="GMP" />
    </QueryClientProvider>,
  );
  expect(await screen.findByLabelText('혼잡도 · 보통 · 23:25 기준')).toBeTruthy();
  // 1시간이 지난 걸리는 시간은 보이지 않는다.
  expect(screen.queryByText('체크인부터 탑승까지')).toBeNull();
  fireEvent.click(await screen.findByText('공항버스'));
  fireEvent.click(screen.getByLabelText(/6000 · 시내/));
  expect(screen.getByText(/카드 1,500원/)).toBeTruthy();
  expect(screen.getByText('12월 20일 수집 · 출처: 한국공항공사')).toBeTruthy();
});
