import { spacing } from '@pinvi/design-tokens';
import { ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import { usePalette } from '../lib/theme';
import { FieldUnderline } from './FieldUnderline';
import { OptionSheet } from './OptionSheet';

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
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value)?.label ?? '';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[label, current].filter(Boolean).join(', ')}
        accessibilityState={{ disabled, expanded: open }}
        aria-expanded={open}
        disabled={disabled}
        android_ripple={{ foreground: true }}
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
        style={{ minHeight: spacing[12] + spacing[2] }}
        className="flex-row items-center gap-3 overflow-hidden rounded-t-checkbox bg-surface-strong px-4 py-2"
      >
        <View className="flex-1">
          {label ? (
            <Text
              className={`text-xs font-pinvi-medium ${open ? 'text-pv-accent-text' : 'text-muted'}`}
            >
              {label}
            </Text>
          ) : null}
          <Text className={`text-base ${disabled ? 'text-muted' : 'text-ink'}`}>{current}</Text>
        </View>
        <ChevronDown size={20} color={disabled ? palette.muted : palette.ink} />
        <FieldUnderline active={open} />
      </Pressable>
      {open && (
        <OptionSheet
          title={label}
          value={value}
          options={options}
          onSelect={onChange}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
