import {
  createOpsSessionEvents,
  opsCapabilitiesKey,
  type OpsCapabilities,
} from '@kor-travel/ui/ops';
import type { QueryClient } from '@tanstack/react-query';

const events = createOpsSessionEvents('pinvi.admin.logout');
let denying = false;

export const adminOpsSession = {
  ...events,
  /** API가 권한을 거부했다. 로그아웃 알림과 달리 화면을 자동으로 다시 열지 않는다. */
  invalidate() {
    denying = true;
    try {
      // 구독자는 이 호출 안에서 동기로 실행된다.
      events.invalidate();
    } finally {
      denying = false;
    }
  },
  /** 구독 콜백 안에서만 쓴다. 지금 알림이 API 거부면 true, 로그아웃이면 false. */
  isDenial: () => denying,
};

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
