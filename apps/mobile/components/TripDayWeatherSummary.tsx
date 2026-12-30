import { useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { useMinuteNow } from '@pinvi/hooks';
import {
  weatherRefreshMessage as refreshMessage,
  conditionLabel,
  currentWeather,
  dailyForecast,
  dayWeatherForPoi,
  formatTemp,
  kstDateKey,
  metricTime,
  providerLabel,
} from '@pinvi/domain';
import type {
  TripViewDay,
  TripWeatherCard,
  TripWeatherResolution,
  WeatherMetric,
} from '@pinvi/schemas';
import { api } from '../lib/api';
import { refreshPoiWeather } from '../lib/poiWeather';
import { WeatherIcon } from './WeatherIcon';
import { Button, Muted } from './ui';
import { usePalette } from '../lib/theme';

type Day = Pick<
  TripViewDay,
  'day_index' | 'date' | 'effective_date' | 'weather_cards' | 'weather_by_feature_id'
> & {
  pois: readonly Pick<TripViewDay['pois'][number], 'poi_id' | 'feature_id' | 'title'>[];
};
type Props = { tripId: string; day: Day; canEdit: boolean; onOpen: () => void };

const messages: Record<TripWeatherResolution['state'], string> = {
  found: '이 날짜의 날씨 정보가 없습니다.',
  no_data: '이 날짜의 날씨 정보가 없습니다.',
  unavailable: '날씨 서비스를 일시적으로 사용할 수 없습니다.',
  missing: '장소 정보를 찾을 수 없어 날씨를 확인할 수 없습니다.',
  suppressed: '비공개 장소는 날씨를 확인할 수 없습니다.',
  retired: '장소 상태가 종료되어 날씨를 확인할 수 없습니다.',
};

function RefreshWeather({
  tripId,
  dayIndex,
  poiId,
}: {
  tripId: string;
  dayIndex: number;
  poiId: string;
}) {
  const client = useQueryClient();
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function refresh() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      const result = await api.trips.refreshDayWeather(tripId, dayIndex, { poi_id: poiId });
      if (result.refreshed > 0) {
        refreshPoiWeather(tripId, poiId);
        await client.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId), exact: true });
      }
      setMessage(refreshMessage(result));
    } catch {
      setMessage('날씨를 새로 고치지 못했습니다. 잠시 뒤 다시 시도하세요.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <View className="items-end">
      <Button label="날씨 새로고침" variant="ghost" loading={busy} onPress={() => void refresh()} />
      {message ? (
        <Text accessibilityLiveRegion="polite" className="text-xs text-muted">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const periods = [
  ['morning', '아침'],
  ['noon', '점심'],
  ['evening', '저녁'],
] as const;
function periodSummary(metrics: WeatherMetric[]) {
  return periods.flatMap(([bucket, label]) => {
    const slot = metrics.filter(
      (m) => m.forecast_style === 'daily_summary' && m.timeline_bucket === bucket,
    );
    const value = (key: string) => slot.find((m) => m.metric_key === key)?.value_number;
    const temps = [value('SLOT_TEMP_MIN'), value('SLOT_TEMP_MAX')].filter((v) => v != null);
    const humidity = value('SLOT_HUMIDITY_AVG');
    const rain = value('SLOT_PRECIP_SUM');
    const parts: string[] = [
      temps.length ? temps.join('~') + '°C' : null,
      humidity != null ? `습도 ${humidity}%` : null,
      rain != null ? `강수 ${rain}mm` : null,
    ].filter((part) => part !== null);
    const [low, high = low] = temps.map(Math.round);
    return parts.length
      ? [
          {
            label,
            parts,
            temp: low == null ? null : low === high ? `${low}°` : `${low}~${high}°`,
            rain: rain ? `강수 ${rain}mm` : null,
          },
        ]
      : [];
  });
}

function summarize(card: TripWeatherCard | undefined, date: string, now: number) {
  if (!card) return null;
  // 웹과 같은 한국 날짜의 첫 장소 카드만 사용한다. 다음 날 예보로 빈 날짜를 채우지 않는다.
  const metrics = card.metrics.flatMap((metric) => {
    const row = metric.effective_at ? { ...metric, valid_at: metric.effective_at } : metric;
    const time = metricTime(row);
    return time !== null && kstDateKey(time) === date ? [row] : [];
  });
  const start = Date.parse(date + 'T00:00:00+09:00');
  const forecast = dailyForecast({ metrics }, start, 1)[0];
  const current =
    date === kstDateKey(now)
      ? currentWeather(
          {
            metrics: metrics.filter(
              (m) => m.forecast_style === 'observed' || m.forecast_style === 'nowcast',
            ),
          },
          now,
        )
      : null;
  const condition =
    current && current.condition !== 'unknown' ? current.condition : forecast?.condition;
  const parts = [
    condition && condition !== 'unknown' ? conditionLabel(condition) : null,
    current?.temp != null ? '현재 ' + formatTemp(current.temp) : null,
    forecast?.max != null ? '최고 ' + formatTemp(forecast.max) : null,
    forecast?.min != null ? '최저 ' + formatTemp(forecast.min) : null,
    forecast?.popMax != null ? `최대 강수확률 ${forecast.popMax}%` : null,
  ].filter(Boolean);
  const slots = periodSummary(metrics);
  if (!parts.length && !slots.length) return null;
  const providers = [...new Set(metrics.map((m) => providerLabel(m.provider)).filter(Boolean))];
  return {
    condition,
    night: current?.night,
    parts: parts.join(' · '),
    slots,
    source: providers.join(' · '),
    asOf: card.asof
      ? new Date(card.asof).toLocaleString('ko-KR', {
          timeZone: 'Asia/Seoul',
          month: 'long',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null,
  };
}

function WeatherValues({
  title,
  summary,
  stale,
}: {
  title: string;
  summary: NonNullable<ReturnType<typeof summarize>>;
  stale?: boolean;
}) {
  return (
    <View className="flex-1 gap-1">
      {summary.parts ? (
        <View className="flex-row items-center gap-2">
          {summary.condition && summary.condition !== 'unknown' ? (
            <WeatherIcon condition={summary.condition} night={summary.night} size={26} />
          ) : null}
          <Text className="flex-1 text-base font-pinvi-semibold text-ink">{summary.parts}</Text>
        </View>
      ) : null}
      {summary.slots.length ? (
        <View className="flex-row flex-wrap gap-2">
          {summary.slots.map(({ label, temp, rain, parts }) => (
            <View key={label} className="min-w-16 flex-1 items-center">
              <Text className="text-xs text-body">{label}</Text>
              {temp ? <Text className="text-xl font-pinvi-semibold text-ink">{temp}</Text> : null}
              {rain || !temp ? (
                <Text className="text-xs text-body">{rain ?? parts.join(' · ')}</Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      <Text className="text-xs text-body">
        {[
          title,
          summary.source,
          summary.asOf ? summary.asOf + ' 기준 (KST)' : null,
          stale ? '오래된 정보' : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
    </View>
  );
}

function dayWeatherModel(day: Day, now: number) {
  const poi = day.pois[0];
  const date = day.effective_date ?? day.date;
  if (!date || !poi) return null;
  const weather = dayWeatherForPoi(day.weather_by_feature_id, poi);
  if (!weather) return null;
  const card = weather.state === 'found' ? day.weather_cards[weather.card_key] : undefined;
  const summary = summarize(card, date, now);
  const until = weather.state === 'no_data' ? weather.forecast_until : null;
  const beyond = until && date > until;
  const refreshable =
    !beyond &&
    (!summary || card?.is_stale) &&
    ['found', 'no_data', 'unavailable'].includes(weather.state);
  return {
    poi,
    date,
    summary,
    stale: card?.is_stale,
    refreshable,
    message: beyond ? `예보는 ${until}까지만 제공됩니다.` : messages[weather.state],
  };
}

/** 하루 날씨 한 칸. 누르면 장소별 날씨를 연다. */
export function TripDayWeatherSummary({ tripId, day, canEdit, onOpen }: Props) {
  const now = useMinuteNow();
  const { ink } = usePalette();
  const model = dayWeatherModel(day, now);
  const title = `${model?.poi.title?.trim() || '첫 장소'} 기준`;
  const summary = model?.summary;
  const open = `장소별 날씨 보기 · ${day.pois.length}곳`;
  const spoken = summary
    ? [
        '날씨',
        summary.parts,
        ...summary.slots.map(({ label, parts }) => label + ' ' + parts.join(' · ')),
        title,
        summary.source,
        summary.asOf ? summary.asOf + ' 기준' : null,
        model.stale ? '오래된 정보' : null,
      ]
    : [model?.message];
  return (
    <View className="gap-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[...spoken, open].filter(Boolean).join(', ')}
        onPress={onOpen}
        android_ripple={{ foreground: true }}
        className={`min-h-12 flex-row items-center gap-2 overflow-hidden rounded-pv-group px-4 py-3 active:opacity-75 ${summary ? 'bg-pv-trip-stats' : 'bg-surface-soft'}`}
      >
        {model && summary ? (
          <WeatherValues title={title} summary={summary} stale={model.stale} />
        ) : (
          <View className="flex-1 gap-0.5">
            <Text className="text-sm font-pinvi-semibold text-ink">{open}</Text>
            {model ? <Muted>{model.message}</Muted> : null}
          </View>
        )}
        <ChevronRight size={20} color={ink} />
      </Pressable>
      {model && canEdit && model.refreshable ? (
        <RefreshWeather
          key={[tripId, day.day_index, model.date, model.poi.poi_id].join('/')}
          tripId={tripId}
          dayIndex={day.day_index}
          poiId={model.poi.poi_id}
        />
      ) : null}
    </View>
  );
}
