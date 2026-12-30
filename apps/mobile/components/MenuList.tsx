import type { LucideIcon } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { usePalette } from '../lib/theme';

export interface MenuAction {
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
  danger?: boolean;
  onPress: () => void;
}

/** 메뉴 한 줄. 목록 메뉴와 프로필 메뉴가 같이 쓴다. */
export function MenuRow({
  label,
  icon: Icon,
  disabled = false,
  danger = false,
  onPress,
}: MenuAction) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-3 rounded-sm px-3 active:bg-surface-strong"
    >
      <Icon size={24} color={disabled ? palette.muted : danger ? palette.danger : palette.ink} />
      <Text
        className={`shrink text-base ${disabled ? 'text-muted' : danger ? 'text-pv-danger' : 'text-ink'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function MenuList({ actions }: { actions: readonly MenuAction[] }) {
  return (
    <View className="self-end rounded-pv-option bg-pv-raised p-1 shadow-sm">
      {actions.map((action) => (
        <MenuRow key={action.label} {...action} />
      ))}
    </View>
  );
}
