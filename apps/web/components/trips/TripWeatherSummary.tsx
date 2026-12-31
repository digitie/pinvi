'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { WeatherIcon } from '@/components/weather/WeatherIcon';
import { WeatherSourceInfo } from '@/components/weather/WeatherSourceInfo';
import { withOccurrenceKeys } from '@/lib/occurrenceKeys';
import { forecastHorizonMessage, isBeyondForecast } from '@/lib/forecastHorizon';
import { weatherRefreshMessage } from '@/lib/weatherRefreshMessage';
import { providerLabel } from '@/lib/weatherProviderLabels';
import { useMinuteNow } from '@/lib/usePoiWeather';
import { usePoiWeatherDetail, type PoiWeatherDetailTarget } from '@/lib/usePoiWeatherDetail';
import { publicFixedErrorText } from '@/lib/errorText';
import { pendingProps } from '@kor-travel/ui/pending';
import {
  conditionFromText,
  conditionLabel,
  kstDateKey,
  type WeatherConditionKind,
} from '@pinvi/domain';
import type {
  TripWeatherCard,
  TripWeatherRefreshResponse,
  TripWeatherResolution,
  WeatherMetric,
} from '@pinvi/schemas';
import { CloudSun, Droplet, Loader2, RefreshCw, Wind, type LucideIcon } from 'lucide-react';
import { useId, useMemo, useState } from 'react';

const WEATHER_LABELS: Record<string, string> = {
  TEMP: '기온',
  T3H: '기온',
  FEELS_LIKE: '체감온도',
  HUMIDITY: '습도',
  WIND_SPEED: '바람',
  PRECIP_PROB: '강수확률',
  PRECIP: '강수량',
  CLOUD_COVER: '운량',
  WEATHER_CODE: '날씨 코드',
  T1H: '기온',
  TMP: '기온',
  TMN: '최저',
  TMX: '최고',
  SKY: '하늘',
  PTY: '강수형태',
  VEC: '풍향',
  WIND_DIRECTION: '풍향',
  POP: '강수확률',
  PCP: '강수량',
  RN1: '1시간 강수량',
  REH: '습도',
  WSD: '바람',
  PM10: '미세',
  PM25: '초미세',
};

const CURRENT_STYLE_RE = /observed|nowcast|current/i;
const FORECAST_STYLE_RE = /ultra|short|mid|forecast/i;
const DUST_RE = /pm10|pm25|미세|초미세|dust|air.?quality|cai|khai/i;
const WEATHER_RE =
  /temp|기온|T1H|TMP|TMN|TMX|sky|하늘|pty|강수|pop|pcp|reh|습도|wsd|바람|weather|날씨|FEELS_LIKE|HUMIDITY|WIND_SPEED|PRECIP|CLOUD_COVER/i;
const SEOUL_DATE_FORMATTER = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function metricDate(metric: WeatherMetric): string | null {
  const instant =
    metric.effective_at ?? metric.valid_at ?? metric.observed_at ?? metric.valid_from ?? null;
  if (!instant) return null;
  const value = new Date(instant);
  if (Number.isNaN(value.getTime())) return null;
  const parts = Object.fromEntries(
    SEOUL_DATE_FORMATTER.formatToParts(value).map(({ type, value: part }) => [type, part]),
  );
  return parts.year && parts.month && parts.day
    ? `${parts.year}-${parts.month}-${parts.day}`
    : null;
}

function metricHaystack(metric: WeatherMetric): string {
  return [
    metric.metric_key,
    metric.metric_name,
    metric.forecast_style,
    metric.timeline_bucket,
    metric.unit,
  ]
    .filter(Boolean)
    .join(' ');
}

function metricLabel(metric: WeatherMetric): string {
  // 같은 물리량은 제공자와 무관하게 같은 라벨로 보인다(기상청 "하늘상태"·외부 null 이름 모두 "하늘").
  const key = metric.metric_key.toUpperCase();
  return WEATHER_LABELS[key] || metric.metric_name?.trim() || '기타 날씨';
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1);
}

function displayUnit(unit: string | null | undefined): string {
  if (unit === 'deg_c') return '°C';
  if (unit === 'deg_f') return '°F';
  if (unit === 'ug/m3') return 'μg/m³';
  if (unit === 'deg') return '°';
  if (unit === 'code' || unit === 'index') return '';
  return unit ?? '';
}

// 같은 물리량의 alias만 묶는다. 체감온도는 실제 기온과 다르고 강수량/확률도 별개다.
const SUMMARY_ALIAS: Record<string, string> = {
  T1H: 'TEMP',
  TMP: 'TEMP',
  T3H: 'TEMP',
  PRECIP_PROB: 'POP',
  PRECIP: 'PCP',
  HUMIDITY: 'REH',
  WIND_SPEED: 'WSD',
};
const SUMMARY_ORDER = [
  'TEMP',
  'TMN',
  'TMX',
  'SKY',
  'PTY',
  'POP',
  'PCP',
  'RN1',
  'FEELS_LIKE',
  'CLOUD_COVER',
  'REH',
  'WSD',
  'PM10',
  'PM25',
];
const PROVIDER_ORDER = [
  'python-kma-api',
  'python-airkorea-api',
  'python-khoa-api',
  'python-krforest-api',
  'python-krex-api',
  'openweathermap',
  'weatherapi',
  'open_meteo',
  'wttr_in',
];
function rank(order: string[], value: string): number {
  const index = order.indexOf(value);
  return index < 0 ? order.length : index;
}
function metricInstant(metric: WeatherMetric): number {
  return Date.parse(
    metric.effective_at ?? metric.valid_at ?? metric.observed_at ?? metric.valid_from ?? '',
  );
}
function summaryKey(metric: WeatherMetric): string {
  const key = metric.metric_key.toUpperCase();
  return SUMMARY_ALIAS[key] ?? key;
}
function canonicalUnit(unit: string | null | undefined): string | null {
  if (unit === 'deg_c' || unit === '°C' || unit === '℃') return 'deg_c';
  if (unit === 'deg_f' || unit === '°F') return 'deg_f';
  if (unit === 'ug/m3' || unit === 'μg/m³') return 'ug/m3';
  return unit ?? null;
}
function isWeatherMetric(metric: WeatherMetric): boolean {
  return (
    Object.hasOwn(WEATHER_LABELS, metric.metric_key.toUpperCase()) ||
    WEATHER_RE.test(metricHaystack(metric))
  );
}
function representativeOrder(a: WeatherMetric, b: WeatherMetric): number {
  // 같은 지표는 기상청 우선(제공자 순서) → 날짜 안의 대표 시각(관측은 최신, 예보는 가장 이른
  // 유효 시각). 외부 제공자의 더 이른 슬롯이 기상청 값을 밀어내지 않는다. 평균/범위로 합치지 않는다.
  const aCurrent = CURRENT_STYLE_RE.test(a.forecast_style);
  const bCurrent = CURRENT_STYLE_RE.test(b.forecast_style);
  if (aCurrent !== bCurrent) return aCurrent ? -1 : 1;
  const direction = aCurrent ? -1 : 1;
  return (
    rank(PROVIDER_ORDER, a.provider ?? '') - rank(PROVIDER_ORDER, b.provider ?? '') ||
    (metricInstant(a) - metricInstant(b)) * direction ||
    a.forecast_style.localeCompare(b.forecast_style) ||
    a.metric_key.localeCompare(b.metric_key) ||
    (a.value_text ?? String(a.value_number)).localeCompare(b.value_text ?? String(b.value_number))
  );
}

// 기상청 자료개방포털의 SKY 코드표. 과거 자료의 2(구름조금)도 보존한다.
// https://data.kma.go.kr/data/rmt/rmtList.do?code=400&pgmNo=570&tabNo=2
const KMA_SKY_LABELS: Record<number, string> = {
  1: '맑음',
  2: '구름조금',
  3: '구름많음',
  4: '흐림',
};
// 기상청 동네예보 PTY(강수형태) 코드표. 5~7은 초단기 전용.
const KMA_PTY_LABELS: Record<number, string> = {
  0: '없음',
  1: '비',
  2: '비/눈',
  3: '눈',
  4: '소나기',
  5: '빗방울',
  6: '빗방울눈날림',
  7: '눈날림',
};
const KMA_CODE_TABLES: Record<string, Record<number, string>> = {
  SKY: KMA_SKY_LABELS,
  PTY: KMA_PTY_LABELS,
};
/** 값 부분만(라벨 없이) — 하늘·강수형태 설명으로 상태 아이콘을 고를 때도 쓴다. */
function formatValue(metric: WeatherMetric): string | null {
  const text = metric.value_text?.trim();
  // 원문 설명은 보존한다. 알려진 문자열 코드만 숫자 코드와 같은 표로 해석한다.
  const table =
    metric.provider === 'python-kma-api'
      ? KMA_CODE_TABLES[metric.metric_key.toUpperCase()]
      : undefined;
  const code = text ? (/^\d$/.test(text) ? Number(text) : null) : metric.value_number;
  const coded = table && code != null ? table[code] : null;
  return (
    coded ||
    text ||
    (metric.value_number != null
      ? `${formatNumber(metric.value_number)}${displayUnit(metric.unit)}`
      : null) ||
    metric.severity ||
    null
  );
}

function formatMetric(metric: WeatherMetric): string | null {
  const item = toItem(metric);
  return item ? item.text : null;
}

/**
 * 표시 한 칸. `text`(= "라벨 값")가 뜻의 정본이다(화면낭독기·시험이 읽는다). 한 줄에 들어가도록 하늘·강수형태·기온은
 * 라벨을 시각적으로만 숨기고(`bare`), 강수확률은 물방울 아이콘으로 라벨을 대신한다(`pop`) — 라벨은 sr-only로 남는다.
 */
interface SummaryItem {
  text: string;
  label: string;
  value: string;
  style: 'plain' | 'bare' | 'pop';
}

const BARE_KEYS = new Set(['SKY', 'PTY', 'TEMP']);

function toItem(metric: WeatherMetric): SummaryItem | null {
  const raw = formatValue(metric);
  if (!raw) return null;
  const suffix = metric.severity && metric.severity !== raw ? ` ${metric.severity}` : '';
  const label = metricLabel(metric);
  const value = `${raw}${suffix}`;
  const key = summaryKey(metric);
  const style = key === 'POP' ? 'pop' : BARE_KEYS.has(key) ? 'bare' : 'plain';
  return { text: `${label} ${value}`, label, value, style };
}

const plainItem = (text: string): SummaryItem => ({ text, label: '', value: text, style: 'plain' });

/**
 * 한두 줄 요약에 늘 보이는 핵심 지표(하늘·기온·최저/최고·강수확률, 미세먼지 그룹의 농도). 나머지
 * (체감온도·습도·바람·운량·강수량…)는 "+N" 펼침 뒤로 보낸다. "강수형태 없음"은 정보가 없어 펼침으로 간다.
 */
const CORE_KEYS = new Set(['TEMP', 'TMN', 'TMX', 'SKY', 'PTY', 'POP', 'PM10', 'PM25']);
function isCore(metric: WeatherMetric): boolean {
  const key = summaryKey(metric);
  if (!CORE_KEYS.has(key)) return false;
  return !(key === 'PTY' && formatValue(metric) === KMA_PTY_LABELS[0]);
}

interface MetricGroup {
  /** 늘 보이는 핵심 지표. */
  items: SummaryItem[];
  /** 펼쳐야 보이는 나머지 지표. */
  extra: SummaryItem[];
  /**
   * 이 그룹 값의 갱신 시각(ISO) — 보인 값들의 관측 시각(`observed_at`)·발표 시각(`issued_at`) 중 가장 늦은 것.
   * 카드 전체의 최신 시각이 아니다(그룹마다 원천·주기가 다르다). 알 수 없으면 null.
   */
  updatedAt: string | null;
  /** 실제 표시된 값의 출처만 담는다(잘려나간 값의 출처는 포함하지 않는다). */
  providers: string[];
  /** 대표 하늘·강수형태로 고른 상태(아이콘). 근거가 없으면 null. */
  condition: WeatherConditionKind | null;
}

/** 보인 값들의 관측·발표 시각 중 가장 늦은 것(ISO). 없으면 null — 카드 최신 시각으로 대신하지 않는다. */
function latestStamp(metrics: WeatherMetric[]): string | null {
  let best: { at: number; iso: string } | null = null;
  for (const metric of metrics) {
    const iso = metric.observed_at ?? metric.issued_at ?? null;
    if (!iso) continue;
    const at = Date.parse(iso);
    if (!Number.isNaN(at) && (best == null || at > best.at)) best = { at, iso };
  }
  return best?.iso ?? null;
}

function groupCondition(shown: WeatherMetric[]): WeatherConditionKind | null {
  const valueOf = (key: string) => {
    const metric = shown.find((item) => summaryKey(item) === key);
    return metric ? formatValue(metric) : null;
  };
  return conditionFromText(valueOf('PTY')) ?? conditionFromText(valueOf('SKY'));
}

function toGroup(metrics: WeatherMetric[]): MetricGroup {
  const representatives = new Map<string, WeatherMetric>();
  for (const metric of [...metrics].sort(representativeOrder)) {
    // 다른 단위는 변환·병합하지 않는다. 각 단위의 대표 사실을 따로 유지한다.
    const key = JSON.stringify([summaryKey(metric), canonicalUnit(metric.unit)]);
    if (!representatives.has(key) && formatMetric(metric) != null) representatives.set(key, metric);
  }
  const shown = [...representatives.values()]
    .sort(
      (a, b) =>
        rank(SUMMARY_ORDER, summaryKey(a)) - rank(SUMMARY_ORDER, summaryKey(b)) ||
        summaryKey(a).localeCompare(summaryKey(b)) ||
        (canonicalUnit(a.unit) ?? '').localeCompare(canonicalUnit(b.unit) ?? ''),
    )
    .map((metric) => ({ metric, item: toItem(metric)! }))
    .slice(0, 8);
  const core = shown.filter((entry) => isCore(entry.metric));
  // 핵심 지표가 하나도 없으면(체감온도만 주는 원천 등) 있는 값을 숨기지 않고 그대로 보인다.
  const visible = new Set(core.length > 0 ? core : shown);
  return {
    items: shown.filter((entry) => visible.has(entry)).map((entry) => entry.item),
    extra: shown.filter((entry) => !visible.has(entry)).map((entry) => entry.item),
    updatedAt: latestStamp(shown.map((entry) => entry.metric)),
    condition: groupCondition(shown.map((entry) => entry.metric)),
    providers: Array.from(
      new Set(
        shown
          .map((entry) => providerLabel(entry.metric.provider))
          .filter((value): value is string => value != null),
      ),
    ),
  };
}

/** 세 구간 요약(ADR-077 Map 경로의 지난 일자) — 아침·점심·저녁 순. */
const DAILY_SUMMARY_STYLE = 'daily_summary';
const DAILY_SLOTS: ReadonlyArray<[string, string]> = [
  ['morning', '아침'],
  ['noon', '점심'],
  ['evening', '저녁'],
];

function slotValue(metrics: WeatherMetric[], key: string): number | null {
  const metric = metrics.find((item) => item.metric_key === key);
  return metric?.value_number ?? null;
}

function toDailyGroup(metrics: WeatherMetric[]): MetricGroup {
  const items: SummaryItem[] = [];
  for (const [slot, slotLabel] of DAILY_SLOTS) {
    const slotMetrics = metrics.filter((metric) => metric.timeline_bucket === slot);
    if (slotMetrics.length === 0) continue;
    const min = slotValue(slotMetrics, 'SLOT_TEMP_MIN');
    const max = slotValue(slotMetrics, 'SLOT_TEMP_MAX');
    const humidity = slotValue(slotMetrics, 'SLOT_HUMIDITY_AVG');
    const precip = slotValue(slotMetrics, 'SLOT_PRECIP_SUM');
    const parts: string[] = [];
    if (min != null && max != null) parts.push(`${formatNumber(min)}~${formatNumber(max)}°C`);
    else if (min != null || max != null) parts.push(`${formatNumber((min ?? max) as number)}°C`);
    if (humidity != null) parts.push(`습도 ${formatNumber(humidity)}%`);
    if (precip != null) parts.push(`강수 ${formatNumber(precip)}mm`);
    if (parts.length > 0) items.push(plainItem(`${slotLabel} ${parts.join(' ')}`));
  }
  return {
    items,
    extra: [],
    condition: null,
    updatedAt: latestStamp(metrics),
    providers: Array.from(
      new Set(
        metrics
          .map((metric) => providerLabel(metric.provider))
          .filter((value): value is string => value != null),
      ),
    ),
  };
}

function pickMetrics(metrics: WeatherMetric[], date: string) {
  const sameDate = metrics.filter((metric) => metricDate(metric) === date);
  const daily = sameDate.filter((metric) => metric.forecast_style === DAILY_SUMMARY_STYLE);
  const matched = sameDate.filter((metric) => metric.forecast_style !== DAILY_SUMMARY_STYLE);
  const dust = matched.filter((metric) => DUST_RE.test(metricHaystack(metric)));
  const nonDust = matched.filter((metric) => !DUST_RE.test(metricHaystack(metric)));
  const current = nonDust.filter(
    (metric) => CURRENT_STYLE_RE.test(metric.forecast_style) && isWeatherMetric(metric),
  );
  const forecast = nonDust.filter(
    (metric) =>
      !CURRENT_STYLE_RE.test(metric.forecast_style) &&
      (FORECAST_STYLE_RE.test(metric.forecast_style) || isWeatherMetric(metric)),
  );

  return {
    current: toGroup(current),
    forecast: toGroup(forecast),
    dust: toGroup(dust),
    daily: toDailyGroup(daily),
  };
}

/** 요약이 읽는 카드 필드 — trip view 카드(기본)와 weather 직접 상세 카드(ADR-086)가 같은 셰입이다. */
type SummaryCard = Pick<TripWeatherCard, 'metrics' | 'is_stale'>;

/**
 * 요약이 그릴 카드 — 기본은 trip view 카드이고, 열어서 보는 상세(ADR-086: 팝업 안·"+N" 펼침·지난 날 시간대별)일 때만
 * weather 직접 상세를 읽어 값이 있으면 그것으로 바꾼다. `requestDetail`은 "+N"을 펼칠 때 부른다.
 */
function useSummaryCard({
  weather,
  weatherCards = {},
  date,
  detailTarget = null,
  detailOnMount = false,
}: Pick<
  TripWeatherSummaryProps,
  'weather' | 'weatherCards' | 'date' | 'detailTarget' | 'detailOnMount'
>): { card: SummaryCard | null; requestDetail: () => void } {
  const now = useMinuteNow();
  const [expandRequested, setExpandRequested] = useState(false);
  const isPastDay = date != null && date < kstDateKey(now);
  const wanted = detailOnMount || expandRequested || isPastDay;
  const [detail] = usePoiWeatherDetail(detailTarget, {
    enabled: Boolean(detailTarget && date && wanted),
    date,
  });
  const basic = weather?.state === 'found' ? (weatherCards[weather.card_key] ?? null) : null;
  const card = detail && detail.metrics.length > 0 ? detail : basic;
  return { card, requestDetail: () => setExpandRequested(true) };
}

export interface TripWeatherSummaryProps {
  weather?: TripWeatherResolution | null;
  weatherCards?: Record<string, TripWeatherCard>;
  date?: string | null;
  label?: string;
  compact?: boolean;
  /**
   * 날씨가 비었거나(`no_data`) 일시 장애일 때 상태 문구 옆 새로고침 버튼(요청 15). 서버가 날씨 위치 해석을
   * 새로 하고 호출부가 trip을 다시 읽은 뒤 결과를 돌려준다. 없으면 버튼을 그리지 않는다(공유 화면 등).
   */
  onRefresh?: () => Promise<TripWeatherRefreshResponse>;
  /**
   * 이 날짜 날씨의 기준 장소(ADR-086). 있으면 사용자가 "+N"을 펼치거나 지난 날의 시간대별(아침/점심/저녁)을 볼 때
   * kor-travel-weather 직접 상세(`/pois/{poi}/weather/detail?date=`)로 그린다. 오기 전·꺼짐·실패면 기본 카드(trip view)
   * 그대로다. 없으면(공유 화면 등) 기본 카드만 쓴다.
   */
  detailTarget?: PoiWeatherDetailTarget | null;
  /** 연 팝업 안처럼 처음부터 상세를 읽는다(날짜 칩 팝업). */
  detailOnMount?: boolean;
  /**
   * false면 예보 범위 밖 날짜의 안내("예보는 N일 앞…")를 그리지 않는다 — 장소 줄마다 같은 문장이 반복되지
   * 않게, 그 안내는 일자 ⓘ 한 곳에만 둔다(2026-12-12). 기본 true.
   */
  showBeyondForecastNotice?: boolean;
  /** false면 제목(`label`)을 화면에서 숨긴다(이름은 aria-label로 남음) — 장소 줄 아래 한 줄 요약용. 기본 true. */
  showLabel?: boolean;
}

function WeatherRefreshButton({
  onRefresh,
}: {
  onRefresh: NonNullable<TripWeatherSummaryProps['onRefresh']>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(weatherRefreshMessage(await onRefresh()));
    } catch (err) {
      setMessage(
        publicFixedErrorText(err, '날씨를 새로 고치지 못했습니다. 잠시 뒤 다시 시도하세요.'),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={() => void run()}
        {...pendingProps(busy)}
        aria-label="날씨 새로고침"
        title="날씨 새로고침"
        aria-busy={busy}
        className="inline-flex size-12 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-soft hover:text-ink disabled:opacity-50 aria-disabled:cursor-wait"
        data-testid="trip-weather-refresh"
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>
      {message && (
        <p
          role="status"
          className="basis-full text-xs text-muted"
          data-testid="trip-weather-refresh-message"
        >
          <ErrorText>{message}</ErrorText>
        </p>
      )}
    </>
  );
}

const STATUS_TEXT: Record<Exclude<TripWeatherResolution['state'], 'found'>, string> = {
  no_data: '이 날짜의 날씨 정보가 없습니다.',
  retired: '장소 상태가 종료되어 날씨를 확인할 수 없습니다.',
  suppressed: '비공개 장소는 날씨를 확인할 수 없습니다.',
  missing: '장소 정보를 찾을 수 없어 날씨를 확인할 수 없습니다.',
  unavailable: '날씨 서비스를 일시적으로 사용할 수 없습니다.',
};

function statusTextFor(weather: TripWeatherResolution, hasCard: boolean, beyond: string | null) {
  if (beyond) return forecastHorizonMessage(beyond);
  if (weather.state === 'found') return hasCard ? STATUS_TEXT.no_data : STATUS_TEXT.unavailable;
  return STATUS_TEXT[weather.state];
}

function TripWeatherStatus({
  weather,
  hasCard,
  date,
  label,
  compact,
  onRefresh,
}: {
  weather: TripWeatherResolution;
  hasCard: boolean;
  date: string;
  label: string;
  compact: boolean;
  onRefresh: TripWeatherSummaryProps['onRefresh'];
}) {
  // 예보 범위 밖 날짜는 전용 안내만 보인다 — 다시 물어도 값이 없으므로 새로고침도 두지 않는다(결정 3).
  const forecastUntil = weather.state === 'no_data' ? (weather.forecast_until ?? null) : null;
  const beyond = isBeyondForecast(date, forecastUntil) ? forecastUntil : null;
  const statusText = statusTextFor(weather, hasCard, beyond);
  // 비었거나 일시 장애일 때만 새로고침이 뜻이 있다(종료·비공개·없는 장소는 다시 물어도 같다).
  const refreshable =
    !beyond &&
    (weather.state === 'found' || weather.state === 'no_data' || weather.state === 'unavailable');
  return (
    <section
      className={compact ? 'px-0 py-1' : 'rounded-sm bg-surface-soft px-3 py-2'}
      aria-label={label}
      data-testid="trip-weather-status"
      data-weather-reason={beyond ? 'beyond_forecast' : undefined}
    >
      <div className="flex flex-wrap items-center gap-x-1">
        <p className="text-xs text-muted">{statusText}</p>
        {refreshable && onRefresh && <WeatherRefreshButton onRefresh={onRefresh} />}
      </div>
    </section>
  );
}

interface SummaryGroup extends MetricGroup {
  key: string;
  label: string;
  icon: LucideIcon;
}

/**
 * 그룹 한 줄 — 상태 아이콘·그룹 이름·출처 아이콘 뒤에 핵심 지표만 늘 보인다. 나머지 지표는 "+N" 버튼으로
 * 펼친다(펼치기 전에는 `hidden` — 화면낭독기도 건너뛴다). 출처는 본문에 늘어놓지 않고 아이콘 팝업으로 뺐다.
 */
function MetricText({ item }: { item: SummaryItem }) {
  if (item.style === 'plain') return <>{item.text}</>;
  return (
    <>
      {item.style === 'pop' && (
        <Droplet className="mr-0.5 inline size-3 align-[-1px] text-primary" aria-hidden="true" />
      )}
      <span className="sr-only">{item.label} </span>
      {item.value}
    </>
  );
}

function WeatherGroupRow({
  group,
  stale,
  onExpand,
}: {
  group: SummaryGroup;
  stale: boolean;
  onExpand?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const extraId = useId();
  const Icon = group.icon;
  return (
    <li
      className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-body"
      data-testid="trip-weather-group"
      data-group={group.key}
    >
      <span className="inline-flex shrink-0 items-center gap-1">
        {group.condition ? (
          <WeatherIcon
            condition={group.condition}
            className="size-3.5"
            label={conditionLabel(group.condition)}
          />
        ) : (
          <Icon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
        )}
        <span className="font-semibold text-ink">{group.label}</span>
        <WeatherSourceInfo
          subject={group.label}
          providers={group.providers}
          latestAt={group.updatedAt}
          stale={stale}
        />
      </span>
      {withOccurrenceKeys(group.items, (item) => item.text).map(({ item, key }) => (
        <span key={key} className="whitespace-nowrap" data-testid="weather-summary-metric">
          <MetricText item={item} />
        </span>
      ))}
      {group.extra.length > 0 && (
        <>
          <span
            id={extraId}
            hidden={!expanded}
            className={expanded ? 'contents' : undefined}
            data-testid="trip-weather-extra"
          >
            {withOccurrenceKeys(group.extra, (item) => item.text).map(({ item, key }) => (
              <span
                key={key}
                className="whitespace-nowrap text-muted"
                data-testid="weather-summary-metric"
              >
                <MetricText item={item} />
              </span>
            ))}
          </span>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={extraId}
            aria-label={
              expanded
                ? `${group.label} 나머지 지표 접기`
                : `${group.label} 나머지 지표 ${group.extra.length}개 더 보기`
            }
            onClick={() => {
              if (!expanded) onExpand?.();
              setExpanded((value) => !value);
            }}
            className="focus-ring relative inline-flex min-h-6 items-center rounded-sm px-1 text-sm font-semibold text-muted before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] hover:bg-surface-soft hover:text-ink"
            data-testid="trip-weather-more"
          >
            {expanded ? '접기' : `+${group.extra.length}`}
          </button>
        </>
      )}
    </li>
  );
}

export function TripWeatherSummary({
  weather,
  weatherCards = {},
  date,
  label = '날씨',
  compact = false,
  onRefresh,
  detailTarget = null,
  detailOnMount = false,
  showBeyondForecastNotice = true,
  showLabel = true,
}: TripWeatherSummaryProps) {
  const { card, requestDetail } = useSummaryCard({
    weather,
    weatherCards,
    date,
    detailTarget,
    detailOnMount,
  });

  const groups = useMemo((): SummaryGroup[] => {
    if (!card || !date) return [];
    const picked = pickMetrics(card.metrics, date);
    return [
      { key: 'current', label: '현재', icon: CloudSun, ...picked.current },
      { key: 'forecast', label: '예보', icon: CloudSun, ...picked.forecast },
      { key: 'dust', label: '미세먼지', icon: Wind, ...picked.dust },
      { key: 'daily', label: '시간대별', icon: CloudSun, ...picked.daily },
    ].filter((group) => group.items.length > 0);
  }, [card, date]);

  if (!date || !weather) return null;
  if (!card || groups.length === 0) {
    if (
      !showBeyondForecastNotice &&
      weather.state === 'no_data' &&
      isBeyondForecast(date, weather.forecast_until ?? null)
    ) {
      return null;
    }
    return (
      <TripWeatherStatus
        weather={weather}
        hasCard={card != null}
        date={date}
        label={label}
        compact={compact}
        onRefresh={onRefresh}
      />
    );
  }

  return (
    <section
      className={
        compact ? 'space-y-0.5 px-0 py-1' : 'space-y-1 rounded-sm bg-surface-soft px-3 py-2'
      }
      aria-label={label}
      data-testid="trip-weather-summary"
      data-stale={card.is_stale ? 'true' : 'false'}
    >
      {showLabel && <p className="text-xs font-semibold text-muted">{label}</p>}
      <ul className="space-y-0.5">
        {groups.map((group) => (
          <WeatherGroupRow
            key={group.key}
            group={group}
            stale={card.is_stale}
            onExpand={requestDetail}
          />
        ))}
      </ul>
    </section>
  );
}
