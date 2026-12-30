import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { usePalette } from '../lib/theme';
import { ProfileMenu } from './ProfileMenu';

/** 하단 탭 화면의 제목 막대. 제목, 화면 동작, 프로필을 한 줄에 둔다. */
export function AppBar({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View className="min-h-16 flex-row items-center gap-1 pl-4 pr-2">
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        className="flex-1 text-pv-title font-pinvi-bold text-ink"
      >
        {title}
      </Text>
      {children}
      <ProfileMenu />
    </View>
  );
}

export function BarIcon({
  icon: Icon,
  label,
  expanded,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  expanded?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded, disabled }}
      aria-expanded={expanded}
      disabled={disabled}
      onPress={onPress}
      style={{ width: 48, height: 48 }}
      android_ripple={{ foreground: true }}
      className={`items-center justify-center overflow-hidden rounded-full active:opacity-60 ${disabled ? 'opacity-50' : ''} ${expanded ? 'bg-pv-selected' : 'bg-canvas'}`}
    >
      <Icon size={24} color={expanded ? palette.onSelected : palette.ink} />
    </Pressable>
  );
}
