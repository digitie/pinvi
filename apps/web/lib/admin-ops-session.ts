import {
  createOpsSessionEvents,
  opsCapabilitiesKey,
  type OpsCapabilities,
} from '@kor-travel/ui/ops';
import type { QueryClient } from '@tanstack/react-query';

export const adminOpsSession = createOpsSessionEvents('pinvi.admin.logout');

export function adminOpsScope(session: string, grants: OpsCapabilities | undefined) {
  return JSON.stringify([session, opsCapabilitiesKey(grants)]);
}

export async function requestAdminLogout() {
  const response = await fetch('/api/auth/logout', {
    method: 'POST',
    cache: 'no-store',
    credentials: 'same-origin',
  });
  if (!response.ok) throw new Error(`로그아웃 실패(HTTP ${response.status})`);
}

export function finishAdminLogout(cache: QueryClient) {
  adminOpsSession.logout();
  cache.clear();
}
