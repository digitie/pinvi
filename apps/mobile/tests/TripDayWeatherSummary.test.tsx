import type { ComponentProps } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import type { TripWeatherResolution } from '@pinvi/schemas';
import { TripDayWeatherSummary } from '../components/TripDayWeatherSummary';
import { rainyDayCard } from './fixtures/weather';

const { refreshDayWeather, refreshPoiWeather } = vi.hoisted(() => ({
  refreshDayWeather: vi.fn(),
  refreshPoiWeather: vi.fn(),
}));
vi.mock('../lib/api', () => ({ api: { trips: { refreshDayWeather } } }));
vi.mock('../lib/poiWeather', () => ({ refreshPoiWeather }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-27T16:00:00Z'));
  refreshDayWeather.mockReset();
  refreshPoiWeather.mockReset();
});
afterEach(() => vi.useRealTimers());

type Day = ComponentProps<typeof TripDayWeatherSummary>['day'];
function day(resolution: TripWeatherResolution): Day {
  return {
    day_index: 2,
    date: '2026-12-27',
    effective_date: '2026-12-28',
    pois: [
      { poi_id: 'first', feature_id: 'same', title: '남산' },
      { poi_id: 'other', feature_id: 'same', title: '서울역' },
    ],
    weather_by_feature_id: { 'poi:first': resolution, same: { state: 'unavailable' } },
    weather_cards: { rain: rainyDayCard() },
  };
}
const onOpen = vi.fn();
function mount(input: Day, canEdit = true) {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <TripDayWeatherSummary day={input} tripId="trip" canEdit={canEdit} onOpen={onOpen} />
    </QueryClientProvider>,
  );
  return invalidate;
}

it('첫 장소 개별 카드와 한국 유효 날짜를 우선하고 다른 날짜를 제외한다', () => {
  const input = day({ state: 'found', card_key: 'rain' });
  input.weather_cards.rain!.metrics.push(
    {
      forecast_style: 'short',
      metric_key: 'TMX',
      valid_at: '2026-12-28T03:00:00Z',
      value_number: 19,
      unit: 'deg_c',
    },
    {
      forecast_style: 'short',
      metric_key: 'POP',
      valid_at: '2026-12-28T03:00:00Z',
      value_number: 0,
      unit: '%',
    },
    {
      forecast_style: 'short',
      metric_key: 'TMX',
      valid_at: '2026-12-28T16:00:00Z',
      value_number: 38,
      unit: 'deg_c',
    },
  );
  mount(input);
  expect(screen.getByText(/비 · 현재 12° · 최고 19°.*최대 강수확률 0%/)).toBeTruthy();
  expect(screen.getByText(/^남산 기준 · 기상청/)).toBeTruthy();
  onOpen.mockClear();
  fireEvent.click(screen.getByRole('button', { name: /장소별 날씨 보기 · 2곳/ }));
  expect(onOpen).toHaveBeenCalledOnce();
  expect(screen.queryByText('날씨 새로고침')).toBeNull();
  expect(refreshDayWeather).not.toHaveBeenCalled();
});

it('지난 일자 시간대별 요약은 0도와 강수량 0을 보존한다', () => {
  const input = day({ state: 'found', card_key: 'rain' });
  input.effective_date = null;
  input.weather_cards.rain!.metrics = ['SLOT_TEMP_MIN', 'SLOT_TEMP_MAX', 'SLOT_PRECIP_SUM'].map(
    (metric_key, index) => ({
      metric_key,
      forecast_style: 'daily_summary',
      effective_at: '2026-12-26T22:00:00Z',
      timeline_bucket: 'morning',
      value_number: index === 1 ? 3 : 0,
    }),
  );
  mount(input);
  expect(screen.getByRole('button', { name: /아침 0~3°C · 강수 0mm/ })).toBeTruthy();
  expect(screen.getByText('0~3°')).toBeTruthy();
});

it.each(['retired', 'suppressed', 'missing'] as const)(
  '상태 %s 에서 새로고침을 제공하지 않는다',
  (state) => {
    mount(day({ state }));
    expect(screen.queryByText('날씨 새로고침')).toBeNull();
  },
);
it('예보 범위 밖이면 서버의 마지막 날짜를 표시하고 갱신하지 않는다', () => {
  mount(day({ state: 'no_data', forecast_until: '2026-12-27' }));
  expect(screen.getByText(/예보는 2026-12-27/)).toBeTruthy();
  expect(screen.queryByText('날씨 새로고침')).toBeNull();
});
it('읽기 전용이면 일시 장애에도 버튼이 없다', () => {
  mount(day({ state: 'unavailable' }), false);
  expect(screen.getByText(/일시적으로/)).toBeTruthy();
  expect(screen.queryByText('날씨 새로고침')).toBeNull();
});
it('오래된 날씨를 수동 갱신하면 해당 여행과 첫 장소만 다시 읽는다', async () => {
  refreshDayWeather.mockResolvedValue({ refreshed: 1 });
  const input = day({ state: 'found', card_key: 'rain' });
  input.weather_cards.rain!.is_stale = true;
  const invalidate = mount(input);
  expect(screen.getByText(/오래된 정보/)).toBeTruthy();
  expect(screen.getByText(/기준 \(KST\)/)).toBeTruthy();
  fireEvent.click(screen.getByText('날씨 새로고침'));
  await screen.findByText('날씨를 다시 확인했습니다. 예보는 보통 열흘 앞까지만 있습니다.');
  expect(refreshDayWeather).toHaveBeenCalledExactlyOnceWith('trip', 2, { poi_id: 'first' });
  expect(refreshPoiWeather).toHaveBeenCalledExactlyOnceWith('trip', 'first');
  expect(invalidate).toHaveBeenCalledExactlyOnceWith({
    queryKey: queryKeys.trips.detail('trip'),
    exact: true,
  });
});
it('요청 중 중복 실행을 막고 대기 안내와 오류에서 목록 재조회를 건너뛴다', async () => {
  let complete!: (response: object) => void;
  refreshDayWeather
    .mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    )
    .mockRejectedValueOnce(new Error('서버 원문'));
  const invalidate = mount(day({ state: 'no_data' }));
  const button = screen.getByRole('button', { name: '날씨 새로고침' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(refreshDayWeather).toHaveBeenCalledTimes(1);
  await act(async () => {
    complete({ refreshed: 0, cooldown: 1, retry_after_seconds: 12 });
  });
  expect(screen.getByText(/12초 뒤/)).toBeTruthy();
  expect(invalidate).not.toHaveBeenCalled();
  vi.setSystemTime(Date.now() + 12_000);
  const retry = screen.getByRole('button', { name: '날씨 새로고침', busy: false });
  await act(async () => {
    fireEvent.click(retry);
  });
  expect(refreshDayWeather).toHaveBeenCalledTimes(2);
  expect(screen.getByText(/새로 고치지 못했습니다/)).toBeTruthy();
  expect(screen.queryByText(/서버 원문/)).toBeNull();
  expect(invalidate).not.toHaveBeenCalled();
  expect(refreshPoiWeather).not.toHaveBeenCalled();
});

it('기온이 없는 시간대는 받은 값을 대신 적는다', () => {
  const input = day({ state: 'found', card_key: 'rain' });
  input.effective_date = null;
  input.weather_cards.rain!.metrics = [
    {
      metric_key: 'SLOT_HUMIDITY_AVG',
      forecast_style: 'daily_summary',
      effective_at: '2026-12-26T22:00:00Z',
      timeline_bucket: 'morning',
      value_number: 86,
    },
  ];
  mount(input);
  expect(screen.getByText('습도 86%')).toBeTruthy();
});
