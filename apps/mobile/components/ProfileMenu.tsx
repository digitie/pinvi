import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../lib/auth';

const links = [
  ['/profile', '프로필'],
  ['/settings/telegram', '텔레그램 알림'],
  ['/settings/consents', '동의 관리'],
  ['/settings', '설정'],
] as const;

export function ProfileMenu() {
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const initial = Array.from(user?.nickname?.trim() || user?.email || 'P')[0] ?? 'P';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="프로필 메뉴"
        onPress={() => setOpen(true)}
        className="h-11 w-11 items-center justify-center"
      >
        <View className="h-9 w-9 items-center justify-center rounded-full bg-cta">
          <Text className="font-bold text-white">{initial.toUpperCase()}</Text>
        </View>
      </Pressable>
      <Modal transparent visible={open} onRequestClose={() => setOpen(false)}>
        <View
          className="flex-1 items-end bg-scrim-sheet"
          style={{ paddingTop: insets.top + 52, paddingRight: insets.right + 12 }}
        >
          <Pressable
            accessibilityLabel="메뉴 닫기"
            accessibilityRole="button"
            className="absolute inset-0"
            onPress={() => setOpen(false)}
          />
          <View className="w-52 rounded-md border border-hairline bg-canvas p-2">
            {links.map(([href, title]) => (
              <Pressable
                key={href}
                accessibilityRole="button"
                className="min-h-12 justify-center px-4 active:bg-surface-strong"
                onPress={() => {
                  setOpen(false);
                  router.push(href);
                }}
              >
                <Text className="text-base text-ink">{title}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
    </>
  );
}
