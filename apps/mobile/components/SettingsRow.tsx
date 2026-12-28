import { Pressable, View, Text } from 'react-native';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { Muted } from './ui';

export function SettingsRow({
  title,
  hint,
  icon: Icon,
  onPress,
}: {
  title: string;
  hint?: string;
  icon: LucideIcon;
  onPress: () => void;
}) {
  const { ink } = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-[60px] flex-row items-center gap-3 rounded-md bg-surface-soft px-3 py-2 active:bg-surface-strong"
    >
      <View className="h-10 w-10 items-center justify-center rounded-full bg-primary-tint">
        <Icon size={21} color={ink} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="font-pinvi-semibold text-base text-ink">{title}</Text>
        {hint ? <Muted>{hint}</Muted> : null}
      </View>
      <ChevronRight size={16} color={ink} />
    </Pressable>
  );
}
