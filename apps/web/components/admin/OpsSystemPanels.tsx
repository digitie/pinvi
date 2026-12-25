'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import {
  DependencyHealthList,
  OpsStatusPanels,
  ResourceBoard,
  opsResourcesSchema,
  type OpsDependencyStatus,
  type OpsStatusPanelList,
} from '@kor-travel/ui/ops';
import { useQuery } from '@tanstack/react-query';
import { useId, type ReactNode } from 'react';
import { z } from 'zod';
import { Button } from '@/components/admin/ui/button';
import { opsList } from '@/lib/admin-ops-pipeline';
import { canReadOps, useAdminIdentity } from '@/lib/admin-identity';
import { readOps } from '@/lib/admin-ops';

// 공용 `{ops}` 읽기(common ops-console-parity §2.5): 의존 서비스(`/dependencies`), 앱 상태 패널(`/panels`),
// 자원 + Docker 메타데이터(`/resources` — common 1.6 `opsResourcesSchema`가 Docker 필드를 보존하고 `ResourceBoard`가
// Prometheus 불가여도 Docker 컨테이너 목록을 보인다). 옛 `/admin/system/*`·ETL 요약 카드를 대신한다.

const text = z.string().nullish();
const dependencySchema = z.object({
  items: z.array(
    z.object({
      name: z.string(),
      status: z.enum(['ok', 'stale', 'unavailable']),
      checked_at: z.string(),
      reason: text,
      label: text,
      latency_ms: z.number().nullish(),
      detail: text,
    }),
  ),
}) satisfies z.ZodType<{ items: OpsDependencyStatus[] }>;
const panelsSchema = opsList<OpsStatusPanelList>('items');
function useOpsRead<T>(path: string, schema: z.ZodType<T>) {
  const scope = useId();
  return useQuery({
    queryKey: ['admin', 'ops', 'read', path, scope],
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => readOps(path, schema, { signal }),
  });
}

/** 볼 권한이 없는 계정은 거부될 조회를 부르지 않고 안내만 본다. */
function OpsReadOnly({ children }: { children: ReactNode }) {
  const { roles } = useAdminIdentity({ enabled: false });
  return canReadOps(roles) ? (
    children
  ) : (
    <p role="status" className="text-sm text-muted">
      이 상태를 볼 권한이 없습니다.
    </p>
  );
}

export function DependencyHealth() {
  return (
    <OpsReadOnly>
      <DependencyHealthContent />
    </OpsReadOnly>
  );
}

export function SystemResources() {
  return (
    <OpsReadOnly>
      <SystemResourcesContent />
    </OpsReadOnly>
  );
}

function DependencyHealthContent() {
  const query = useOpsRead('/dependencies', dependencySchema);
  if (query.isError)
    return (
      <p role="alert" className="text-sm text-error-text">
        <ErrorText>
          {adminErrorText(query.error, '의존 서비스 상태를 불러오지 못했습니다.')}
        </ErrorText>{' '}
        <Button variant="outline" onClick={() => void query.refetch()}>
          다시 시도
        </Button>
      </p>
    );
  if (!query.data) return <p role="status">의존 서비스 상태를 확인하는 중입니다.</p>;
  return (
    <div data-testid="admin-system-dependencies">
      <DependencyHealthList items={query.data.data.items} />
    </div>
  );
}

export function PinviStatusPanels() {
  const query = useOpsRead('/panels', panelsSchema);
  return (
    <div data-testid="admin-etl-status-panels">
      <OpsStatusPanels
        items={query.data?.data.items ?? null}
        meta={query.data?.meta}
        loading={query.isPending}
        error={
          query.isError ? adminErrorText(query.error, '운영 요약을 불러오지 못했습니다.') : null
        }
        onRetry={() => void query.refetch()}
      />
    </div>
  );
}

function SystemResourcesContent() {
  const query = useOpsRead('/resources', opsResourcesSchema);
  return (
    <div data-testid="admin-system-resources">
      <ResourceBoard
        data={query.data?.data ?? null}
        meta={query.data?.meta}
        loading={query.isPending}
        error={
          query.isError ? adminErrorText(query.error, '자원 상태를 불러오지 못했습니다.') : null
        }
        onRetry={() => void query.refetch()}
      />
    </div>
  );
}
