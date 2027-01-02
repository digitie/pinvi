import { weatherLink } from '../../lib/travelAlerts';
import { SnackbarHost } from '../../components/SnackbarHost';
import { BottomNavigation, Wordmark } from '../../components/AppNavigation';
import { View } from 'react-native';
import { usePalette } from '../../lib/theme';
import { ProfileMenu } from '../../components/ProfileMenu';
import { Redirect, Stack, usePathname, useGlobalSearchParams } from 'expo-router';
import { ScreenArea } from '../../components/ScreenArea';
import { invitePath, validSegment } from '../../lib/invites';
import { useAuth } from '../../lib/auth';
import { useSeenPath } from '../../lib/lastSeen';
import { Loading } from '../../components/ui';

/**
 * 인증 필요 그룹 가드. 부팅 복구 중(loading)에는 스플래시, 비인증이면 `/login`으로
 * 리다이렉트한다. 웹은 미들웨어/서버에서 쿠키로 가드하지만(ADR-032), 모바일은
 * SecureStore 토큰 상태로 클라이언트 가드한다.
 */
export default function AppLayout() {
  const palette = usePalette();
  const { invite, date } = useGlobalSearchParams();
  const path = usePathname();
  const tripId = /^\/trips\/([^/]+)$/.exec(path)?.[1];
  const { status, user } = useAuth();
  useSeenPath(path, status === 'authenticated');

  if (status === 'loading') {
    return (
      <ScreenArea>
        <Loading />
      </ScreenArea>
    );
  }
  if (status === 'unauthenticated') {
    if (validSegment(tripId) && validSegment(invite)) {
      return <Redirect href={invitePath({ tripId, invite })} />;
    }
    if (weatherLink(path, date))
      return (
        <Redirect
          href={{ pathname: '/login', params: { weatherPath: path, date: String(date) } }}
        />
      );
    return <Redirect href="/login" />;
  }

  const branded = {
    headerTitle: () => <Wordmark />,
    headerBackVisible: false,
  };
  return (
    <View style={{ flex: 1, backgroundColor: palette.canvas }}>
      <View style={{ flex: 1 }}>
        <Stack
          screenOptions={{
            headerShown: true,
            headerRight: () => <ProfileMenu />,
            statusBarStyle: palette.dark ? 'light' : 'dark',
            headerShadowVisible: false,
            headerTintColor: palette.ink,
            headerStyle: { backgroundColor: palette.canvas },
            headerTitleStyle: { color: palette.ink },
            contentStyle: { backgroundColor: palette.canvas },
          }}
        >
          <Stack.Screen name="index" options={branded} />
          <Stack.Screen name="files" options={{ headerShown: false }} />
          <Stack.Screen name="trips/trash" options={{ title: '여행 휴지통' }} />
          <Stack.Screen name="map" options={{ headerShown: false }} />
          <Stack.Screen name="sky" options={{ headerShown: false }} />
          <Stack.Screen name="trips/index" options={{ headerShown: false }} />
          <Stack.Screen name="trips/new" options={{ title: '새 여행' }} />
          <Stack.Screen name="trips/[tripId]/index" options={{ headerShown: false }} />
          <Stack.Screen name="trips/[tripId]/edit" options={{ title: '여행 편집' }} />
          <Stack.Screen name="trips/[tripId]/poi/[poiId]" options={{ title: '장소 편집' }} />
          <Stack.Screen name="notice-plans/index" options={{ headerShown: false }} />
          <Stack.Screen name="settings/index" options={{ title: '설정' }} />
          <Stack.Screen name="settings/notifications" options={{ title: '여행 알림' }} />
          <Stack.Screen
            name="trips/[tripId]/weather/[day_index]"
            options={{ title: '장소별 날씨' }}
          />
          <Stack.Screen name="settings/telegram" options={{ title: 'Telegram 알림' }} />
          <Stack.Screen name="settings/consents" options={{ title: '약관과 동의' }} />
          <Stack.Screen name="settings/mcp-tokens" options={{ title: 'MCP 토큰' }} />
          <Stack.Screen name="settings/dsr" options={{ title: '개인정보 요청' }} />
          <Stack.Screen name="settings/moderation" options={{ title: '신고 관리' }} />
          <Stack.Screen name="settings/legal" options={{ title: '약관 및 정책' }} />
          <Stack.Screen name="settings/car" options={{ title: user?.my_car ? '내 차' : '' }} />
          <Stack.Screen name="settings/withdrawal" options={{ title: '회원 탈퇴' }} />
          <Stack.Screen name="profile" options={{ title: '프로필 편집' }} />
        </Stack>
        <SnackbarHost />
      </View>
      <BottomNavigation path={path} />
    </View>
  );
}
