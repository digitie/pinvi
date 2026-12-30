import { spacing } from '@pinvi/design-tokens';
import { TripPeriodSummary } from './TripPeriodSummary';
import { requireNativeModule } from 'expo';
import { CalendarDays, ChevronRight, X } from 'lucide-react-native';
import { useRef } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import { Alert } from '../lib/alert';
import { usePalette } from '../lib/theme';
import type { TripPeriodProps } from './TripPeriod';

type RangePicker = {
  pick(start: number | null, end: number | null): Promise<[number, number] | null>;
};

// MaterialDatePicker는 한국 시간대에서도 각 날짜를 UTC 자정으로 전달한다.
function utcDay(value: string) {
  const time = Date.parse(value + 'T00:00:00.000Z');
  return Number.isFinite(time) && isoDay(time) === value ? time : null;
}

function isoDay(time: number) {
  return new Date(time).toISOString().slice(0, 10);
}

export function TripPeriod({ start, end, onChange }: TripPeriodProps) {
  const { ink } = usePalette();
  const opening = useRef(false);
  const label = '여행 기간 (선택)';
  const value = start === end ? start : [start, end].filter(Boolean).join(' – ');

  async function open() {
    if (opening.current) return;
    Keyboard.dismiss();
    opening.current = true;
    try {
      const picker = requireNativeModule<RangePicker>('PinviRange');
      const dates = await picker.pick(utcDay(start), utcDay(end));
      if (dates) onChange(isoDay(dates[0]), isoDay(dates[1]));
    } catch {
      Alert.alert('여행 기간을 선택할 수 없습니다', '잠시 후 다시 시도해 주세요.');
    } finally {
      opening.current = false;
    }
  }

  return (
    <View className="gap-1">
      <View className="flex-row items-center overflow-hidden rounded-pv-option bg-surface-strong">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={value ? label + ', ' + value : label}
          onPress={open}
          style={{ minHeight: spacing[12] + spacing[2] }}
          className="flex-1 flex-row items-center gap-3 px-4 active:bg-primary-tint"
        >
          <CalendarDays size={20} color={ink} />
          <View className="flex-1 gap-1 py-2">
            {value ? <Text className="text-xs font-pinvi-medium text-muted">{label}</Text> : null}
            <Text className="text-base tabular-nums text-ink">{value || label}</Text>
          </View>
          <ChevronRight size={18} color={ink} />
        </Pressable>
        {value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="여행 기간 지우기"
            onPress={() => onChange('', '')}
            style={{ minHeight: spacing[12], width: spacing[12] }}
            className="items-center justify-center active:bg-primary-tint"
          >
            <X size={18} color={ink} />
          </Pressable>
        ) : null}
      </View>
      <TripPeriodSummary start={start} end={end} />
    </View>
  );
}
