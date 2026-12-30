import type { FeatureWeatherCard } from '@pinvi/schemas';
import { useQuery } from '@tanstack/react-query';
import { poiApi } from '@pinvi/api-client';
import {
  activeAlerts,
  currentWeather,
  todayRange,
  formatTemp,
  conditionLabel,
  providerLabel,
  hourlyForecast,
  dailyForecast,
} from '@pinvi/domain';
import { useMinuteNow } from '@pinvi/hooks';
import { RefreshCw, TriangleAlert } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { apiClient } from '../lib/api';
import { refreshPoiWeather, type usePoiWeather } from '../lib/poiWeather';
import { usePalette } from '../lib/theme';
import { Forecast } from './PlaceExtras';
import { WeatherIcon } from './WeatherIcon';
import { Muted } from './ui';

function moment(at: number | null) {
  if (at == null || !Number.isFinite(at)) return '';
  const date = new Date(at + 9 * 3600000);
  return date.getUTCMonth() + 1 + '.' + date.getUTCDate() + ' ' + date.toISOString().slice(11, 16);
}

/** 웹과 같이 화면에 들어온 뒤에만 상세를 읽는다. 실패하면 목록과 공유하는 기본 카드를 유지한다. */
export function PlaceSheetWeather({
  tripId,
  poiId,
  weather,
  detailEnabled,
}: {
  tripId: string;
  poiId: string;
  weather: ReturnType<typeof usePoiWeather>;
  detailEnabled: boolean;
}) {
  const { ink } = usePalette();
  const now = useMinuteNow();
  const detail = useQuery({
    queryKey: ['place-weather-detail', tripId, poiId],
    queryFn: ({ signal }) => poiApi(apiClient).weatherDetail(tripId, poiId, { signal }),
    enabled: detailEnabled,
    staleTime: 300000,
    retry: false,
  });
  const card = (detailEnabled ? detail.data : null) ?? ('card' in weather ? weather.card : null);
  const loading = weather.status === 'loading' || weather.status === 'idle' || detail.isFetching;
  const forecast =
    hourlyForecast(card, now, 24).length > 0 || dailyForecast(card, now, 7).length > 0;
  const footer = weatherSource(card, forecast);
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="text-base font-semibold text-ink">
        날씨·예보
      </Text>
      <WeatherReadings
        card={card}
        now={now}
        forecast={forecast}
        loading={loading}
        failed={weather.status === 'error'}
      />
      <View className="flex-row items-center gap-2">
        <Muted className="flex-1">{footer}</Muted>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="날씨 새로고침"
          accessibilityState={{ busy: loading }}
          className="min-h-[48px] flex-row items-center gap-1 px-2"
          disabled={loading}
          onPress={() => {
            refreshPoiWeather(tripId, poiId);
            if (detailEnabled) void detail.refetch();
          }}
        >
          <RefreshCw size={16} color={ink} />
          <Text className="text-sm font-semibold text-ink">
            {loading ? '불러오는 중' : '새로고침'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function weatherSource(card: FeatureWeatherCard | null, forecast: boolean) {
  const sources = [...new Set(card?.metrics.map((m) => providerLabel(m.provider)).filter(Boolean))];
  return [
    sources.length ? '출처: ' + sources.join(', ') : null,
    card?.latest_at ? moment(Date.parse(card.latest_at)) + ' 기준' : null,
    card?.is_stale && !forecast ? '일부 지연' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function CurrentConditions({
  current,
  range,
}: {
  current: NonNullable<ReturnType<typeof currentWeather>>;
  range: ReturnType<typeof todayRange>;
}) {
  const details = [
    range && '최고 ' + formatTemp(range.max) + ' · 최저 ' + formatTemp(range.min),
    current.feelsLike != null && '체감 ' + formatTemp(current.feelsLike),
    current.pop != null && '강수 ' + Math.round(current.pop) + '%',
    current.humidity != null && '습도 ' + Math.round(current.humidity) + '%',
    current.windSpeed != null && '바람 ' + current.windSpeed.toFixed(1) + 'm/s',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View testID="place-sheet-current" className="flex-row items-center gap-3">
      <WeatherIcon condition={current.condition} night={current.night} size={46} />
      <View className="flex-1">
        <Text className="text-base font-semibold text-ink">
          <Text className="text-3xl font-bold tabular-nums">{formatTemp(current.temp)}</Text>{' '}
          {conditionLabel(current.condition)}
        </Text>
        {details ? <Muted>{details}</Muted> : null}
      </View>
    </View>
  );
}

function WeatherAlerts({ alerts }: { alerts: ReturnType<typeof activeAlerts> }) {
  const { ink } = usePalette();
  return (
    <>
      {' '}
      {alerts.map((alert) => (
        <View
          key={alert.title + '|' + alert.severity}
          className="flex-row gap-2 rounded-sm bg-error-bg p-2"
        >
          <TriangleAlert size={16} color={ink} />
          <View className="flex-1">
            <Text className="text-sm font-semibold text-error-text">
              {alert.title}
              {alert.severity && alert.title !== alert.severity ? ' (' + alert.severity + ')' : ''}
            </Text>
            {alert.from != null || alert.until != null ? (
              <Text className="text-xs text-error-text">
                {moment(alert.from)} ~ {moment(alert.until)}
              </Text>
            ) : null}
          </View>
        </View>
      ))}
    </>
  );
}

function WeatherReadings({
  card,
  now,
  forecast,
  loading,
  failed,
}: {
  card: FeatureWeatherCard | null;
  now: number;
  forecast: boolean;
  loading: boolean;
  failed: boolean;
}) {
  const current = currentWeather(card, now);
  const range = todayRange(card, now);
  const alerts = activeAlerts(card, now);
  return (
    <>
      {current && <CurrentConditions current={current} range={range} />}
      <WeatherAlerts alerts={alerts} />
      {forecast ? (
        <Forecast card={card} />
      ) : !current && !alerts.length ? (
        <Muted>
          {loading
            ? '날씨를 불러오는 중'
            : failed
              ? '날씨를 불러오지 못했습니다.'
              : '예보가 없습니다.'}
        </Muted>
      ) : null}
    </>
  );
}
