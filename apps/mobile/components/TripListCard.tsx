import { Pressable, Text, View } from 'react-native';
import { CalendarDays, ChevronRight, MapPin } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { tripRegion, formatTripDate } from '@pinvi/domain';
import type { TripResponse, TripStatus } from '@pinvi/schemas';
import { Badge } from './ui';

const STATUS_LABELS: Record<TripStatus, string> = {
  draft: '초안',
  planned: '예정',
  in_progress: '진행 중',
  completed: '완료',
  archived: '보관',
};

function schedule({ start_date: start, end_date: end }: TripResponse) {
  if (!start && !end) return '날짜 미정';
  if (!start) return formatTripDate(end) + '까지';
  if (!end) return formatTripDate(start) + '부터';
  if (start === end) return formatTripDate(start);
  const last = start.slice(0, 4) === end.slice(0, 4) ? end.slice(5) : end;
  return start.replaceAll('-', '.') + ' – ' + last.replaceAll('-', '.');
}

export function TripListCard({
  trip,
  joined,
  onPress,
}: {
  trip: TripResponse;
  joined: boolean;
  onPress: () => void;
}) {
  const palette = usePalette();
  const dates = schedule(trip);
  const region = tripRegion(trip);
  const status = STATUS_LABELS[trip.status];
  const description = trip.description?.trim();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        trip.title,
        joined && '동행',
        status,
        region,
        dates,
        description,
        '여행 열기',
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      className="gap-2 rounded-xl border border-hairline bg-canvas p-4 active:bg-surface-soft"
    >
      <View className="flex-row items-center gap-2">
        <Text
          numberOfLines={2}
          className="min-w-0 flex-1 font-pinvi-bold text-lg font-bold text-ink"
        >
          {trip.title}
        </Text>
        <ChevronRight size={18} color={palette.ink} opacity={0.65} />
      </View>
      <View className="flex-row items-center gap-1.5">
        <CalendarDays size={16} color={palette.ink} opacity={0.65} />
        <Text className="min-w-0 flex-1 text-sm font-medium tabular-nums text-body">{dates}</Text>
      </View>
      <View className="flex-row items-center gap-1.5">
        <MapPin size={16} color={palette.ink} opacity={0.65} />
        <Text numberOfLines={1} className="min-w-0 flex-1 text-sm text-body">
          {region}
        </Text>
        {joined && <Badge label="동행" />}
        <Badge label={status} />
      </View>
      {description ? (
        <Text numberOfLines={2} className="text-sm leading-5 text-muted">
          {description}
        </Text>
      ) : null}
    </Pressable>
  );
}
