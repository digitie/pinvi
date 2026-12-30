import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { listenSnackbar, type SnackbarMessage } from '../lib/snackbar';

/** 새 알림은 앞의 알림을 바꾼다. 단추가 있으면 더 오래 보인다. */
export function SnackbarHost() {
  const [message, setMessage] = useState<SnackbarMessage | null>(null);
  useEffect(() => listenSnackbar(setMessage), []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), message.action ? 10_000 : 4_000);
    return () => clearTimeout(timer);
  }, [message]);
  if (!message) return null;
  const { text, action } = message;
  return (
    <View pointerEvents="box-none" className="absolute inset-x-0 bottom-0 items-center p-4">
      <View
        accessibilityLiveRegion="polite"
        testID="snackbar"
        className="min-h-12 w-full max-w-[600px] flex-row items-center rounded-sm bg-pv-inverse pl-4 pr-2 shadow-md"
      >
        <Text className="flex-1 py-3.5 text-sm font-pinvi-regular text-pv-on-inverse">{text}</Text>
        {action && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setMessage(null);
              action.onPress();
            }}
            style={{ minHeight: 48, minWidth: 48 }}
            className="items-center justify-center overflow-hidden rounded-full px-3 active:opacity-75"
          >
            <Text className="text-sm font-pinvi-semibold text-pv-inverse-accent">
              {action.label}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
