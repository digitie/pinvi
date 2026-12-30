import { Pressable, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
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
  featured = false,
  joined,
  pointCount,
  onPress,
}: {
  trip: TripResponse;
  featured?: boolean;
  joined: boolean;
  pointCount?: number;
  onPress: () => void;
}) {
  const palette = usePalette();
  const tone = featured
    ? { main: 'text-pv-on-selected', sub: 'text-pv-on-selected', icon: palette.onSelected }
    : { main: 'text-ink', sub: 'text-muted', icon: palette.ink };
  // 같은 해 안의 여행은 끝나는 날의 연도를 빼서 한 줄에 들어가게 한다.
  const dates =
    trip.start_date || trip.end_date
      ? formatTripDateRange(trip.start_date, trip.end_date).replace(/^(\d{4}년 )(.* - )\1/, '$1$2')
      : '날짜 미정';
  const places = '장소 ' + (pointCount == null ? '–' : pointCount + '곳');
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
      className={`min-h-[48px] flex-row items-center gap-2 rounded-pv-highlight p-4 active:opacity-70 ${featured ? 'bg-pv-selected' : 'bg-surface-soft'}`}
    >
      <View className="flex-1 gap-2">
        <View className="flex-row items-center gap-2">
          {joined && <Text className={`font-semibold text-sm ${tone.main}`}>동행</Text>}
          <Text className={`text-sm font-semibold ${tone.main}`}>{status}</Text>
        </View>
        <Text numberOfLines={2} className={`font-pinvi-bold text-xl font-bold ${tone.main}`}>
          {trip.title}
        </Text>
        <Text className={`text-sm leading-5 ${tone.sub}`}>
          {[region, dates, places].join(' · ')}
        </Text>
        {!!description && (
          <Text numberOfLines={2} className={`text-sm leading-5 ${tone.sub}`}>
            {description}
          </Text>
        )}
      </View>
      <ChevronRight size={20} color={tone.icon} />
    </Pressable>
  );
}
