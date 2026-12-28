import { useState } from 'react';
import { Picker } from '@react-native-picker/picker';
import { Text, View } from 'react-native';
import { usePalette } from '../lib/theme';

export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label?: string;
  disabled?: boolean;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const palette = usePalette();
  const [focused, setFocused] = useState(false);
  return (
    <View
      className={`overflow-hidden bg-surface-strong ${focused ? 'rounded-t-pv-option rounded-b-checkbox' : 'rounded-pv-option'} ${disabled ? 'opacity-60' : ''}`}
    >
      {label ? (
        <Text
          className={`px-4 pt-2 text-xs font-pinvi-medium ${focused ? 'text-cta dark:text-primary-disabled' : 'text-muted'}`}
        >
          {label}
        </Text>
      ) : null}

      <Picker<T>
        enabled={!disabled}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={label}
        prompt={label}
        mode="dialog"
        style={{ color: palette.ink, minHeight: 56 }}
        dropdownIconColor={palette.ink}
        selectedValue={value}
        onValueChange={(next) => {
          if (!disabled && next !== value && options.some((o) => o.value === next)) onChange(next);
        }}
      >
        {options.map((o) => (
          <Picker.Item key={o.value} label={o.label} value={o.value} />
        ))}
      </Picker>
      {focused && (
        <View
          pointerEvents="none"
          className="absolute bottom-0 left-0 right-0 h-0.75 bg-cta dark:bg-primary-disabled"
        />
      )}
    </View>
  );
}
