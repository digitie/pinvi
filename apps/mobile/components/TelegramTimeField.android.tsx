import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Keyboard, Pressable } from 'react-native';
import { Body, Muted } from './ui';
import type { TimeProps } from './TelegramTimeField';

export function TelegramTimeField({ value, disabled, onChange }: TimeProps) {
  function open() {
    Keyboard.dismiss();
    // KST 벽시계 값을 기기 시간대로 변환하지 않고 시·분만 전달한다.
    const time = new Date(2000, 0, 1, 9);
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
      time.setHours(Number(value.slice(0, 2)), Number(value.slice(3)));
    }
    DateTimePickerAndroid.open({
      mode: 'time',
      is24Hour: true,
      value: time,
      positiveButton: { label: '확인' },
      negativeButton: { label: '취소' },
      onValueChange: (_, next) => {
        const hour = String(next.getHours()).padStart(2, '0');
        const minute = String(next.getMinutes()).padStart(2, '0');
        onChange(hour + ':' + minute);
      },
    });
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={'발송 시각 (KST) ' + value}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={open}
      className="min-h-14 flex-row flex-wrap items-center justify-between gap-3 rounded-pv-highlight bg-primary-tint px-4 py-4 active:opacity-70"
    >
      <Body className="flex-1">발송 시각 (KST)</Body>
      <Body className="font-pinvi-bold text-pv-title text-ink tabular-nums">{value}</Body>
      <Muted>변경</Muted>
    </Pressable>
  );
}
