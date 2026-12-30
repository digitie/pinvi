import type { AndroidGoogleBridge } from '@kor-travel/ui/login-client';
import { Platform } from 'react-native';

export async function androidGoogleBridge(): Promise<AndroidGoogleBridge | null> {
  if (Platform.OS !== 'android') return null;
  const { requireOptionalNativeModule } = await import('expo-modules-core');
  return requireOptionalNativeModule<AndroidGoogleBridge>('KTGoogleSignIn');
}

export async function clearAndroidGoogle(): Promise<void> {
  try {
    const bridge = await androidGoogleBridge();
    await bridge?.clear();
  } catch {
    // 계정 선택기 초기화 실패와 무관하게 PinVi 로그아웃을 완료한다.
  }
}
