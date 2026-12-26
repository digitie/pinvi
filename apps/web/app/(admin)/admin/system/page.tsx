'use client';

import { ApiCheckSection, SettingsSection, SettingsWorkspace } from '@kor-travel/ui/settings';
import { useEffect, useState } from 'react';
import { adminOpsSession } from '@/lib/admin-ops-session';
import { BarChart3 } from 'lucide-react';
import { z } from 'zod';
import { canReadOps, useAdminIdentity } from '@/lib/admin-identity';
import { apiClient } from '@/lib/admin-api';
import { AdminPage } from '@/components/admin/AdminPage';
import { DependencyHealth, SystemResources } from '@/components/admin/OpsSystemPanels';

// 공용 운영 콘솔 화면(common ops-console-parity §2.5): 의존 API·Docker 수집 상태는 `{ops}/dependencies` +
// `DependencyHealthList`, 컨테이너 표는 `{ops}/resources`(Prometheus 표본 + Docker 메타데이터) + `ResourceBoard`.
export default function AdminSystemPage() {
  const { query, identity, roles } = useAdminIdentity();
  const [epoch, setEpoch] = useState(0);
  // 같은 계정으로 복귀해도 무효화 전 점검 결과와 요청은 이어받지 않는다.
  useEffect(() => adminOpsSession.subscribe(() => setEpoch((value) => value + 1)), []);
  const sessionKey =
    query.isSuccess && identity?.user_id && canReadOps(roles)
      ? JSON.stringify([identity.user_id, roles.roles, epoch])
      : null;
  return (
    <AdminPage
      title="시스템 상태"
      description="의존 API·Docker 수집 상태와 컨테이너 자원"
      actions={
        // Grafana를 끼워 넣는 주소에만 CSP `frame-src`가 붙으므로 문서를 새로 연다.
        // react-doctor-disable-next-line react-doctor/nextjs-no-a-element
        <a
          href="/admin/grafana"
          className="inline-flex h-11 items-center gap-2 rounded-sm border border-hairline bg-canvas px-3 text-sm font-semibold text-ink hover:bg-surface-soft"
        >
          <BarChart3 className="h-4 w-4" aria-hidden="true" />
          Grafana 열기
        </a>
      }
    >
      <SettingsWorkspace
        sections={{
          checks: sessionKey ? (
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
          ) : null,
        }}
      >
        <SettingsSection title="의존 API">
          <DependencyHealth />
        </SettingsSection>
        <SettingsSection title="컨테이너·자원">
          <SystemResources />
        </SettingsSection>
      </SettingsWorkspace>
    </AdminPage>
  );
}
