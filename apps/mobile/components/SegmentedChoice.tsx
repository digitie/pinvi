import { spacing } from '@pinvi/design-tokens';
import { Check } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { Pressable, Text, View } from 'react-native';

/** 이어진 단추 묶음에서 바깥쪽만 둥글게 한다. 고른 단추는 모두 둥글다. */
function connectedShape(selected: boolean, index: number, last: number) {
  if (selected || last === 0) return 'rounded-full';
  if (index === 0) return 'rounded-l-full rounded-r-sm';
  if (index === last) return 'rounded-l-sm rounded-r-full';
  return 'rounded-sm';
}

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
  const { onSelected } = usePalette();
  return (
    <View
      aria-label={label}
      className={tabs ? 'flex-row border-b border-hairline' : 'flex-row flex-wrap gap-pv-seam'}
    >
      {options.map((item, index) => {
        const selected = value === item.value;
        const tone = selected ? 'bg-pv-selected' : 'bg-surface-strong';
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
            {selected && !tabs && <Check size={18} color={onSelected} accessible={false} />}
            <Text
              className={`shrink text-center text-sm font-pinvi-semibold ${selected ? (tabs ? 'text-pv-accent-text' : 'text-pv-on-selected') : tabs ? 'text-muted' : 'text-ink'}`}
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
