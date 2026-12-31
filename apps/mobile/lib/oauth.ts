import { rememberPayload, signInAndroidGoogle } from '@pinvi/mobile-login';
import * as WebBrowser from 'expo-web-browser';
import type { MobileAuthResult } from '@pinvi/api-client';
import { ApiError } from '@pinvi/api-client';
import { Platform } from 'react-native';
import { androidGoogleBridge } from './androidGoogle';
import { api } from './api';

/**
 * 모바일 Google OAuth — 브라우저로 진행하는 경우의 딥링크 1회용 code 흐름(백엔드 ADR-032/OAuth).
 *
 * 1) `/mobile/auth/oauth/google/start`로 authorize URL을 받고
 * 2) `WebBrowser.openAuthSessionAsync(url, 'pinvi://oauth')`로 인증 →
 *    백엔드 callback이 `pinvi://oauth?code=`(또는 `?error=`)로 리다이렉트하면 그 URL을 받는다.
 * 3) code를 `/mobile/auth/oauth/exchange`로 토큰과 교환한다.
 */
const REDIRECT_URL = 'pinvi://oauth';

export class OAuthCancelledError extends Error {
  constructor() {
    super('oauth-cancelled');
    this.name = 'OAuthCancelledError';
  }
}

export class OAuthProviderError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'OAuthProviderError';
  }
}

/**
 * `rememberMe`("로그인 유지")는 start 요청에만 싣는다 — 서버가 login state → 교환 코드로 옮겨 교환 시점
 * 세션 수명(365일)을 정한다. 딥링크·교환 요청에는 싣지 않는다.
 */
export async function loginWithGoogle(
  options: { rememberMe?: boolean } = {},
): Promise<MobileAuthResult> {
  const payload = rememberPayload(options.rememberMe === true);
  try {
    if (Platform.OS === 'android') {
      const session = await nativeGoogleLogin(payload);
      if (session) return session;
    }
    return await browserGoogleLogin(payload);
  } catch (err) {
    if (err instanceof ApiError) throw new OAuthProviderError(err.code);
    throw err;
  }
}

async function nativeGoogleLogin(payload: {
  remember_me: boolean;
}): Promise<MobileAuthResult | null> {
  const [bridge, { client_id, nonce }] = await Promise.all([
    androidGoogleBridge(),
    api.mobileAuth.nativeGoogleStart(payload),
  ]);
  let idToken: string;
  try {
    idToken = await signInAndroidGoogle({ clientId: client_id, nonce, bridge });
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? err.code : undefined;
    if (code === 'UNAVAILABLE') return null;
    if (code === 'CANCELLED') throw new OAuthCancelledError();
    throw new OAuthProviderError('FAILED');
  }
  return api.mobileAuth.nativeGoogleExchange(nonce, idToken);
}

async function browserGoogleLogin(payload: { remember_me: boolean }): Promise<MobileAuthResult> {
  const { authorize_url } = await api.mobileAuth.oauthGoogleStart(payload);

  const result = await WebBrowser.openAuthSessionAsync(authorize_url, REDIRECT_URL);
  if (result.type !== 'success' || !result.url) {
    // 'cancel' | 'dismiss' — 사용자가 닫음.
    throw new OAuthCancelledError();
  }

  const params = new URL(result.url).searchParams;
  const error = params.get('error');
  if (error) {
    throw new OAuthProviderError(error);
  }
  const code = params.get('code');
  if (!code) {
    throw new OAuthProviderError('OAUTH_CALLBACK_INVALID');
  }

  return api.mobileAuth.oauthExchange(code);
}
