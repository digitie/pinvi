'use client';

import { WeatherForecastPopup } from '@/components/weather/WeatherForecastPopup';
import { WeatherIcon } from '@/components/weather/WeatherIcon';
import { useMinuteNow, usePoiWeather } from '@/lib/usePoiWeather';
import { useOpenedPoiWeather } from '@/lib/usePoiWeatherDetail';
import { dayForecastFor } from '@/lib/weatherDay';
import { conditionLabel, currentWeather, formatTemp } from '@pinvi/domain';
import type { TripWeatherCard } from '@pinvi/schemas';
import { useState } from 'react';

const kstDate = (now: number) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);

/**
 * 장소 줄 오른쪽의 그 날짜 날씨. 오늘은 지금 기온, 앞날은 그날 예보의 최고/최저다. 예보가 없으면 자리만 비운다.
 * 여행을 받을 때 함께 온 카드만 읽어 새 요청이 없다. 장소별 요청은 눌러서 예보를 열 때만 한다.
 */
export function DayWeatherMark({
  card,
  date,
  tripId,
  poiId,
  placeName,
}: {
  card: TripWeatherCard | null;
  date: string | null;
  tripId: string;
  poiId: string;
  placeName: string;
}) {
  const now = useMinuteNow();
  const [open, setOpen] = useState(false);
  const today = kstDate(now);
  const current = date === today ? currentWeather(card, now) : null;
  const forecast = date != null && date > today ? dayForecastFor(card, date) : null;
  const condition = current?.condition ?? forecast?.condition;
  const box = 'flex min-h-11 w-12 shrink-0 flex-col items-center justify-center text-xs';
  if (!condition) return <span className={box} data-testid="day-weather-empty" />;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={`${box} focus-ring rounded-sm hover:bg-surface-soft`}
        data-testid="day-weather"
      >
        <WeatherIcon condition={condition} night={current?.night} className="size-5" />
        <span className="sr-only">
          {current ? '지금' : '그날 예보'} {conditionLabel(condition)}
        </span>
        <span className="font-semibold tabular-nums text-ink">
          {current
            ? formatTemp(current.temp)
            : `${formatTemp(forecast!.max)}/${formatTemp(forecast!.min)}`}
        </span>
      </button>
      {open && (
        <OpenedForecast
          tripId={tripId}
          poiId={poiId}
          placeName={placeName}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function OpenedForecast({
  tripId,
  poiId,
  placeName,
  onClose,
}: {
  tripId: string;
  poiId: string;
  placeName: string;
  onClose: () => void;
}) {
  const opened = useOpenedPoiWeather(usePoiWeather(tripId, poiId), { tripId, poiId }, true);
  return (
    <WeatherForecastPopup
      open
      onClose={onClose}
      placeName={placeName}
      card={opened.card}
      loading={opened.loading}
      failed={opened.failed}
      onRefresh={opened.refresh}
    />
  );
}
