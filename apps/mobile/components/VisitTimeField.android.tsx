import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Keyboard, Pressable, View } from 'react-native';
import { Clock, ChevronRight } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { Body, Muted } from './ui';
import type { VisitTimeProps } from './VisitTimeField';

const pad = (n: number) => String(n).padStart(2, '0');
export function VisitTimeField({ label, date, value, onChange }: VisitTimeProps) {
  const { ink, onSelected } = usePalette();
  function open() {
    Keyboard.dismiss();
    const initial = value ? new Date(value) : date ? new Date(date + 'T09:00') : new Date();
    const buttons = { positiveButton: { label: '확인' }, negativeButton: { label: '취소' } };
    DateTimePickerAndroid.open({
      ...buttons,
      mode: 'date',
      value: initial,
      neutralButton: { label: '지우기' },
      onNeutralButtonPress: () => onChange(''),
      onValueChange: (_, day) => {
        const selected = [day.getFullYear(), pad(day.getMonth() + 1), pad(day.getDate())].join('-');
        DateTimePickerAndroid.open({
          ...buttons,
          mode: 'time',
          value: initial,
          is24Hour: true,
          onValueChange: (_, time) =>
            onChange(selected + 'T' + pad(time.getHours()) + ':' + pad(time.getMinutes())),
        });
      },
    });
  }
  return (
    <Pressable
      accessibilityRole="button"
      onPress={open}
      className="min-h-16 flex-row items-center gap-3 rounded-checkbox bg-surface-soft px-4 py-2 active:bg-surface-strong"
    >
      <View className="size-10 items-center justify-center rounded-full bg-pv-selected">
        <Clock size={20} color={onSelected} />
      </View>
      <View className="flex-1">
        <Body>{label}</Body>
        <Muted>{value.replace('T', ' ') || '시간 미정'}</Muted>
      </View>
      <ChevronRight size={18} color={ink} />
    </Pressable>
  );
}
