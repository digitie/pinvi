import type { AdminRolesIssueEvent } from '@kor-travel/ui/admin-identity';
import { API_BASE_URL } from '@/lib/api';

/**
 * 세션 역할 형식 오류 보고 경로(API `POST /auth/me/roles-issues`, `docs/api/auth.md` §3.6). 로그인 cookie와 허용
 * Origin이 있어야 받는다. 결과는 API `/metrics`의 `pinvi_web_admin_roles_issues_total{issue}`다.
 */
export const ADMIN_ROLES_ISSUE_PATH = '/auth/me/roles-issues';

// 같은 문서(페이지 적재)에서는 같은 오류 묶음을 한 번만 보낸다. 화면 이동·StrictMode 재실행·다시 렌더로 늘지 않는다.
const reported = new Set<string>();

function endpoint(): string {
  return API_BASE_URL.replace(/\/+$/, '') + ADMIN_ROLES_ISSUE_PATH;
}

/**
 * 공용 `useAdminRoles`의 `onIssue`(kor-travel-geo #707과 같은 설계). 오류 종류(`issues`)만 보낸다 — 상태·버린 개수·
 * 역할 값·응답 본문·URL은 싣지 않는다. 보내기 실패는 화면 동작을 바꾸지 않는다(콘솔 경고는 공용 parser가 이미 한 번 남긴다).
 *
 * API는 web과 다른 origin이다. beacon은 본문을 `text/plain`으로 보내 CORS 사전 요청 없이 cookie와 함께 나가게 하고
 * (서버는 Origin 허용 목록으로 위조를 막는다), beacon이 없거나 거절되면 같은 `text/plain` 본문을 `fetch(credentials: 'include', keepalive)`로 보낸다.
 * `ApiClient`를 쓰지 않는 이유: 401이면 로그인 화면으로 보내는 처리(`onUnauthorized`)가 관측 실패에 붙으면 안 된다.
 */
export function reportAdminRolesIssue(event: AdminRolesIssueEvent): void {
  if (typeof window === 'undefined' || event.issues.length === 0) return;
  const issues = Array.from(new Set(event.issues)).sort();
  const key = issues.join(',');
  if (reported.has(key)) return;
  reported.add(key);
  const payload = JSON.stringify({ issues });
  const url = endpoint();
  try {
    if (
      typeof navigator.sendBeacon === 'function' &&
      navigator.sendBeacon(url, new Blob([payload], { type: 'text/plain;charset=UTF-8' }))
    ) {
      return;
    }
  } catch {
    // beacon 예외는 아래 fetch로 넘어간다.
  }
  try {
    void fetch(url, {
      method: 'POST',
      body: payload,
      // beacon과 같은 text/plain — CORS 사전 요청 없이 나간다(keepalive + 사전 요청은 일부 브라우저가 거절한다).
      headers: { 'content-type': 'text/plain;charset=UTF-8' },
      keepalive: true,
      credentials: 'include',
    }).catch(() => undefined);
  } catch {
    // 관측 실패가 화면을 깨뜨리지 않는다.
  }
}

/** @internal 시험 전용: 이 문서에서 보낸 기록을 비운다. */
export function resetAdminRolesIssueReportsForTest(): void {
  reported.clear();
}
