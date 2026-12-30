import { Pressable, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { usePalette } from '../../lib/theme';

export function OptionRows<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { label: string; value: T }[];
  onChange: (value: T) => void;
}) {
  const { onSelected } = usePalette();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className="gap-pv-seam overflow-hidden rounded-pv-group"
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            aria-checked={checked}
            onPress={() => onChange(option.value)}
            style={{ minHeight: 48 }}
            className={`flex-row items-center gap-2 px-4 py-3 active:opacity-70 ${checked ? 'bg-pv-selected' : 'bg-surface-soft'}`}
          >
            <Text className={`flex-1 text-base ${checked ? 'text-pv-on-selected' : 'text-ink'}`}>
              {option.label}
            </Text>
            {checked && <Check size={20} color={onSelected} />}
          </Pressable>
        );
      })}
    </View>
  );
}
