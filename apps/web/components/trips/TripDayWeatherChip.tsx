'use client';

import {
  TripWeatherSummary,
  type TripWeatherSummaryProps,
} from '@/components/trips/TripWeatherSummary';
import { WeatherIcon } from '@/components/weather/WeatherIcon';
import type { PoiWeatherDetailTarget } from '@/lib/usePoiWeatherDetail';
import { dayForecastFor } from '@/lib/weatherDay';
import { Popover, PopoverContent, PopoverTrigger } from '@kor-travel/ui/popover';
import { conditionLabel, formatTemp, type DailyWeather } from '@pinvi/domain';
import type { TripWeatherCard, TripWeatherResolution } from '@pinvi/schemas';
import { useMemo } from 'react';

function rangeText(day: DailyWeather): string | null {
  if (day.max == null && day.min == null) return null;
  if (day.max == null || day.min == null || Math.round(day.max) === Math.round(day.min)) {
    return formatTemp(day.max ?? day.min);
  }
  return `${formatTemp(day.max)}/${formatTemp(day.min)}`;
}

function spokenSummary(day: DailyWeather): string {
  return [
    day.condition !== 'unknown' ? conditionLabel(day.condition) : null,
    day.max != null ? `최고 ${Math.round(day.max)}도` : null,
    day.min != null ? `최저 ${Math.round(day.min)}도` : null,
    day.popMax != null ? `강수확률 ${Math.round(day.popMax)}%` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

export interface TripDayWeatherChipProps {
  /** 버튼 이름에 쓰는 일자 이름(예: "1일차"). */
  dayLabel: string;
  weather: TripWeatherResolution | null;
  weatherCards: Record<string, TripWeatherCard>;
  date: string | null;
  onRefresh?: TripWeatherSummaryProps['onRefresh'];
  /**
   * false면 팝업 없이 표시만 한다 — 선택한 일자는 바로 아래 "날짜 날씨" 요약이 같은 내용을 이미 보이므로
   * 같은 정보를 두 곳에 두지 않는다(적대 리뷰 B3). 기본 true.
   */
  interactive?: boolean;
  /**
   * 이 날짜 날씨의 기준 장소(ADR-086). 칩 얼굴은 늘 보이는 기본 값(trip view)이고, 연 팝업만 weather 직접 상세를 읽는다.
   */
  detailTarget?: PoiWeatherDetailTarget | null;
}

/**
 * 일자 헤더의 날짜 옆 날씨 — 아이콘 + 최고/최저. 누르면 작은 팝업으로 그 날짜의 예보 요약(현재·예보·
 * 미세먼지, 출처 아이콘 포함)을 보인다(소유자 요청 2026-11-29: 장소별 예보처럼 날짜에도). 그 날짜의 예보가
 * 없으면 아무것도 그리지 않는다 — 없는 값을 자리표시로 채우지 않는다.
 */
export function TripDayWeatherChip({
  dayLabel,
  weather,
  weatherCards,
  date,
  onRefresh,
  interactive = true,
  detailTarget = null,
}: TripDayWeatherChipProps) {
  const card = weather?.state === 'found' ? (weatherCards[weather.card_key] ?? null) : null;
  const day = useMemo(() => dayForecastFor(card, date), [card, date]);
  if (!day || !date) return null;
  const range = rangeText(day);
  const face = (
    <>
      <WeatherIcon condition={day.condition} className="size-4" />
      {range && <span className="font-semibold text-ink">{range}</span>}
    </>
  );
  if (!interactive) {
    return (
      <span
        role="img"
        aria-label={`${dayLabel} 날씨: ${spokenSummary(day)}`}
        title={`${dayLabel} 날씨`}
        className="inline-flex min-h-9 shrink-0 items-center gap-1 px-1.5 text-sm tabular-nums text-body"
        data-testid="trip-day-weather-chip"
        data-weather-condition={day.condition}
        data-interactive="false"
      >
        {face}
      </span>
    );
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${dayLabel} 날씨: ${spokenSummary(day)} — 예보 자세히`}
          title={`${dayLabel} 날씨 예보`}
          className="focus-ring relative inline-flex min-h-9 shrink-0 items-center gap-1 rounded-sm px-1.5 text-sm tabular-nums text-body before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] hover:bg-surface-soft data-[state=open]:bg-surface-soft"
          data-testid="trip-day-weather-chip"
          data-weather-condition={day.condition}
          data-interactive="true"
        >
          {face}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        collisionPadding={16}
        aria-label={`${dayLabel} 날씨 예보`}
        className="z-overlay block w-[min(20rem,calc(100vw-2rem))] rounded-sm border border-hairline bg-canvas p-3 text-ink shadow-overlay ring-0"
        data-testid="trip-day-weather-popover"
      >
        <TripWeatherSummary
          weather={weather}
          weatherCards={weatherCards}
          date={date}
          label={`${dayLabel} 날씨`}
          compact
          onRefresh={onRefresh}
          detailTarget={detailTarget}
          detailOnMount
        />
      </PopoverContent>
    </Popover>
  );
}
