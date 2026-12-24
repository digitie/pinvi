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
        {/* 볼 수 없는 계정이 조회하면 404가 로그인 재확인을 부르고 화면을 되풀이해 다시 그린다. */}
        {canReadOps(roles) ? (
          <>
            <SettingsSection title="의존 API">
              <DependencyHealth />
            </SettingsSection>
            <SettingsSection title="컨테이너·자원">
              <SystemResources />
            </SettingsSection>
          </>
        ) : (
          <p role="status" className="text-sm text-muted">
            의존 API와 컨테이너 상태를 볼 권한이 없습니다.
          </p>
        )}
      </SettingsWorkspace>
    </AdminPage>
  );
}
