import { ApiClient } from '@pinvi/api-client';

/**
 * 관리 화면의 API 인스턴스. 관리 API는 같은 출처의 웹 서버를 거쳐 부른다(`docs/architecture/admin-login.md` §2).
 * 관리자 세션에는 갱신 API가 없다.
 */
export const ADMIN_API_BASE = '/api/admin-proxy';

/** 관리자 세션이 끝나면 하던 화면을 `next`에 담아 관리자 로그인으로 보낸다. */
export function redirectToAdminLogin(): void {
  const next = window.location.pathname + window.location.search;
  // 끝난 세션의 상태와 캐시도 버리도록 문서를 다시 읽는다.
  const login = new URL('/admin/login?next=' + encodeURIComponent(next), window.location.origin);
  window.location.href = login.href;
}

export const apiClient = new ApiClient({
  baseUrl: ADMIN_API_BASE,
  cookieSessionRefresh: false,
  onUnauthorized: redirectToAdminLogin,
});
