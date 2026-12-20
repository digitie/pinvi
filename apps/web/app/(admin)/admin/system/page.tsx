'use client';

import { ApiCheckList, SettingsSection } from '@kor-travel/ui/settings';
import { z } from 'zod';
import { canReadOps, useAdminIdentity } from '@/lib/admin-identity';
import { apiClient } from '@/lib/api';
import { AdminPage, Section } from '@/components/admin/AdminPage';
import { DependencyHealth, SystemResources } from '@/components/admin/OpsSystemPanels';

// 공용 운영 콘솔 화면(common ops-console-parity §2.5): 의존 API·Docker 수집 상태는 `{ops}/dependencies` +
// `DependencyHealthList`, 컨테이너 표는 `{ops}/resources`(Prometheus 표본 + Docker 메타데이터) + `ResourceBoard`.
export default function AdminSystemPage() {
  const { identity, roles } = useAdminIdentity(apiClient);
  return (
    <AdminPage title="시스템 상태" description="의존 API·Docker 수집 상태와 컨테이너 자원">
      {identity && canReadOps(roles) && (
        <SettingsSection title="연결 점검">
          <ApiCheckList
            sessionKey={JSON.stringify([identity.user_id, roles.roles])}
            checks={[{ id: 'database', label: 'Pinvi 데이터베이스' }]}
            run={(id, signal) =>
              apiClient.request('/admin/api-checks/' + id, {
                method: 'POST',
                signal,
                schema: z.object({
                  id: z.string(),
                  status: z.enum(['ok', 'failed', 'timeout', 'unconfigured']),
                  elapsed_ms: z.number(),
                }),
              })
            }
          />
        </SettingsSection>
      )}
      <Section title="의존 API">
        <DependencyHealth />
      </Section>
      <Section title="컨테이너·자원">
        <SystemResources />
      </Section>
    </AdminPage>
  );
}
