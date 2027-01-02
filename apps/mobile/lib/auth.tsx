import { disconnect } from './devicePush';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { forgetSeen } from './lastSeen';
import { readPendingInvite, savePendingInvite } from './pendingInvite';
import type { InviteLink } from './invites';
import type { AuthUser } from '@pinvi/schemas';
import { ApiError, type MobileAuthResult } from '@pinvi/api-client';
import { api, endSession, getSessionRevision, persistSession, setUnauthorizedHandler } from './api';
import { getAccessToken } from './tokens';
import { clearCachedUser, getCachedUser, saveCachedUser } from './user-cache';
import { useAuthStore } from './stores';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';
/** 로그인 자격 — 공용 `LoginRequestSchema`(api-client 바인딩)에서 유도. */
type LoginRequest = Parameters<typeof api.mobileAuth.login>[0];

interface AuthContextValue {
  user: AuthUser | null;
  pendingInvite: InviteLink | null;
  setPendingInvite: (link: InviteLink | null) => Promise<void>;
  status: AuthStatus;
  /** 네트워크 실패로 캐시 프로필로 부팅했을 때 true(저장된 정보로 표시 중). */
  offline: boolean;
  login: (credentials: LoginRequest) => Promise<void>;
  /** verify-email 등으로 받은 토큰 응답으로 세션을 확정한다. */
  adoptSession: (result: MobileAuthResult) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * 확정 인증 실패 판별 — 401 ApiError만 true.
 * me()가 401을 던질 때 api.ts `refreshingFetcher`는 이미 refresh 1회를 시도해
 * 실패한 상태이므로, 여기 도달한 401은 확정 인증 실패다. 네트워크/일시 오류는
 * 비-ApiError(RN `TypeError`) 또는 status >= 500이며 세션을 지우면 안 된다(#202).
 */
function isAuthFailure(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

// 네이티브 저장소가 응답하지 않아도 시작 화면에 갇히지 않는다.
// 읽기만 제한한다. 늦은 응답이 로그인이나 초대 상태를 다시 바꾸지 않는다.
async function readAtStartup<T>(read: () => Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 4000);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 로그인한 사람. 화면만 새로 만들어지면 읽은 자료(`queryClient`)와 함께 남아 다시 묻지 않는다. */
const signedIn = new WeakMap<QueryClient, AuthUser>();

/**
 * 모바일 인증 컨텍스트 — SecureStore 토큰 + `/mobile/auth/*` + `createAuthStore`.
 * 부팅 시 저장된 access 토큰으로 `/auth/me`를 시도한다(refresh 1회는 api.ts
 * `refreshingFetcher`가 투명 처리). 확정 401만 세션 정리, 네트워크/일시 오류는
 * 토큰을 보존하고 캐시 프로필로 부팅한다(#202).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [pendingInvite, setInvite] = useState<InviteLink | null>(null);
  const setPendingInvite = useCallback(async (link: InviteLink | null) => {
    setInvite(link);
    await savePendingInvite(link);
  }, []);
  const [user, setUser] = useState(() => signedIn.get(queryClient) ?? null);
  const [status, setStatus] = useState<AuthStatus>(user ? 'authenticated' : 'loading');
  const [offline, setOffline] = useState(false);
  const setStoreAuth = useAuthStore((s) => s.setAuth);
  const clearStoreAuth = useAuthStore((s) => s.clear);
  const applyUser = useCallback(
    (next: AuthUser) => {
      signedIn.set(queryClient, next);
      setUser(next);
      setStatus('authenticated');
      setOffline(false);
      setStoreAuth(next.user_id);
      // 오프라인 부팅 복구용으로 최신 프로필을 캐시한다(#202).
      void saveCachedUser(next);
    },
    [queryClient, setStoreAuth],
  );

  const clearSession = useCallback(() => {
    // useState setter는 identity가 안정적이라 ref 없이 직접 써도 stale-closure가 없다.
    signedIn.delete(queryClient);
    queryClient.clear();
    forgetSeen();
    setUser(null);
    setStatus('unauthenticated');
    setOffline(false);
    clearStoreAuth();
    // 확정 인증 실패 경로만 여기 도달 → 캐시도 비운다.
    void clearCachedUser();
  }, [clearStoreAuth, queryClient]);

  // 401(refresh까지 실패) 시 전역 핸들러 → 세션 정리.
  useEffect(() => {
    const expired = () => clearSession();
    setUnauthorizedHandler(expired);
    return () => setUnauthorizedHandler(null, expired);
  }, [clearSession]);

  // 부팅 복구.
  useEffect(() => {
    let active = true;
    const revision = getSessionRevision();
    void (async () => {
      try {
        const saved = await readAtStartup(readPendingInvite);
        if (!active) return;
        if (revision !== getSessionRevision()) return;
        setInvite(saved);
        // 화면만 새로 만들어졌다. 로그인이 끝난 것은 평소 요청이 받는 401로 안다.
        if (signedIn.has(queryClient)) return;
        // 토큰을 읽지 못한 상태에서는 캐시만으로 로그인하지 않는다.
        const token = await readAtStartup(getAccessToken);
        if (!active) return;
        if (revision !== getSessionRevision()) return;
        if (!token) {
          forgetSeen();
          if (active) setStatus('unauthenticated');
          return;
        }
        // me()가 401을 만나면 api.ts refreshingFetcher가 refresh 1회를 투명하게
        // 시도한다. 여기 도달한 401(ApiError)은 refresh까지 실패한 확정 인증 실패.
        const me = await api.auth.me();
        if (active && revision === getSessionRevision()) applyUser(me);
      } catch (err) {
        if (!active) return;
        if (revision !== getSessionRevision()) return;
        if (isAuthFailure(err)) {
          // 확정 인증 실패 → 토큰/캐시 정리.
          clearSession();
          return;
        }
        // 네트워크/일시 오류 → 토큰을 지우지 않는다. 캐시 프로필로 부팅.
        const cached = await readAtStartup(getCachedUser);
        if (!active) return;
        if (revision !== getSessionRevision()) return;
        if (cached) {
          applyUser(cached);
          // 저장된 정보로 연 것은 서버가 확인하지 않았다. 화면이 새로 만들어지면 다시 묻는다.
          signedIn.delete(queryClient);
          setOffline(true);
        } else {
          // 캐시가 없어 앱을 띄울 순 없지만, 토큰은 보존해 이후 재시도로 복구한다.
          setStatus('unauthenticated');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [applyUser, clearSession, queryClient]);

  const adoptSession = useCallback(
    async (result: MobileAuthResult) => {
      if (user?.user_id !== result.user.user_id) {
        const start = getSessionRevision();
        if (user) await disconnect(user.user_id);
        if (start !== getSessionRevision()) return;
        // 로그인이 끝난 뒤 늦게 온 답이 남았을 수 있어 처음 로그인할 때도 비운다.
        queryClient.clear();
        forgetSeen();
      }
      const revision = await persistSession(result);
      if (revision === getSessionRevision()) applyUser(result.user);
    },
    [applyUser, user, queryClient],
  );

  const login = useCallback(
    async (credentials: LoginRequest) => {
      const revision = getSessionRevision();
      const result = await api.mobileAuth.login(credentials);
      if (revision !== getSessionRevision()) return;
      await adoptSession(result);
    },
    [adoptSession],
  );

  const logout = useCallback(async () => {
    const start = getSessionRevision();
    if (user) await disconnect(user.user_id);
    if (start !== getSessionRevision()) return;
    const revision = await endSession();
    if (revision === getSessionRevision()) clearSession();
  }, [clearSession, user]);

  const refreshUser = useCallback(async () => {
    const revision = getSessionRevision();
    try {
      const me = await api.auth.me();
      if (revision === getSessionRevision()) applyUser(me);
    } catch {
      if (revision === getSessionRevision()) clearSession();
    }
  }, [applyUser, clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      pendingInvite,
      setPendingInvite,
      user,
      status,
      offline,
      login,
      adoptSession,
      logout,
      refreshUser,
    }),
    [
      pendingInvite,
      setPendingInvite,
      user,
      status,
      offline,
      login,
      adoptSession,
      logout,
      refreshUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within <AuthProvider>');
  }
  return ctx;
}
