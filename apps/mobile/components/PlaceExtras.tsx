import { WeatherIcon } from './WeatherIcon';
import { Pressable, FlatList, Text, View } from 'react-native';
import { useMinuteNow } from '@pinvi/hooks';
import {
  type MapLink,
  hourlyForecast,
  dailyForecast,
  conditionLabel,
  formatTemp,
  kstHour,
} from '@pinvi/domain';
import type { FeatureWeatherCard } from '@pinvi/schemas';
import { openMapLink } from '../lib/mapApps';
import { Muted } from './ui';
export function MapLinkButton({ link }: { link: MapLink }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void openMapLink(link)}
      testID={`place-sheet-map-${link.provider}`}
      className="min-h-[48px] flex-1 items-center justify-center rounded-full bg-surface-soft active:bg-surface-strong px-2"
    >
      <Text className="text-sm font-semibold text-ink">{link.label}</Text>
    </Pressable>
  );
}

export function Forecast({ card }: { card: FeatureWeatherCard | null }) {
  const now = useMinuteNow();
  const hours = hourlyForecast(card, now, 24);
  const days = dailyForecast(card, now, 7);
  if (!hours.length && !days.length) return <Muted>예보가 없습니다.</Muted>;
  return (
    <View className="gap-2">
      {card?.is_stale ? <Muted>오래된 정보</Muted> : null}
      {hours.length ? (
        <FlatList
          horizontal
          contentContainerStyle={{ gap: 12 }}
          data={hours}
          keyExtractor={(h) => String(h.at)}
          renderItem={renderHour}
        />
      ) : null}
      {days.map((d) => (
        <View key={d.date} className="flex-row items-center gap-3 py-1" testID="daily-weather">
          <WeatherIcon condition={d.condition} size={22} />
          <Text className="flex-1 text-sm text-body">
            {d.date} · {conditionLabel(d.condition)} {formatTemp(d.min)} / {formatTemp(d.max)}{' '}
            {d.popMax != null ? '강수 ' + Math.round(d.popMax) + '%' : ''}
          </Text>
        </View>
      ))}
    </View>
  );
}

function renderHour({ item: h }: { item: ReturnType<typeof hourlyForecast>[number] }) {
  return (
    <View className="min-w-16 items-center gap-1 py-2" testID="hourly-weather">
      <Muted>{kstHour(h.at)}시</Muted>
      <WeatherIcon condition={h.condition} night={h.night} size={26} />
      <Text className="text-sm text-body">
        {conditionLabel(h.condition)} {formatTemp(h.temp)}
      </Text>
      <Muted>{h.pop != null ? '강수 ' + Math.round(h.pop) + '%' : '—'}</Muted>
    </View>
  );
}
