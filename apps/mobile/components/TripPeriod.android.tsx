import { spacing } from '@pinvi/design-tokens';
import { FieldUnderline } from './FieldUnderline';
import { TripPeriodSummary } from './TripPeriodSummary';
import { CalendarDays, ChevronRight, X } from 'lucide-react-native';
import { useRef } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import { Alert } from '../lib/alert';
import { pickRange } from '../lib/pickers.android';
import { usePalette } from '../lib/theme';
import type { TripPeriodProps } from './TripPeriod';

export function TripPeriod({ start, end, clearable = true, onChange }: TripPeriodProps) {
  const { ink } = usePalette();
  const opening = useRef(false);
  const label = '여행 기간 (선택)';
  const value = start === end ? start : [start, end].filter(Boolean).join(' – ');

  async function open() {
    if (opening.current) return;
    Keyboard.dismiss();
    opening.current = true;
    try {
      const dates = await pickRange(start, end);
      if (dates) onChange(...dates);
    } catch {
      Alert.alert('여행 기간을 선택할 수 없습니다', '잠시 후 다시 시도해 주세요.');
    } finally {
      opening.current = false;
    }
  }

  return (
    <View className="gap-1">
      <View className="flex-row items-center overflow-hidden rounded-t-checkbox bg-surface-strong">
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
        {value && clearable ? (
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
        <FieldUnderline />
      </View>
      <TripPeriodSummary start={start} end={end} />
    </View>
  );
}
