import { Pressable, Text, View } from 'react-native';
import { CalendarDays, ChevronRight, MapPin, Map as MapIcon } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { tripRegion, formatTripDateRange } from '@pinvi/domain';
import type { TripResponse, TripStatus } from '@pinvi/schemas';

const STATUS_LABELS: Record<TripStatus, string> = {
  draft: '초안',
  planned: '예정',
  in_progress: '진행 중',
  completed: '완료',
  archived: '보관',
};

export function TripListCard({
  trip,
  joined,
  pointCount,
  onPress,
}: {
  trip: TripResponse;
  joined: boolean;
  pointCount?: number;
  onPress: () => void;
}) {
  const palette = usePalette();
  const dates = formatTripDateRange(trip.start_date, trip.end_date);
  const places = '지도 장소 ' + (pointCount == null ? '–' : pointCount + '개');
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
        places,
        description,
        '여행 열기',
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      className="flex-row items-center gap-2 rounded-md border border-hairline bg-canvas px-3 py-2.5 active:bg-surface-soft"
    >
      <View className="flex-1 gap-1">
        <View className="flex-row items-center gap-1.5">
          <Text
            numberOfLines={1}
            className="shrink font-pinvi-bold text-base font-bold leading-6 text-ink"
          >
            {trip.title}
          </Text>
          {joined && (
            <Text className="rounded-sm bg-surface-soft px-1.5 py-0.5 text-xs font-semibold text-primary">
              동행
            </Text>
          )}
          <Text className="ml-auto rounded-sm bg-surface-soft px-1.5 py-0.5 text-xs font-semibold text-muted">
            {status}
          </Text>
        </View>
        <View className="flex-row items-center gap-1">
          <MapPin size={14} color={palette.ink} opacity={0.65} />
          <Text numberOfLines={1} className="flex-1 text-xs leading-4 text-muted">
            {region}
          </Text>
          <MapIcon size={14} color={palette.ink} opacity={0.65} />
          <Text className="text-xs leading-4 text-muted">{places}</Text>
        </View>
        <View className="flex-row items-center gap-1">
          <CalendarDays size={14} color={palette.ink} opacity={0.65} />
          <Text className="flex-1 text-xs leading-4 text-body">{dates}</Text>
        </View>
        {!!description && (
          <Text numberOfLines={2} className="text-sm leading-5 text-muted">
            {description}
          </Text>
        )}
      </View>
      <ChevronRight size={16} color={palette.ink} opacity={0.65} />
    </Pressable>
  );
}
