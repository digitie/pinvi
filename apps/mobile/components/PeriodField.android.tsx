import { spacing } from '@pinvi/design-tokens';
import { useState } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import { CalendarDays, ChevronRight } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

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
  function choose() {
    if (open) return;
    Keyboard.dismiss();
    setOpen(true);
    setFailed(false);
    const initial = new Date(value + 'T12:00:00');
    DateTimePickerAndroid.open({
      mode: 'date',
      value: Number.isFinite(initial.getTime()) ? initial : new Date(),
      positiveButton: { label: '확인' },
      negativeButton: { label: '취소' },
      neutralButton: { label: '지우기' },
      onDismiss: () => setOpen(false),
      onError: () => {
        setOpen(false);
        setFailed(true);
      },
      onNeutralButtonPress: () => {
        setOpen(false);
        onChangeText('');
      },
      onValueChange: (_, day) => {
        setOpen(false);
        const month = String(day.getMonth() + 1).padStart(2, '0');
        const date = String(day.getDate()).padStart(2, '0');
        onChangeText([day.getFullYear(), month, date].join('-'));
      },
    });
  }
  const text = label + ' · ' + (value || '날짜 선택');
  return (
    <View className="gap-1.5">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={text}
        accessibilityHint={message}
        accessibilityState={{ expanded: open }}
        onPress={choose}
        style={{ minHeight: spacing[12] + spacing[2] }}
        className="flex-row items-center gap-3 overflow-hidden rounded-pv-option bg-surface-strong px-4 py-2 active:opacity-75"
      >
        <CalendarDays color={ink} size={20} />
        <Text className="flex-1 text-base text-ink">{text}</Text>
        <ChevronRight color={ink} size={18} />
        {(open || message) && (
          <View
            pointerEvents="none"
            className={`absolute inset-x-0 bottom-0 h-0.75 ${message ? 'bg-error-text' : 'bg-cta dark:bg-primary-disabled'}`}
          />
        )}
      </Pressable>
      {message ? (
        <Text className="px-3 text-sm text-error-text" accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
    </View>
  );
}
