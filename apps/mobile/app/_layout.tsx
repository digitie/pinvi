import { AlertHost } from '../components/AlertHost';
import { PushLifecycle } from '../components/PushLifecycle';
import { loadDisplayPreferences } from '../lib/useMapStyle';
import { usePalette } from '../lib/theme';
import { tokens } from '@kor-travel/tokens';
import { colors } from '@pinvi/design-tokens';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../lib/auth';
import { mobileConfig } from '../lib/config';
import '../global.css';

const fontFamily = tokens.font.sans.$value[0].replace(/ Variable$/, '');

/**
 * 글꼴을 기다리는 최대 시간. release 빌드에서 글꼴 로딩이 끝나지 않으면 루트가 아무것도 그리지 않아
 * 흰 화면에 멈춘다 — 이 시간이 지나면 시스템 글꼴로 계속 띄운다.
 */
const FONT_LOAD_TIMEOUT_MS = 4000;

/**
 * Expo Router 루트 레이아웃 — 프로바이더 스택(SafeArea → Query → Auth).
 * TanStack Query는 @pinvi/api-client query key와 같은 클라이언트를 공유한다
 * (frontend.md §4.3 — 웹/모바일 공용 패턴). 라우트 그룹: `(app)`(인증 필요),
 * `(auth)`(비인증), `shared`(익명 공유 뷰).
 */
export default function RootLayout() {
  useEffect(() => {
    void loadDisplayPreferences();
  }, []);
  const palette = usePalette();
  const [fontsLoaded, fontError] = useFonts({
    [fontFamily + '-Regular']: require('pretendard/dist/public/static/Pretendard-Regular.otf'),
    [fontFamily + '-Medium']: require('pretendard/dist/public/static/Pretendard-Medium.otf'),
    [fontFamily + '-SemiBold']: require('pretendard/dist/public/static/Pretendard-SemiBold.otf'),
    [fontFamily + '-Bold']: require('pretendard/dist/public/static/Pretendard-Bold.otf'),
  });
  const [fontTimedOut, setFontTimedOut] = useState(false);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
      }),
  );

  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const timer = setTimeout(() => setFontTimedOut(true), FONT_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    if (fontError) console.error('[boot] 글꼴 로딩 실패 — 시스템 글꼴로 계속', fontError);
  }, [fontError]);

  if (!fontsLoaded && !fontError && !fontTimedOut) {
    // null 대신 보이는 부팅 화면 — 멈춰도 "흰 화면"과 구별된다.
    return (
      <View style={[bootStyles.center, { backgroundColor: palette.canvas }]} testID="boot-loading">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <PushLifecycle />
          <AlertHost />
          <StatusBar style={palette.dark ? 'light' : 'dark'} />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: palette.canvas },
            }}
          />
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

/**
 * 루트 오류 화면 — Expo Router는 레이아웃이 내보낸 `ErrorBoundary`로 그 아래 렌더 오류를 잡는다.
 * 없으면 release 빌드에서 렌더 오류가 흰 화면이나 즉시 종료로만 보인다. 원인을 화면에 남기도록
 * 메시지·API 주소를 보여 준다. NativeWind·커스텀 글꼴에 기대지 않는다(그쪽이 원인일 수도 있으므로).
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  // 던져진 값이 Error가 아닐 수 있다(null·문자열) — 오류 화면 자체가 다시 깨지지 않게 정규화한다.
  const unknownError: unknown = error;
  const e = unknownError instanceof Error ? unknownError : new Error(String(unknownError));
  // 원시 스택은 개발·preview 빌드에서만 보인다(운영 빌드는 메시지·API 주소·다시 시도만).
  const showStack = __DEV__ || mobileConfig.buildProfile !== 'production';

  useEffect(() => {
    console.error('[boot] 화면 렌더 오류', unknownError);
  }, [unknownError]);

  return (
    <ScrollView contentContainerStyle={bootStyles.errorBody} testID="root-error-boundary">
      <Text style={bootStyles.errorTitle}>앱을 여는 중 오류가 났습니다</Text>
      <Text style={bootStyles.errorText} selectable>
        {e.name}: {e.message}
      </Text>
      {showStack && e.stack ? (
        <Text style={bootStyles.errorStack} selectable numberOfLines={12}>
          {e.stack}
        </Text>
      ) : null}
      <Text style={bootStyles.errorMeta} selectable>
        API {mobileConfig.apiBaseUrl}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        style={bootStyles.retryButton}
      >
        <Text style={bootStyles.retryText}>다시 시도</Text>
      </Pressable>
    </ScrollView>
  );
}

const bootStyles = {
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.canvas,
  },
  errorBody: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 12,
    backgroundColor: colors.canvas,
  },
  errorTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  errorText: { fontSize: 14, color: colors['error-text'] },
  errorStack: { fontSize: 11, color: colors.ink, opacity: 0.7 },
  errorMeta: { fontSize: 12, color: colors.ink, opacity: 0.7 },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  retryText: { color: colors['on-primary'], fontWeight: '600' },
} as const;
