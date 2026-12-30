import { WeatherIcon } from './WeatherIcon';
import { Pressable, FlatList, Text, View } from 'react-native';
import { useMinuteNow } from '@pinvi/hooks';
import {
  type MapLink,
  hourlyForecast,
  dailyForecast,
  conditionLabel,
  formatTemp,
  formatTripDateWithWeekday,
  kstHour,
} from '@pinvi/domain';
import type { FeatureWeatherCard } from '@pinvi/schemas';
import { openMapLink } from '../lib/mapApps';
import { RowGroup } from './DisclosureRow';
import { Muted } from './ui';
export function MapLinkButton({ link }: { link: MapLink }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void openMapLink(link)}
      testID={`place-sheet-map-${link.provider}`}
      className="min-h-[48px] flex-1 items-center justify-center rounded-full bg-surface-strong active:opacity-75 px-2"
    >
      <Text className="text-sm font-semibold text-ink">{link.label}</Text>
    </Pressable>
  );
}

export function Forecast({ card }: { card: FeatureWeatherCard | null }) {
  const now = useMinuteNow();
  const hours = hourlyForecast(card, now, 24);
  const days = dailyForecast(card, now, 7);
  const today = now ? new Date(now + 9 * 3600000).toISOString().slice(0, 10) : null;
  if (!hours.length && !days.length) return <Muted>예보가 없습니다.</Muted>;
  return (
    <View className="gap-2">
      {card?.is_stale ? <Muted>오래된 정보</Muted> : null}
      {hours.length ? (
        <View className="overflow-hidden rounded-pv-option bg-surface-soft">
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 8, paddingVertical: 4 }}
            data={hours}
            keyExtractor={(h) => String(h.at)}
            renderItem={renderHour}
          />
        </View>
      ) : null}
      {days.length ? (
        <RowGroup>
          {days.map((d) => (
            <DayForecast key={d.date} day={d} today={d.date === today} />
          ))}
        </RowGroup>
      ) : null}
    </View>
  );
}

function DayForecast({
  day,
  today,
}: {
  day: ReturnType<typeof dailyForecast>[number];
  today: boolean;
}) {
  const date = formatTripDateWithWeekday(day.date).replace(/^\d+년 /, '');
  const rain = day.popMax != null ? '강수 ' + Math.round(day.popMax) + '%' : null;
  return (
    <View
      accessible
      accessibilityLabel={[
        today ? '오늘 ' + date : date,
        conditionLabel(day.condition),
        '최저 ' + formatTemp(day.min) + ', 최고 ' + formatTemp(day.max),
        rain,
      ]
        .filter(Boolean)
        .join(', ')}
      testID="daily-weather"
      className="min-h-14 flex-row items-center gap-3 rounded-checkbox bg-surface-soft px-4 py-2"
    >
      <WeatherIcon condition={day.condition} size={24} />
      <View className="flex-1">
        <Text className="text-base text-ink">{today ? '오늘' : date}</Text>
        <Muted>{[conditionLabel(day.condition), rain].filter(Boolean).join(' · ')}</Muted>
      </View>
      <Text className="text-base text-ink tabular-nums">
        {formatTemp(day.min)} / {formatTemp(day.max)}
      </Text>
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
