import { dailyForecast, type DailyWeather, type WeatherMetricsSource } from '@pinvi/domain';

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
