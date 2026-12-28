import { MapStyleSetting } from './MapStyleMenu';
import { useCallback, useState } from 'react';
import { Alert, Modal, Pressable, FlatList, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../lib/auth';

const links = [
  ['/settings', '내 정보'],
  ['/settings/telegram', '텔레그램 알림'],
  ['/', '홈'],
  ['/trips', '여행'],
  ['/files', '파일'],
] as const;

type MenuItem = (typeof links)[number];

function MenuLink({
  item: [href, title],
  onChoose,
}: {
  item: MenuItem;
  onChoose: (href: MenuItem[0]) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      className="min-h-12 justify-center px-4 active:bg-surface-strong"
      onPress={() => onChoose(href)}
    >
      <Text className="text-base text-ink">{title}</Text>
    </Pressable>
  );
}

export function ProfileMenu({ showMapStyle = false }: { showMapStyle?: boolean }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const onChoose = useCallback(
    (href: MenuItem[0]) => {
      setOpen(false);
      router.navigate(href);
    },
    [router],
  );
  const renderLink = useCallback(
    ({ item }: { item: MenuItem }) => <MenuLink item={item} onChoose={onChoose} />,
    [onChoose],
  );
  const initial = Array.from(user?.nickname?.trim() || user?.email || 'P')[0] ?? 'P';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="프로필 메뉴"
        onPress={() => setOpen(true)}
        className="h-12 w-12 items-center justify-center"
      >
        <View className="h-9 w-9 items-center justify-center rounded-full bg-primary-tint">
          <Text className="font-bold text-cta">{initial.toUpperCase()}</Text>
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
          <FlatList
            className="w-56 rounded-md border border-hairline bg-canvas"
            style={{ flexGrow: 0, marginBottom: insets.bottom + 8 }}
            contentContainerStyle={{ padding: 8 }}
            data={links}
            keyExtractor={([href]) => href}
            ListHeaderComponent={
              <>
                <View className="border-b border-hairline px-4 py-3">
                  <Text numberOfLines={1} className="font-bold text-ink">
                    {user?.nickname || 'Pinvi'}
                  </Text>
                  <Text numberOfLines={1} className="text-xs text-muted">
                    {user?.email}
                  </Text>
                </View>
                {showMapStyle && <MapStyleSetting onSelect={() => setOpen(false)} />}
              </>
            }
            renderItem={renderLink}
            ListFooterComponent={
              <Pressable
                accessibilityRole="button"
                className="min-h-12 justify-center border-t border-hairline px-4"
                onPress={() => {
                  setOpen(false);
                  void logout().catch(() =>
                    Alert.alert('로그아웃하지 못했습니다', '잠시 후 다시 시도하세요.'),
                  );
                }}
              >
                <Text className="text-base text-ink">로그아웃</Text>
              </Pressable>
            }
          />
        </View>
      </Modal>
    </>
  );
}
