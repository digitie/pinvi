import type { TripViewDay } from '@pinvi/schemas';
import {
  currentWeather,
  dailyForecast,
  formatTemp,
  type DailyWeather,
  type WeatherConditionKind,
  type WeatherMetricsSource,
} from '@pinvi/domain';

const KST_MS = 9 * 3_600_000;

/**
 * 그 날짜(KST)의 예보 요약 — 대표 상태·최고/최저·최대 강수확률. 장소 목록 배지·예보 팝업과 같은
 * `dailyForecast` 규칙을 쓴다(기상청 TMX/TMN 우선). "지금"을 그 날짜 0시로 두어 오늘이 아닌 일자도 고른다.
 */
export function dayForecastFor(
  card: WeatherMetricsSource | null | undefined,
  date: string | null | undefined,
): DailyWeather | null {
  if (!card || !date) return null;
  const start = Date.parse(`${date}T00:00:00+09:00`);
  if (Number.isNaN(start)) return null;
  const day = dailyForecast(card, start, 1)[0];
  return day && day.date === date ? day : null;
}

/** ISO 시각 → KST "M.D HH:mm". 해석할 수 없으면 null. */
export function formatKstStamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const at = Date.parse(value);
  if (Number.isNaN(at)) return null;
  const date = new Date(at + KST_MS);
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${date.getUTCMonth() + 1}.${date.getUTCDate()} ${hh}:${mm}`;
}

/** 그 날짜에 보일 장소 날씨. 오늘은 지금 날씨, 앞날은 그날 예보, 지난 날과 날짜가 없는 날은 없다. */
export type DayWeather =
  | { kind: 'now'; condition: WeatherConditionKind; night: boolean; temp: number | null }
  | { kind: 'day'; condition: WeatherConditionKind; max: number | null; min: number | null };

/** 장소 목록과 지도 핀이 같은 값을 보이도록 함께 쓴다. */
export function weatherOnDay(
  card: WeatherMetricsSource | null | undefined,
  date: string | null | undefined,
  now: number,
): DayWeather | null {
  if (!card || !date) return null;
  const today = new Date(now + KST_MS).toISOString().slice(0, 10);
  if (date < today) return null;
  if (date === today) {
    const current = currentWeather(card, now);
    return (
      current && {
        kind: 'now',
        condition: current.condition,
        night: current.night,
        temp: current.temp,
      }
    );
  }
  const day = dayForecastFor(card, date);
  return day && { kind: 'day', condition: day.condition, max: day.max, min: day.min };
}

/** 지금 기온 `3°` 또는 그날의 최고/최저 `8°/-1°`. */
export function dayWeatherTemp(weather: DayWeather): string {
  return weather.kind === 'now'
    ? formatTemp(weather.temp)
    : `${formatTemp(weather.max)}/${formatTemp(weather.min)}`;
}

/** 일자 번호 → 날짜(KST). 날짜를 정하지 않은 일자는 null. */
export function tripDayDates(days: readonly TripViewDay[]): Record<number, string | null> {
  return Object.fromEntries(days.map((day) => [day.day_index, day.effective_date ?? day.date]));
}
