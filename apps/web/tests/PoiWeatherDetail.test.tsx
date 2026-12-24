import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@pinvi/api-client';
import { formatTemp } from '@pinvi/domain';
import type { FeatureWeatherCard, TripWeatherCard, WeatherMetric } from '@pinvi/schemas';
import { DayWeatherMark } from '@/components/weather/DayWeatherMark';
import { TripWeatherSummary } from '@/components/trips/TripWeatherSummary';
import { __resetPoiWeatherForTest } from '@/lib/usePoiWeather';
import {
  __resetPoiWeatherDetailForTest,
  WeatherDetailAvailableContext,
} from '@/lib/usePoiWeatherDetail';

// ADR-086 — 열어서 보는 날씨 상세만 weather 직접(`/pois/{poi}/weather/detail`), 늘 보이는 기본 화면은 기본 카드 그대로.

/** 서버가 상세를 켰다고 알려 준 여행 화면(trip view `weather_detail_available=true`). */
function On({ children }: { children: React.ReactNode }) {
  return (
    <WeatherDetailAvailableContext.Provider value={true}>
      {children}
    </WeatherDetailAvailableContext.Provider>
  );
}

const NOW = Date.parse('2026-11-16T03:00:00Z'); // 12:00 KST
const CARD_KEY = 'weather-card:seoul';

function nowcast(temp: number): WeatherMetric {
  return {
    forecast_style: 'nowcast',
    metric_key: 'T1H',
    value_number: temp,
    unit: 'deg_c',
    provider: 'python-kma-api',
    valid_at: '2026-11-16T03:00:00Z',
  };
}

function featureCard(metrics: WeatherMetric[]): FeatureWeatherCard {
  return {
    feature_id: 'f_1',
    is_stale: false,
    latest_at: '2026-11-16T03:00:00Z',
    source_styles: [...new Set(metrics.map((m) => m.forecast_style))],
    metrics,
  };
}

function forecastMetrics(day: string, temp: number, humidity: number): WeatherMetric[] {
  const at = `${day}T03:00:00Z`;
  return [
    {
      forecast_style: 'short',
      metric_key: 'TMP',
      metric_name: '기온',
      valid_at: at,
      value_number: temp,
      unit: '℃',
    },
    {
      forecast_style: 'short',
      metric_key: 'REH',
      metric_name: '습도',
      valid_at: at,
      value_number: humidity,
      unit: '%',
    },
  ];
}

function tripCard(metrics: WeatherMetric[]): TripWeatherCard {
  return {
    asof: '2026-11-18T00:00:00+09:00',
    latest_at: null,
    is_stale: false,
    source_styles: ['short'],
    metrics,
  };
}

/** 오늘 일자의 장소 줄에 있는 날씨. 여행과 함께 온 카드는 11.3도다. */
function Mark({ poiId, placeName }: { poiId: string; placeName: string }) {
  return (
    <DayWeatherMark
      tripId="t1"
      poiId={poiId}
      placeName={placeName}
      date="2026-11-16"
      card={tripCard([nowcast(11.3)])}
    />
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  __resetPoiWeatherForTest(async () => featureCard([nowcast(11.3)]));
  __resetPoiWeatherDetailForTest();
});

afterEach(() => {
  vi.useRealTimers();
  __resetPoiWeatherForTest();
  __resetPoiWeatherDetailForTest();
});

describe('장소 예보 팝업 (DayWeatherMark)', () => {
  it('배지는 기본 카드, 연 팝업은 weather 직접 상세로 그린다', async () => {
    const detail = vi.fn(async () => featureCard([nowcast(20.5)]));
    __resetPoiWeatherDetailForTest(detail);
    render(
      <On>
        <Mark poiId="p1" placeName="하회마을" />
      </On>,
    );
    const badge = await screen.findByTestId('day-weather');
    expect(badge).toHaveTextContent(formatTemp(11.3));
    expect(detail).not.toHaveBeenCalled(); // 늘 보이는 배지는 상세를 부르지 않는다
    fireEvent.click(badge);
    await waitFor(() =>
      expect(screen.getByTestId('weather-current-temp')).toHaveTextContent(formatTemp(20.5)),
    );
    expect(detail).toHaveBeenCalledTimes(1);
    expect(detail).toHaveBeenCalledWith('t1', 'p1', expect.objectContaining({ date: undefined }));
    // 배지는 여전히 기본 카드다.
    expect(badge).toHaveTextContent(formatTemp(11.3));
  });

  it('꺼진 배포(404 WEATHER_DETAIL_DISABLED)면 기본 카드 그대로이고 그 탭에서 다시 묻지 않는다', async () => {
    const detail = vi.fn(async (): Promise<FeatureWeatherCard> => {
      throw new ApiError('WEATHER_DETAIL_DISABLED', 'off', 404);
    });
    __resetPoiWeatherDetailForTest(detail);
    render(
      <On>
        <Mark poiId="p1" placeName="하회마을" />
        <Mark poiId="p2" placeName="병산서원" />
      </On>,
    );
    await waitFor(() => expect(screen.getAllByTestId('day-weather')).toHaveLength(2));
    fireEvent.click(screen.getAllByTestId('day-weather')[0]!);
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('weather-current-temp')).toHaveTextContent(formatTemp(11.3));
    fireEvent.click(screen.getAllByTestId('day-weather')[1]!);
    await waitFor(() =>
      expect(screen.getAllByTestId('weather-current-temp').length).toBeGreaterThan(0),
    );
    expect(detail).toHaveBeenCalledTimes(1);
  });

  it('값 없는 상세는 기본 카드를 이기지 않는다', async () => {
    const detail = vi.fn(async () => featureCard([]));
    __resetPoiWeatherDetailForTest(detail);
    render(
      <On>
        <Mark poiId="p1" placeName="하회마을" />
      </On>,
    );
    fireEvent.click(await screen.findByTestId('day-weather'));
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('weather-current-temp')).toHaveTextContent(formatTemp(11.3));
    expect(screen.queryByTestId('weather-empty')).not.toBeInTheDocument();
  });

  it('서버가 켜졌다고 알려 주지 않으면(꺼진 배포·공유 화면) 팝업을 열어도 상세 요청이 0건이다', async () => {
    const detail = vi.fn(async () => featureCard([nowcast(20.5)]));
    __resetPoiWeatherDetailForTest(detail);
    render(<Mark poiId="p1" placeName="하회마을" />);
    fireEvent.click(await screen.findByTestId('day-weather'));
    expect(await screen.findByTestId('weather-current-temp')).toHaveTextContent(formatTemp(11.3));
    expect(detail).not.toHaveBeenCalled();
  });

  it('일시 장애(503)면 기본 카드로 남는다', async () => {
    const detail = vi.fn(async (): Promise<FeatureWeatherCard> => {
      throw new ApiError('WEATHER_DETAIL_UNAVAILABLE', 'down', 503, { reason: 'busy' }, 5);
    });
    __resetPoiWeatherDetailForTest(detail);
    render(
      <On>
        <Mark poiId="p1" placeName="하회마을" />
      </On>,
    );
    fireEvent.click(await screen.findByTestId('day-weather'));
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('weather-current-temp')).toHaveTextContent(formatTemp(11.3));
    expect(screen.queryByTestId('weather-empty')).not.toBeInTheDocument();
  });
});

describe('날짜 날씨 요약 (TripWeatherSummary)', () => {
  it('기본 카드로 그리고 "+N"을 누른 뒤에만 그 날짜의 weather 직접 상세를 읽어 바꿔 그린다', async () => {
    const detail = vi.fn(async () => featureCard(forecastMetrics('2026-11-18', 30, 80)));
    __resetPoiWeatherDetailForTest(detail);
    render(
      <On>
        <TripWeatherSummary
          weather={{ state: 'found', card_key: CARD_KEY }}
          weatherCards={{ [CARD_KEY]: tripCard(forecastMetrics('2026-11-18', 20, 60)) }}
          date="2026-11-18"
          detailTarget={{ tripId: 't1', poiId: 'p1' }}
        />
      </On>,
    );
    const summary = screen.getByTestId('trip-weather-summary');
    expect(summary).toHaveTextContent('20℃');
    expect(detail).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('trip-weather-more'));
    await waitFor(() => expect(summary).toHaveTextContent('30℃'));
    expect(summary).toHaveTextContent('80%');
    expect(detail).toHaveBeenCalledWith(
      't1',
      'p1',
      expect.objectContaining({ date: '2026-11-18' }),
    );
  });

  it('지난 날은 시간대별(아침/점심/저녁)을 weather 직접 상세로 읽는다', async () => {
    const slot = (key: string, value: number): WeatherMetric => ({
      forecast_style: 'daily_summary',
      metric_key: key,
      timeline_bucket: 'morning',
      valid_at: '2026-11-14T20:00:00Z',
      valid_from: '2026-11-14T20:00:00Z',
      valid_until: '2026-11-15T02:00:00Z',
      value_number: value,
      unit: 'deg_c',
      provider: 'python-kma-api',
    });
    const detail = vi.fn(async () =>
      featureCard([slot('SLOT_TEMP_MIN', 3), slot('SLOT_TEMP_MAX', 9)]),
    );
    __resetPoiWeatherDetailForTest(detail);
    render(
      <On>
        <TripWeatherSummary
          weather={{ state: 'no_data' }}
          weatherCards={{}}
          date="2026-11-15"
          detailTarget={{ tripId: 't1', poiId: 'p1' }}
        />
      </On>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('trip-weather-summary')).toHaveTextContent('아침'),
    );
    expect(detail).toHaveBeenCalledWith(
      't1',
      'p1',
      expect.objectContaining({ date: '2026-11-15' }),
    );
  });

  it('꺼진 배포면 지난 날도 상세를 부르지 않는다', async () => {
    const detail = vi.fn(async () => featureCard([]));
    __resetPoiWeatherDetailForTest(detail);
    render(
      <TripWeatherSummary
        weather={{ state: 'found', card_key: CARD_KEY }}
        weatherCards={{ [CARD_KEY]: tripCard(forecastMetrics('2026-11-15', 20, 60)) }}
        date="2026-11-15"
        detailTarget={{ tripId: 't1', poiId: 'p1' }}
      />,
    );
    expect(screen.getByTestId('trip-weather-summary')).toHaveTextContent('20℃');
    expect(detail).not.toHaveBeenCalled();
  });

  it('기준 장소가 없으면(공유 화면 등) 상세를 부르지 않는다', async () => {
    const detail = vi.fn(async () => featureCard(forecastMetrics('2026-11-18', 30, 80)));
    __resetPoiWeatherDetailForTest(detail);
    render(
      <TripWeatherSummary
        weather={{ state: 'found', card_key: CARD_KEY }}
        weatherCards={{ [CARD_KEY]: tripCard(forecastMetrics('2026-11-18', 20, 60)) }}
        date="2026-11-18"
      />,
    );
    fireEvent.click(screen.getByTestId('trip-weather-more'));
    expect(screen.getByTestId('trip-weather-summary')).toHaveTextContent('60%');
    expect(detail).not.toHaveBeenCalled();
  });
});
