import { Check } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from '../lib/theme';
import { useOpened } from '../lib/opened';

/** 여러 항목 중 하나를 고르는 아래 시트. 누르면 바로 고르고 닫는다. */
export function OptionSheet<T extends string>({
  title,
  value,
  options,
  onSelect,
  onClose,
}: {
  title?: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onSelect: (value: T) => void;
  onClose: () => void;
}) {
  useOpened();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View className="flex-1 items-center justify-end bg-scrim-sheet">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="고르기 닫기"
          onPress={onClose}
          className="absolute inset-0"
        />
        <View
          accessibilityViewIsModal
          className="max-h-[80%] w-full max-w-[640px] rounded-t-pv-panel bg-canvas px-4"
          style={{ paddingBottom: insets.bottom + 16 }}
        >
          <View className="h-9 items-center justify-center">
            <View className="h-1 w-8 rounded-full bg-muted" />
          </View>
          {title ? (
            <Text
              accessibilityRole="header"
              className="px-2 pb-3 text-lg font-pinvi-semibold text-ink"
            >
              {title}
            </Text>
          ) : null}
          <ScrollView className="shrink grow-0" contentContainerClassName="gap-pv-seam">
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={title}
              className="gap-pv-seam overflow-hidden rounded-pv-group"
            >
              {options.map((option) => {
                const selected = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ checked: selected }}
                    aria-checked={selected}
                    android_ripple={{ foreground: true }}
                    onPress={() => {
                      onClose();
                      if (!selected) onSelect(option.value);
                    }}
                    style={{ minHeight: 56 }}
                    className={`flex-row items-center gap-3 overflow-hidden rounded-checkbox px-4 py-3 ${selected ? 'bg-pv-selected' : 'bg-surface-soft'}`}
                  >
                    <Text
                      className={`flex-1 text-base ${selected ? 'font-pinvi-semibold text-pv-on-selected' : 'font-pinvi-regular text-ink'}`}
                    >
                      {option.label}
                    </Text>
                    {selected && <Check size={20} color={palette.onSelected} />}
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
