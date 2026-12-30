import { spacing } from '@pinvi/design-tokens';
import { useRef } from 'react';
import { Keyboard, Pressable, View } from 'react-native';
import { Clock, ChevronRight, X } from 'lucide-react-native';
import { Alert } from '../lib/alert';
import { pickDay, pickTime } from '../lib/pickers.android';
import { usePalette } from '../lib/theme';
import { Body, Muted } from './ui';
import type { VisitTimeProps } from './VisitTimeField';

export function VisitTimeField({ label, date, value, onChange }: VisitTimeProps) {
  const { ink, onSelected } = usePalette();
  const opening = useRef(false);
  async function open() {
    if (opening.current) return;
    Keyboard.dismiss();
    opening.current = true;
    try {
      const [initialDay = '', initialTime = '09:00'] = (value || (date ?? '')).split('T');
      const day = await pickDay(label, initialDay);
      const time = day && (await pickTime(label, initialTime));
      if (time) onChange(day + 'T' + time);
    } catch {
      Alert.alert('시간을 선택할 수 없습니다', '잠시 후 다시 시도해 주세요.');
    } finally {
      opening.current = false;
    }
  }
  return (
    <View className="flex-row items-center overflow-hidden rounded-checkbox bg-surface-soft">
      <Pressable
        accessibilityRole="button"
        onPress={open}
        className="min-h-16 flex-1 flex-row items-center gap-3 px-4 py-2 active:bg-surface-strong"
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
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label + ' 지우기'}
          onPress={() => onChange('')}
          style={{ minHeight: spacing[12], width: spacing[12] }}
          className="items-center justify-center active:bg-surface-strong"
        >
          <X size={18} color={ink} />
        </Pressable>
      ) : null}
    </View>
  );
}
