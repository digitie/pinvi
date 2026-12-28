import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Body } from '../ui';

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
  const selected = options.find((o) => o.value === value);
  return (
    <View className="gap-1.5">
      <Body>{label}</Body>
      <View className="rounded-md border border-hairline">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label + ' · ' + selected?.label}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          className="min-h-12 flex-row items-center justify-between px-3 active:bg-surface-strong"
        >
          <Text className="text-base text-ink">{selected?.label}</Text>
          <Body>{open ? '⌃' : '⌄'}</Body>
        </Pressable>
        {open &&
          options.map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected: option.value === value }}
              onPress={() => {
                onChange(option.value);
                setOpen(false);
              }}
              className="min-h-[48px] justify-center border-t border-hairline-soft px-3 active:bg-surface-strong"
            >
              <Body className={option.value === value ? 'font-bold text-primary' : 'text-ink'}>
                {option.label}
              </Body>
            </Pressable>
          ))}
      </View>
    </View>
  );
}
