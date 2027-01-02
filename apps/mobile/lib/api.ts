import {
  ApiClient,
  authApi,
  mobileAuthApi,
  myCarApi,
  noticePlanApi,
  poiApi,
  telegramApi,
  tripApi,
  userApi,
  MobileAuthResponseSchema,
  type MobileAuthResult,
} from '@pinvi/api-client';
import { clearAndroidGoogle } from './androidGoogle';
import { mobileConfig } from './config';
import { clearTokens, getAccessToken, getRefreshToken, setTokens } from './tokens';

/**
 * 모바일 ApiClient. 웹은 httpOnly cookie를 쓰지만(ADR-032), 모바일은
 * SecureStore에 보관한 access token을 Authorization 헤더로 붙인다(frontend.md §4.2).
 *
 * 추가로, access 토큰 만료(401) 시 저장된 refresh 토큰으로 한 번 회전 재발급한 뒤
 * 같은 요청을 자동 재시도한다(expo-implementation-plan §3, 웹 cookie 자동 갱신 대응).
 * endpoint 함수/응답 파싱은 @pinvi/api-client 공용.
 */

// RN의 쿠키 저장소와 웹 세션을 분리한다. 비밀번호 변경 응답의 Set-Cookie도 받지 않는다.
const fetchWithoutCookies: typeof fetch = (input, init) =>
  fetch(input, { ...init, credentials: 'omit' });

let onUnauthorized: (() => void) | null = null;

/**
 * AuthProvider가 401(refresh 실패) 시 로그아웃/리다이렉트 핸들러를 등록한다.
 * 지울 때는 `own`을 넘긴다. 화면이 새로 만들어진 뒤 늦게 내려가는 옛 화면이 새 핸들러를 지우지 않는다.
 */
export function setUnauthorizedHandler(
  handler: (() => void) | null,
  own: (() => void) | null = onUnauthorized,
): void {
  if (own === onUnauthorized) onUnauthorized = handler;
}

// 동시 요청이 401을 동시에 만나도 refresh는 한 번만 — 진행 중 promise를 공유한다.
let refreshInFlight: Promise<boolean> | null = null;
let sessionRevision = 0;
let tokenWrites = Promise.resolve();

// 로그인, 회전, 삭제가 겹쳐도 SecureStore에는 요청 순서대로 기록한다.
function writeSession(write: () => Promise<void>) {
  const pending = tokenWrites.then(write);
  tokenWrites = pending.catch(() => undefined);
  return pending;
}

// 응답 헤더 이후 본문 해석이나 저장소 접근 중에도 계정이 바뀔 수 있다.
export function getSessionRevision() {
  return sessionRevision;
}

function advanceSession() {
  sessionRevision += 1;
  refreshInFlight = null;
  return sessionRevision;
}

function requireSameSession(revision: number) {
  if (revision !== sessionRevision) throw new Error('로그인 세션이 변경되었습니다.');
}

/** 저장된 refresh 토큰으로 새 토큰을 발급받아 SecureStore에 저장한다. 성공 시 true. */
export async function refreshSession(): Promise<boolean> {
  if (refreshInFlight) {
    return refreshInFlight;
  }
  const revision = sessionRevision;
  const pending = (async () => {
    const refresh = await getRefreshToken();
    if (!refresh || revision !== sessionRevision) {
      return false;
    }
    // 갱신은 공용 요청의 신호를 받지 않는 별도 호출이다. 한 번 멈춘 갱신이
    // 이후 모든 401 요청을 영구 대기시키지 않도록 본문까지 시간을 제한한다.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      // 래핑 fetcher를 거치지 않도록 전역 fetch를 직접 쓴다(401 재귀 방지).
      const res = await fetchWithoutCookies(`${mobileConfig.apiBaseUrl}/mobile/auth/refresh`, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refresh }),
      });
      if (!res.ok) {
        return false;
      }
      const json: unknown = await res.json();
      clearTimeout(timeout);
      const parsed = MobileAuthResponseSchema.safeParse((json as { data?: unknown }).data ?? json);
      if (!parsed.success) {
        return false;
      }
      if (revision !== sessionRevision) return false;
      await writeSession(() => setTokens(parsed.data.access_token, parsed.data.refresh_token));
      return true;
    } catch (error) {
      // 시간 초과를 인증 거부로 오인해 저장된 세션을 지우지 않는다.
      if (controller.signal.aborted) throw error;
      return false;
    } finally {
      clearTimeout(timeout);
    }
  })();
  refreshInFlight = pending;
  try {
    return await pending;
  } finally {
    if (refreshInFlight === pending) refreshInFlight = null;
  }
}

// 401을 만나면 refresh 후 1회 재시도하는 fetch 래퍼.
const refreshingFetcher: typeof fetch = async (input, init) => {
  const revision = sessionRevision;
  const res = await fetchWithoutCookies(input, init);
  requireSameSession(revision);
  if (res.status !== 401) {
    return res;
  }
  const refreshed = await refreshSession();
  requireSameSession(revision);
  if (!refreshed) {
    return res; // 원래 401 그대로 — 모바일 클라이언트가 세션을 확인한 뒤 처리
  }
  const token = await getAccessToken();
  requireSameSession(revision);
  const retryInit: RequestInit = {
    ...init,
    headers: {
      ...(init?.headers as Record<string, string> | undefined),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
  const retry = await fetchWithoutCookies(input, retryInit);
  requireSameSession(revision);
  return retry;
};

// 토큰을 읽는 동안 계정이 바뀌면 이전 요청을 새 계정으로 전송하지 않는다.
async function readSessionAccessToken() {
  const revision = sessionRevision;
  const token = await getAccessToken();
  requireSameSession(revision);
  return token;
}

export const apiClient = new ApiClient({
  // 모바일 네트워크는 웹보다 느리고 401 → refresh → 재시도가 같은 예산 안에서 일어난다.
  // 웹 기본(30초)을 그대로 상속하면 정상 요청이 잘릴 수 있어 명시적으로 60초를 준다(T-316).
  timeoutMs: 60_000,
  baseUrl: mobileConfig.apiBaseUrl,
  getAuthToken: readSessionAccessToken,
  cookieSessionRefresh: false,
  fetcher: async (input, init) => {
    const revision = sessionRevision;
    const response = await refreshingFetcher(input, init);
    requireSameSession(revision);
    if (response.status === 401) onUnauthorized?.();
    return response;
  },
});

// 공유 링크는 로그인 중에도 공유 토큰만 사용한다. 공유 요청의 401은 계정 세션과 무관하다.
export const sharedApiClient = new ApiClient({
  baseUrl: mobileConfig.apiBaseUrl,
  timeoutMs: 60_000,
  cookieSessionRefresh: false,
  fetcher: fetchWithoutCookies,
});

/** baseUrl/토큰 어댑터가 묶인 도메인 API — 화면은 이걸 그대로 호출한다. */
export const api = {
  auth: authApi(apiClient),
  mobileAuth: mobileAuthApi(apiClient),
  trips: {
    ...tripApi(apiClient),
    getShared: tripApi(sharedApiClient).getShared,
  },
  pois: poiApi(apiClient),
  noticePlans: noticePlanApi(apiClient),
  user: userApi(apiClient),
  telegram: telegramApi(apiClient),
  car: myCarApi(apiClient),
};

/** 로그인/verify 성공 응답의 토큰을 SecureStore에 저장한다. */
export async function persistSession(result: MobileAuthResult): Promise<number> {
  const revision = advanceSession();
  await writeSession(() => setTokens(result.access_token, result.refresh_token));
  return revision;
}

/** 로그아웃 — 서버 세션 폐기 시도 후 로컬 토큰 제거(실패해도 로컬은 비운다). */
export async function endSession(): Promise<number | null> {
  const revision = sessionRevision;
  const refresh = await getRefreshToken().catch(() => null);
  if (revision !== sessionRevision) return null;
  if (refresh) {
    try {
      await api.mobileAuth.logout(refresh);
    } catch {
      // 네트워크 실패여도 로컬 토큰은 제거한다.
    }
  }
  if (revision !== sessionRevision) return null;
  const cleared = advanceSession();
  await writeSession(clearTokens);
  await clearAndroidGoogle();
  return cleared;
}

// RN Web Image does not forward native source headers. Read protected images through
// the same session refresh path and give Image only the resulting local data URI.
export async function readManagedPhoto(path: string, signal: AbortSignal): Promise<string> {
  if (!path.startsWith('/api/v1/')) throw new Error('Invalid photo path');
  const base = new URL(mobileConfig.apiBaseUrl);
  const url = new URL(path, base);
  if (url.origin !== base.origin || !url.pathname.startsWith('/api/v1/'))
    throw new Error('Invalid photo URL');
  const token = await readSessionAccessToken();
  if (!token) throw new Error('No session');
  const response = await refreshingFetcher(url.href, {
    signal,
    redirect: 'error',
    headers: { Authorization: 'Bearer ' + token },
  });
  if (!response.ok) throw new Error('Photo unavailable');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
