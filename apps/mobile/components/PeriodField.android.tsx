import { spacing } from '@pinvi/design-tokens';
import { useState } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import { CalendarDays, ChevronRight, X } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { pickDay } from '../lib/pickers.android';

export function PeriodField({
  label,
  error,
  value,
  onChangeText,
}: {
  label: string;
  error?: string;
  value: string;
  onChangeText: (value: string) => void;
}) {
  const { ink } = usePalette();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const message = error || (failed ? '날짜 선택을 열지 못했어요. 다시 시도해 주세요.' : undefined);
  async function choose() {
    if (open) return;
    Keyboard.dismiss();
    setOpen(true);
    setFailed(false);
    try {
      const day = await pickDay(label, value);
      if (day) onChangeText(day);
    } catch {
      setFailed(true);
    } finally {
      setOpen(false);
    }
  }
  const text = label + ' · ' + (value || '날짜 선택');
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center overflow-hidden rounded-pv-option bg-surface-strong">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={text}
          accessibilityHint={message}
          accessibilityState={{ expanded: open }}
          onPress={choose}
          style={{ minHeight: spacing[12] + spacing[2] }}
          className="flex-1 flex-row items-center gap-3 px-4 py-2 active:bg-primary-tint"
        >
          <CalendarDays color={ink} size={20} />
          <Text className="flex-1 text-base text-ink">{text}</Text>
          <ChevronRight color={ink} size={18} />
        </Pressable>
        {value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label + ' 지우기'}
            onPress={() => onChangeText('')}
            style={{ minHeight: spacing[12], width: spacing[12] }}
            className="items-center justify-center active:bg-primary-tint"
          >
            <X size={18} color={ink} />
          </Pressable>
        ) : null}
        {(open || message) && (
          <View
            pointerEvents="none"
            className={`absolute inset-x-0 bottom-0 h-0.75 ${message ? 'bg-error-text' : 'bg-pv-accent'}`}
          />
        )}
      </View>
      {message ? (
        <Text className="px-3 text-sm text-error-text" accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
    </View>
  );
}
