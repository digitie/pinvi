import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { FeatureWeatherCard, TripViewPoi } from '@pinvi/schemas';
import { WeatherBadge } from '@/components/weather/WeatherBadge';
import {
  WeatherForecastBody,
  WeatherForecastPopup,
} from '@/components/weather/WeatherForecastPopup';
import { TripPoiList } from '@/components/trips/TripPoiList';
import { __resetPoiWeatherForTest, refreshPoiWeather, usePoiWeather } from '@/lib/usePoiWeather';
import { __resetPoiWeatherDetailForTest } from '@/lib/usePoiWeatherDetail';

const NOW = Date.parse('2026-11-16T03:00:00Z'); // 12:00 KST

const CARD: FeatureWeatherCard = {
  feature_id: 'f_1',
  is_stale: false,
  latest_at: '2026-11-16T03:00:00Z',
  source_styles: ['nowcast', 'short', 'advisory'],
  metrics: [
    {
      forecast_style: 'nowcast',
      metric_key: 'T1H',
      value_number: 11.3,
      unit: 'deg_c',
      provider: 'python-kma-api',
      valid_at: '2026-11-16T03:00:00Z',
    },
    {
      forecast_style: 'ultra_short',
      metric_key: 'SKY',
      value_number: 1,
      unit: 'code',
      provider: 'python-kma-api',
      valid_at: '2026-11-16T03:00:00Z',
    },
    {
      forecast_style: 'short',
      metric_key: 'TMP',
      value_number: 13,
      unit: 'deg_c',
      provider: 'python-kma-api',
      valid_at: '2026-11-16T05:00:00Z',
    },
    {
      forecast_style: 'short',
      metric_key: 'POP',
      value_number: 60,
      unit: '%',
      provider: 'python-kma-api',
      valid_at: '2026-11-16T05:00:00Z',
    },
    {
      forecast_style: 'short',
      metric_key: 'TMP',
      value_number: 4,
      unit: 'deg_c',
      provider: 'python-kma-api',
      valid_at: '2026-11-16T12:00:00Z',
    },
    {
      forecast_style: 'short',
      metric_key: 'TMP',
      value_number: 8,
      unit: 'deg_c',
      provider: 'python-kma-api',
      valid_at: '2026-11-17T03:00:00Z',
    },
    {
      forecast_style: 'advisory',
      metric_key: 'WRN',
      value_text: '강풍주의보',
      severity: '주의보',
      provider: 'python-kma-api',
      valid_until: '2026-11-17T00:00:00Z',
    },
  ],
};

beforeEach(() => {
  // 상세(ADR-086)는 꺼진 배포처럼 — 이 시험은 기본 카드만 다룬다(네트워크로 나가지 않게).
  __resetPoiWeatherDetailForTest();
  // Date만 고정한다 — 타이머까지 가짜로 바꾸면 waitFor·Promise가 멈춘다.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  __resetPoiWeatherForTest();
  vi.useRealTimers();
});

describe('WeatherBadge', () => {
  it('shows icon, current temperature and today max/min', () => {
    const onOpen = vi.fn();
    render(<WeatherBadge card={CARD} now={NOW} onOpen={onOpen} />);
    const badge = screen.getByTestId('weather-badge');
    expect(within(badge).getByTestId('weather-badge-temp')).toHaveTextContent('11°');
    expect(within(badge).getByTestId('weather-badge-range')).toHaveTextContent('13°/4°');
    // 칸 사이의 빈칸은 실제 브라우저가 넣는다.
    expect(badge).toHaveAccessibleName(
      /^현재 맑음\s*11°\s*최고\/최저\s*13°\/4°\s*기상 특보 1건\s*— 날씨 예보 열기$/,
    );
    expect(badge.querySelector('[data-weather-condition="clear"]')).not.toBeNull();
    fireEvent.click(badge);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('상세 머리글의 날씨 버튼은 옅은 바탕·화살표를 두고 최고·최저를 뺀다', () => {
    render(<WeatherBadge card={CARD} now={NOW} variant="pill" onOpen={() => {}} />);
    const pill = screen.getByRole('button', { name: /날씨 예보 보기$/ });
    expect(pill).toHaveAccessibleName(
      /^현재 맑음\s*11°\s*최고 13° 최저 4°\s*기상 특보 1건\s*— 날씨 예보 보기$/,
    );
    expect(pill).toHaveClass('min-h-12', 'bg-surface-strong', 'rounded-full');
    expect(pill).not.toHaveAttribute('aria-haspopup');
    expect(within(pill).queryByTestId('weather-badge-range')).toBeNull();
  });

  it('renders nothing when there is no usable weather (quiet failure)', () => {
    const { container } = render(
      <WeatherBadge card={{ ...CARD, metrics: [] }} now={NOW} onOpen={() => {}} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('WeatherForecastPopup', () => {
  it('shows current, alerts, hourly strip with POP and daily max/min', () => {
    render(
      <WeatherForecastPopup
        open
        onClose={() => {}}
        placeName="하회마을"
        card={CARD}
        now={NOW}
        onRefresh={() => {}}
      />,
    );
    expect(screen.getByText('하회마을 날씨')).toBeInTheDocument();
    expect(screen.getByTestId('weather-current-temp')).toHaveTextContent('11°');
    expect(screen.getByTestId('weather-current-details')).toHaveTextContent('최고 13° · 최저 4°');
    // 머리글 글자 없이 칸 이름만 남긴다.
    expect(screen.queryByText('시간별 예보')).toBeNull();
    expect(screen.getByRole('region', { name: '시간별 예보' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '일별 예보' })).toBeInTheDocument();
    expect(screen.getByTestId('weather-alerts')).toHaveTextContent('강풍주의보');
    const hours = screen.getAllByTestId('weather-hour');
    expect(hours[0]).toHaveTextContent('14시');
    expect(hours[0]).toHaveTextContent('60%');
    const days = screen.getAllByTestId('weather-day');
    expect(days.map((day) => day.textContent)).toEqual([
      expect.stringContaining('오늘'),
      expect.stringContaining('내일'),
    ]);
    expect(screen.getByText(/출처: 기상청/)).toBeInTheDocument();
  });

  it('tells the user when nothing could be loaded', () => {
    render(
      <WeatherForecastPopup open onClose={() => {}} placeName="x" card={null} failed now={NOW} />,
    );
    expect(screen.getByTestId('weather-empty')).toHaveTextContent('날씨를 불러오지 못했습니다.');
  });
});

describe('WeatherForecastBody in a place detail', () => {
  it('shows one line without a close button when the place has no weather', () => {
    const empty = { ...CARD, metrics: [], latest_at: null };
    const { rerender } = render(<WeatherForecastBody card={empty} onClose={() => {}} now={NOW} />);
    expect(screen.getByTestId('weather-empty')).toHaveTextContent(
      '이 장소의 날씨 정보가 없습니다.',
    );
    expect(screen.queryByTestId('weather-close')).toBeNull();
    rerender(<WeatherForecastBody card={CARD} onClose={() => {}} now={NOW} />);
    expect(screen.getByTestId('weather-close')).toBeInTheDocument();
  });
});

/** 장소 상세·예보 창처럼 그 장소의 날씨를 읽는 자리. */
function Reader({ poiId }: { poiId: string }) {
  const weather = usePoiWeather('t1', poiId);
  return <span data-testid="reader">{weather.status}</span>;
}

describe('장소 날씨 공유 캐시', () => {
  it('같은 장소는 한 번만 받고, 새로 고치면 다시 받는다', async () => {
    const loader = vi.fn(async () => CARD);
    __resetPoiWeatherForTest(loader);
    render(
      <>
        <Reader poiId="p1" />
        <Reader poiId="p1" />
      </>,
    );
    await waitFor(() => expect(loader).toHaveBeenCalledTimes(1));
    await act(async () => {
      refreshPoiWeather('t1');
    });
    await waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
  });

  it('limits concurrent requests', async () => {
    let inFlight = 0;
    let peak = 0;
    const resolvers: Array<() => void> = [];
    __resetPoiWeatherForTest(
      () =>
        new Promise<FeatureWeatherCard>((resolve) => {
          inFlight += 1;
          peak = Math.max(peak, inFlight);
          resolvers.push(() => {
            inFlight -= 1;
            resolve(CARD);
          });
        }),
    );
    render(
      <>
        {['a', 'b', 'c', 'd'].map((id) => (
          <Reader key={id} poiId={id} />
        ))}
      </>,
    );
    await waitFor(() => expect(resolvers.length).toBe(2));
    expect(peak).toBe(2);
    await act(async () => {
      resolvers.splice(0).forEach((resolve) => resolve());
    });
    await waitFor(() => expect(resolvers.length).toBe(2));
    await act(async () => {
      resolvers.splice(0).forEach((resolve) => resolve());
    });
    expect(peak).toBe(2);
  });
});

describe('장소 줄의 그 날짜 날씨', () => {
  const poi = {
    poi_id: 'p9',
    feature_id: 'f_9',
    sort_order: 'a0',
    title: '경복궁',
    feature: {},
    marker_color: null,
    marker_icon: null,
    display_marker_color: null,
    feature_resolution_state: 'found',
    user_note: null,
    planned_arrival_at: null,
    planned_departure_at: null,
    budget_amount: null,
    actual_amount: null,
    currency: 'KRW',
    user_url: null,
    rise_set: null,
    feature_link_broken_at: null,
    version: 1,
    created_at: '2026-11-16T00:00:00Z',
    updated_at: '2026-11-16T00:00:00Z',
  } as unknown as TripViewPoi;

  const cards = { p9: { ...CARD, asof: CARD.latest_at!, latest_at: null, is_stale: false } };
  const row = (date: string | null) => (
    <TripPoiList pois={[poi]} tripId="t9" dayDate={date} dayWeatherCards={cards} />
  );

  it('오늘은 지금 기온, 앞날은 그날 예보, 지난 날과 날짜 없는 날은 빈 자리다', () => {
    const loader = vi.fn(async () => CARD);
    __resetPoiWeatherForTest(loader);
    const { rerender } = render(row('2026-11-16'));
    expect(screen.getByTestId('day-weather')).toHaveTextContent(/지금 .*11°$/);
    rerender(row('2026-11-17'));
    expect(screen.getByTestId('day-weather')).toHaveTextContent(/그날 예보 .*°\/-?\d+°$/);
    for (const date of ['2026-11-15', null]) {
      rerender(row(date));
      expect(screen.queryByTestId('day-weather')).toBeNull();
      expect(screen.getByTestId('day-weather-empty')).toBeInTheDocument();
    }
    // 여행과 함께 온 카드만 읽는다.
    expect(loader).not.toHaveBeenCalled();
  });

  it('날씨를 누르면 장소를 고르지 않고 예보를 연다', async () => {
    const loader = vi.fn(async () => CARD);
    __resetPoiWeatherForTest(loader);
    const onSelectPoi = vi.fn();
    render(
      <TripPoiList
        pois={[poi]}
        tripId="t9"
        dayDate="2026-11-16"
        dayWeatherCards={cards}
        onSelectPoi={onSelectPoi}
      />,
    );
    fireEvent.click(screen.getByTestId('day-weather'));
    expect(onSelectPoi).not.toHaveBeenCalled();
    expect(await screen.findByTestId('weather-forecast-popup')).toBeInTheDocument();
    expect(loader).toHaveBeenCalledWith('t9', 'p9');
  });
});
