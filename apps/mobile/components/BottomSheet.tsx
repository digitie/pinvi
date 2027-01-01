import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from '../lib/theme';
import { useOpened } from '../lib/opened';

/** 아래에서 올라오는 선택 창. 바깥을 누르거나 뒤로 가면 닫힌다. */
export function BottomSheet({
  title,
  onClose,
  closeDisabled = false,
  testID,
  children,
}: {
  title: string;
  /** 저장하는 동안처럼 닫을 수 없을 때. */
  closeDisabled?: boolean;
  testID?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useOpened();
  const { ink } = usePalette();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={onClose}>
      <View className="flex-1 items-center justify-end bg-scrim-sheet">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="선택 창 닫기"
          onPress={onClose}
          className="absolute inset-0"
        />
        <View
          accessibilityViewIsModal
          testID={testID}
          className="w-full gap-3 rounded-t-pv-panel bg-canvas px-4 pt-4"
          style={{ maxHeight: '85%', maxWidth: 640, paddingBottom: insets.bottom + 16 }}
        >
          <View className="h-1 w-8 self-center rounded-full bg-muted" />
          <View className="flex-row items-center gap-2">
            <Text
              accessibilityRole="header"
              className="flex-1 text-lg font-pinvi-semibold text-ink"
            >
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="닫기"
              accessibilityState={{ disabled: closeDisabled }}
              disabled={closeDisabled}
              onPress={onClose}
              className="disabled:opacity-40 size-12 items-center justify-center rounded-full bg-surface-soft active:bg-surface-strong"
            >
              <X size={22} color={ink} />
            </Pressable>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}
