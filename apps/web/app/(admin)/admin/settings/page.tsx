'use client';

import {
  AdminPasswordSection,
  SettingsWorkspace,
  useAdminSettingsSession,
} from '@kor-travel/ui/settings';
import { AdminAccountsSection } from '@kor-travel/ui/settings-accounts';
import { AdminPage } from '@/components/admin/AdminPage';
import {
  ADMIN_ROLE_OPTIONS,
  parsePinviAdminIdentity,
  useAdminIdentity,
} from '@/lib/admin-identity';
import { adminOpsSession } from '@/lib/admin-ops-session';

/** 관리자 계정은 `admin`만 관리하고, 다른 권한은 자기 비밀번호만 바꾼다. */
export default function AdminSettingsAccountsPage() {
  const { query, identity } = useAdminIdentity();
  const session = useAdminSettingsSession({
    actor: identity?.username,
    roles: parsePinviAdminIdentity(query.data),
    loading: query.isFetching,
    failed: query.isError,
    refetch: query.refetch,
    subscribe: adminOpsSession.subscribe,
  });
  return (
    <AdminPage title="설정" description="관리자 계정과 비밀번호">
      <SettingsWorkspace
        sections={
          session.account?.isAdmin
            ? { accounts: <AdminAccountsSection session={session} roles={ADMIN_ROLE_OPTIONS} /> }
            : { credentials: <AdminPasswordSection sessionKey={session.sessionKey} /> }
        }
      />
    </AdminPage>
  );
}
