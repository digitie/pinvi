'use client';

import { ApiCheckSection } from '@kor-travel/ui/settings';
import { useEffect, useState } from 'react';
import { adminOpsSession } from '@/lib/admin-ops-session';
import { z } from 'zod';
import { canReadOps, useAdminIdentity } from '@/lib/admin-identity';
import { apiClient } from '@/lib/api';
import { AdminPage, Section } from '@/components/admin/AdminPage';
import { DependencyHealth, SystemResources } from '@/components/admin/OpsSystemPanels';

// 공용 운영 콘솔 화면(common ops-console-parity §2.5): 의존 API·Docker 수집 상태는 `{ops}/dependencies` +
// `DependencyHealthList`, 컨테이너 표는 `{ops}/resources`(Prometheus 표본 + Docker 메타데이터) + `ResourceBoard`.
export default function AdminSystemPage() {
  const { query, identity, roles } = useAdminIdentity(apiClient);
  const [epoch, setEpoch] = useState(0);
  // 같은 계정으로 복귀해도 무효화 전 점검 결과와 요청은 이어받지 않는다.
  useEffect(() => adminOpsSession.subscribe(() => setEpoch((value) => value + 1)), []);
  const sessionKey =
    query.isSuccess && identity?.user_id && canReadOps(roles)
      ? JSON.stringify([identity.user_id, roles.roles, epoch])
      : null;
  return (
    <AdminPage title="시스템 상태" description="의존 API·Docker 수집 상태와 컨테이너 자원">
      <ApiCheckSection
        sessionKey={sessionKey}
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
      <Section title="의존 API">
        <DependencyHealth />
      </Section>
      <Section title="컨테이너·자원">
        <SystemResources />
      </Section>
    </AdminPage>
  );
}
