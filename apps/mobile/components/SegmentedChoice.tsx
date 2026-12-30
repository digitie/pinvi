import { spacing } from '@pinvi/design-tokens';
import { connectedShape } from '../lib/connectedShape';
import { Pressable, Text, View } from 'react-native';

/** 화면을 바꾸는 고르기. 기본은 이어진 단추, `tabs`는 밑줄 탭이다. */
export function SegmentedChoice<T extends string>({
  label,
  value,
  options,
  onChange,
  tabs = false,
}: {
  label?: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  tabs?: boolean;
}) {
  return (
    <View
      aria-label={label}
      className={tabs ? 'flex-row border-b border-hairline' : 'flex-row flex-wrap gap-pv-seam'}
    >
      {options.map((item, index) => {
        const selected = value === item.value;
        const tone = selected ? 'bg-pv-accent' : 'bg-surface-strong';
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
            className={`flex-1 flex-row items-center overflow-hidden justify-center gap-1 px-2 py-2 active:opacity-75 ${tabs ? '' : `${tone} ${connectedShape(selected, index, options.length - 1)}`}`}
          >
            <Text
              className={`shrink text-center text-sm font-pinvi-semibold ${selected ? (tabs ? 'text-pv-accent-text' : 'text-pv-on-accent') : tabs ? 'text-muted' : 'text-ink'}`}
            >
              {item.label}
            </Text>
            {selected && tabs && (
              <View className="absolute bottom-0 h-0.75 w-2/3 rounded-t-full bg-pv-accent" />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
