import { useRef } from 'react';
import { Keyboard, Pressable } from 'react-native';
import { Alert } from '../lib/alert';
import { pickTime } from '../lib/pickers.android';
import { Body, Muted } from './ui';
import type { TimeProps } from './TelegramTimeField';

export function TelegramTimeField({ value, disabled, onChange }: TimeProps) {
  const opening = useRef(false);
  async function open() {
    if (opening.current) return;
    Keyboard.dismiss();
    opening.current = true;
    try {
      // KST 벽시계 값을 기기 시간대로 변환하지 않고 시·분만 전달한다.
      const time = await pickTime('발송 시각 (KST)', value);
      if (time) onChange(time);
    } catch {
      Alert.alert('시각을 선택할 수 없습니다', '잠시 후 다시 시도해 주세요.');
    } finally {
      opening.current = false;
    }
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
