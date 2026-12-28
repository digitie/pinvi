import { Pressable, Text, View } from 'react-native';
import { MapPin } from 'lucide-react-native';
import { colors } from '@pinvi/design-tokens';
import { formatTripDate, formatTripDateRange } from '@pinvi/domain';
import type { TripResponse, TripStatus } from '@pinvi/schemas';
import { Badge, Body } from './ui';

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
  onPress,
}: {
  trip: TripResponse;
  joined: boolean;
  onPress: () => void;
}) {
  const { start_date: start, end_date: end } = trip;
  const dates =
    start && end && start !== end
      ? formatTripDateRange(start, end)
      : start || end
        ? formatTripDate(start ?? end)
        : '날짜 미정';
  const region = trip.region_hint || trip.primary_region_code || '지역 미정';
  const status = STATUS_LABELS[trip.status];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        trip.title,
        joined && '동행',
        status,
        region,
        dates,
        trip.description,
        '여행 열기',
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      className="flex-row items-center gap-2 rounded-md border border-hairline bg-canvas p-3 active:bg-surface-soft"
    >
      <View className="min-w-0 flex-1 gap-1.5">
        <View className="flex-row items-start gap-2">
          <Text numberOfLines={2} className="flex-1 font-pinvi-bold text-base font-bold text-ink">
            {trip.title}
          </Text>
          <Badge label={status} />
        </View>
        <View className="flex-row items-center gap-1.5">
          <MapPin size={14} color={colors.muted} />
          <Text numberOfLines={1} className="flex-1 text-sm text-muted">
            {region}
          </Text>
          {joined ? <Badge label="동행" /> : null}
        </View>
        <Body>{dates}</Body>
        {trip.description ? (
          <Text numberOfLines={2} className="text-sm text-muted">
            {trip.description}
          </Text>
        ) : null}
      </View>
      <Text className="text-xl text-muted">›</Text>
    </Pressable>
  );
}
