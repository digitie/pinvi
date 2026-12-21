import { createOpsSessionEvents, opsCapabilitiesKey, type OpsCapabilities } from '@kor-travel/ui/ops';
import { authApi, type ApiClient } from '@pinvi/api-client';
import type { QueryClient } from '@tanstack/react-query';

export const adminOpsSession = createOpsSessionEvents('pinvi.admin.logout');

export function adminOpsScope(session: string, grants: OpsCapabilities | undefined) {
  return JSON.stringify([session, opsCapabilitiesKey(grants)]);
}

export function finishAdminLogout(cache: QueryClient) {
  adminOpsSession.logout();
  cache.clear();
}

// 로그인 응답을 신뢰할 수 없으면 서버 정리에 실패해도 이 탭의 이전 권한은 폐기한다.
export async function rejectAdminSession(client: ApiClient, cache: QueryClient) {
  try {
    await authApi(client).logout();
    finishAdminLogout(cache);
  } catch {
    adminOpsSession.invalidate();
    cache.clear();
  }
  return { ok: false, reason: 'forbidden' } as const;
}
