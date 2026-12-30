import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { usePalette } from '../../lib/theme';
import { OptionSheet } from '../OptionSheet';

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const { ink } = usePalette();
  const selected = options.find((o) => o.value === value);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: selected?.label }}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        style={{ minHeight: 56 }}
        className="flex-row items-center gap-3 rounded-pv-control bg-surface-soft px-4 py-2 active:bg-surface-strong"
      >
        <View className="flex-1">
          <Text className="font-pinvi-medium text-xs text-muted">{label}</Text>
          <Text className="text-base text-ink">{selected?.label}</Text>
        </View>
        <ChevronDown size={20} color={ink} />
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
    </View>
  );
}
