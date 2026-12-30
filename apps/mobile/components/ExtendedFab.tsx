import type { LucideIcon } from 'lucide-react-native';
import { Text } from 'react-native';
import { usePalette } from '../lib/theme';
import { MorphPressable } from './MorphPressable';

/** 화면에서 가장 중요한 만들기 동작. 목록은 아래에 `FAB_SPACE`만큼 여백을 둔다. */
export const FAB_SPACE = 88;
export function ExtendedFab({
  icon: Icon,
  label,
  disabled = false,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { onAccent, muted } = usePalette();
  return (
    <MorphPressable
      radius={16}
      pressedRadius={24}
      containerClassName="absolute bottom-4 right-4 rounded-pv-option shadow-md"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-14 flex-row items-center justify-center gap-2 px-4 ${disabled ? 'bg-surface-strong' : 'bg-pv-accent'}`}
    >
      <Icon color={disabled ? muted : onAccent} size={24} />
      <Text
        className={`text-base font-pinvi-semibold ${disabled ? 'text-muted' : 'text-pv-on-accent'}`}
      >
        {label}
      </Text>
    </MorphPressable>
  );
}
