import { Text, View } from 'react-native';
import type { TripViewDay } from '@pinvi/schemas';
import { formatTripDate, paletteHex, resolveDayMarkerColor } from '@pinvi/domain';

export type TripDayHeaderDay = Pick<
  TripViewDay,
  'day_index' | 'title' | 'date' | 'effective_date' | 'out_of_range' | 'marker_color' | 'holidays'
>;

/**
 * 일자 요약 헤더 — 웹 `TripDayHeader`(ADR-055 §6, F8) 모바일 대응.
 * effective date + 일자 색 + 공휴일 + 기간 벗어남. 일출·일몰은 장소 줄에 있다(`SunTimes`).
 */
export function TripDayHeader({ day }: { day: TripDayHeaderDay }) {
  const dateLabel = formatTripDate(day.effective_date ?? day.date);
  // marker_color는 override 전용(null=기본) — 인덱스 기본 팔레트 색으로 해석(ADR-055 §3).
  const dayColor = paletteHex(resolveDayMarkerColor(day.day_index, day.marker_color));
  const holidayNames = Array.from(new Set(day.holidays.map((h) => h.name).filter(Boolean)));

  return (
    <View className="gap-1.5">
      <View className="flex-row flex-wrap items-center gap-2">
        <View className="h-3 w-3 rounded-full" style={{ backgroundColor: dayColor }} />
        <Text className="text-base font-semibold text-ink">
          Day {day.day_index}
          {day.title ? ` · ${day.title}` : ''}
        </Text>
        <Text className="text-sm text-muted">{dateLabel}</Text>
        {day.out_of_range ? (
          <View className="self-start rounded-sm bg-error-bg px-1.5 py-0.5">
            <Text className="text-xs font-semibold text-error-text">기간 벗어남</Text>
          </View>
        ) : null}
        {holidayNames.map((name) => (
          <View key={name} className="self-start rounded-sm bg-error-bg px-1.5 py-0.5">
            <Text className="text-xs font-semibold text-error-text">{name}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
