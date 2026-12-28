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
  return (
    <View
      className={
        tabs
          ? 'flex-row border-b border-hairline'
          : 'flex-row overflow-hidden rounded-full border border-hairline'
      }
    >
      {options.map((item, i) => {
        const selected = value === item.value;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(item.value)}
            android_ripple={{ color: '#88888833' }}
            className={`min-h-12 flex-1 flex-row items-center justify-center px-1 active:opacity-70 ${!tabs && i ? 'border-l border-hairline' : ''} ${selected && !tabs ? 'bg-primary-tint' : ''}`}
          >
            {selected && !tabs && (
              <Text accessible={false} className="mr-1 font-bold text-ink">
                ✓
              </Text>
            )}
            <Text
              className={`shrink text-center text-sm font-semibold ${selected && tabs ? 'text-cta' : 'text-ink'}`}
            >
              {item.label}
            </Text>
            {selected && tabs && (
              <View className="absolute bottom-0 h-1 w-16 rounded-t-full bg-cta" />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
