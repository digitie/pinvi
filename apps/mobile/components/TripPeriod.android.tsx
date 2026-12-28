import { requireNativeModule } from 'expo';
import { CalendarDays, ChevronRight, X } from 'lucide-react-native';
import { useRef } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { usePalette } from '../lib/theme';
import type { TripPeriodProps } from './TripPeriod';

type RangePicker = {
  pick(start: number | null, end: number | null): Promise<[number, number] | null>;
};

// MaterialDatePicker represents each calendar day at UTC midnight, including in KST.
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
    <View
      style={{ height: 58 }}
      className="flex-row items-center rounded-md border border-muted bg-canvas"
    >
      <Text
        pointerEvents="none"
        accessible={false}
        className="absolute left-3 -top-2 bg-canvas px-1 text-xs text-muted"
      >
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? label + ', ' + value : label}
        onPress={open}
        className="h-full flex-1 flex-row items-center gap-3 px-4 active:bg-surface-strong"
      >
        <CalendarDays size={20} color={ink} />
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          className="flex-1 text-sm font-pinvi-semibold tabular-nums text-ink"
        >
          {value || '날짜 선택'}
        </Text>
        <ChevronRight size={18} color={ink} />
      </Pressable>
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="여행 기간 지우기"
          onPress={() => onChange('', '')}
          className="h-full w-12 items-center justify-center border-l border-hairline active:bg-surface-strong"
        >
          <X size={18} color={ink} />
        </Pressable>
      ) : null}
    </View>
  );
}
