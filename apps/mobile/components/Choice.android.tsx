import { Picker } from '@react-native-picker/picker';
import { Text, View } from 'react-native';
import { usePalette } from '../lib/theme';

export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label?: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const palette = usePalette();
  return (
    <View className="gap-1.5">
      {label ? <Text className="text-sm font-pinvi-medium text-ink">{label}</Text> : null}
      <View className="overflow-hidden rounded-md border border-hairline bg-canvas">
        <Picker<T>
          accessibilityLabel={label}
          prompt={label}
          mode="dialog"
          style={{ color: palette.ink, minHeight: 48 }}
          dropdownIconColor={palette.ink}
          selectedValue={value}
          onValueChange={(next) => {
            if (next !== value && options.some((o) => o.value === next)) onChange(next);
          }}
        >
          {options.map((o) => (
            <Picker.Item key={o.value} label={o.label} value={o.value} />
          ))}
        </Picker>
      </View>
    </View>
  );
}
