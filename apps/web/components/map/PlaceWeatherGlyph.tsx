'use client';

import { WeatherIcon } from '@/components/weather/WeatherIcon';
import { useMinuteNow } from '@/lib/usePoiWeather';
import { dayWeatherTemp, weatherOnDay } from '@/lib/weatherDay';
import { conditionLabel } from '@pinvi/domain';
import type { TripWeatherCard } from '@pinvi/schemas';
import { useMemo } from 'react';

export interface PlaceWeatherSource {
  /** 여행 화면이 이미 받은 그 장소의 날씨 카드. */
  card?: TripWeatherCard | null;
  /** 장소가 담긴 일자의 날짜. */
  date?: string | null;
}

/** 마커 라벨용 날씨 — 장소 목록과 같은 규칙(`weatherOnDay`)이고 새 요청이 없다. 상태를 모르면 null. */
export function usePlaceWeather({ card, date }: PlaceWeatherSource) {
  const now = useMinuteNow();
  return useMemo(() => {
    const weather = now === 0 ? null : weatherOnDay(card, date, now);
    return weather && weather.condition !== 'unknown' ? weather : null;
  }, [card, date, now]);
}

/**
 * 장소 마커 이름 옆의 작은 날씨 아이콘. 아이콘·색은 장소 목록과 같은 `WeatherIcon`이다.
 * 지도 바탕 위에서도 읽히게 흰 halo를 두른다. 날씨를 모르면 아무것도 그리지 않는다.
 */
export function PlaceWeatherGlyph({
  source,
  decorative = false,
}: {
  source: PlaceWeatherSource;
  /** 이미 이름을 가진 컨트롤(마커 버튼) 안이면 true — 읽기 순서를 어지럽히지 않게 숨긴다. */
  decorative?: boolean;
}) {
  const weather = usePlaceWeather(source);
  if (!weather) return null;
  const label = `${conditionLabel(weather.condition)} ${dayWeatherTemp(weather)}`;
  return (
    <span
      className="inline-flex shrink-0 items-center"
      data-testid="place-weather-glyph"
      data-weather-kind={weather.condition}
      title={label}
      style={{ filter: 'drop-shadow(0 0 1px #fff) drop-shadow(0 0 1px #fff)' }}
      {...(decorative ? { 'aria-hidden': true } : {})}
    >
      <WeatherIcon
        condition={weather.condition}
        night={weather.kind === 'now' && weather.night}
        className="h-3.5 w-3.5"
        label={decorative ? undefined : `날씨 ${label}`}
      />
    </span>
  );
}
