import { Pressable, ScrollView, Text, View } from 'react-native';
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
      className="min-h-11 flex-1 items-center justify-center rounded-sm border border-hairline px-2"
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
        <ScrollView horizontal contentContainerStyle={{ gap: 12 }}>
          {hours.map((h) => (
            <View key={h.at}>
              <Muted>{kstHour(h.at)}시</Muted>
              <Text className="text-sm text-body">
                {conditionLabel(h.condition)} {formatTemp(h.temp)}
              </Text>
              <Muted>{h.pop != null ? '강수 ' + Math.round(h.pop) + '%' : '—'}</Muted>
            </View>
          ))}
        </ScrollView>
      ) : null}
      {days.map((d) => (
        <Text key={d.date} className="text-sm text-body">
          {d.date} · {conditionLabel(d.condition)} {formatTemp(d.min)} / {formatTemp(d.max)}{' '}
          {d.popMax != null ? '강수 ' + Math.round(d.popMax) + '%' : ''}
        </Text>
      ))}
    </View>
  );
}
