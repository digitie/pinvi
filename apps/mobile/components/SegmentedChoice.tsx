import { spacing } from '@pinvi/design-tokens';
import { Check } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { Pressable, Text, View } from 'react-native';

export function SegmentedChoice<T extends string>({
  value,
  options,
  onChange,
  tabs = false,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  tabs?: boolean;
}) {
  const { ink } = usePalette();
  return (
    <View
      className={
        tabs ? 'flex-row flex-wrap border-b border-hairline' : 'flex-row flex-wrap gap-pv-seam'
      }
    >
      {options.map((item) => {
        const selected = value === item.value;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityState={{ selected }}
            aria-selected={selected}
            style={{ minHeight: spacing[12], minWidth: spacing[12] }}
            onPress={() => {
              if (!selected) onChange(item.value);
            }}
            android_ripple={{ foreground: true }}
            className={`flex-1 flex-row items-center overflow-hidden justify-center gap-1 px-2 py-2 active:opacity-75 ${tabs ? '' : selected ? 'rounded-md bg-primary-tint' : 'rounded-full bg-surface-soft'}`}
          >
            {selected && !tabs && <Check size={16} color={ink} accessible={false} />}
            <Text
              className={`shrink text-center text-sm font-pinvi-semibold ${selected && tabs ? 'text-cta dark:text-primary-disabled' : 'text-ink'}`}
            >
              {item.label}
            </Text>
            {selected && tabs && (
              <View className="absolute bottom-0 h-1 w-2/3 rounded-t-full bg-cta dark:bg-primary-disabled" />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
