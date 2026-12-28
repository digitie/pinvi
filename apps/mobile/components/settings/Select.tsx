import { OptionRows } from './OptionRows';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from '../../lib/theme';
import { Button, Subheading } from '../ui';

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
  const [draft, setDraft] = useState<T>();
  const { ink } = usePalette();
  const { bottom } = useSafeAreaInsets();
  const selected = options.find((o) => o.value === value);
  const close = () => setDraft(undefined);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: selected?.label }}
        accessibilityState={{ expanded: draft !== undefined }}
        onPress={() => setDraft(value)}
        style={{ minHeight: 56 }}
        className="flex-row items-center gap-3 rounded-pv-control bg-surface-soft px-4 py-2 active:bg-surface-strong"
      >
        <View className="flex-1">
          <Text className="font-pinvi-medium text-xs text-muted">{label}</Text>
          <Text className="text-base text-ink">{selected?.label}</Text>
        </View>
        <ChevronDown size={20} color={ink} />
      </Pressable>
      {draft !== undefined && (
        <Modal transparent animationType="slide" onRequestClose={close}>
          <View className="flex-1 justify-end bg-scrim-modal">
            <Pressable accessible={false} onPress={close} className="flex-1" />
            <View
              accessibilityViewIsModal
              className="max-h-4/5 gap-4 rounded-t-pv-panel bg-canvas p-5"
              style={{ paddingBottom: bottom + 20 }}
            >
              <Subheading>{label}</Subheading>
              <ScrollView className="shrink" keyboardShouldPersistTaps="handled">
                <OptionRows label={label} value={draft} options={options} onChange={setDraft} />
              </ScrollView>
              <Button
                label="선택 완료"
                onPress={() => {
                  if (draft !== value) onChange(draft);
                  close();
                }}
              />
              <Button variant="ghost" label="취소" onPress={close} />
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}
