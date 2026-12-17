'use client';

import {
  DependencyHealthList,
  OpsStatusPanels,
  ResourceBoard,
  type OpsDependencyStatus,
  type OpsResources,
  type OpsStatusPanelList,
} from '@kor-travel/ui/ops';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { z } from 'zod';
import { ApiError } from '@pinvi/api-client';
import { Button } from '@/components/admin/ui/button';
import { opsList } from '@/lib/admin-ops-pipeline';
import { readOps } from '@/lib/admin-ops';

// 공용 `{ops}` 읽기(common ops-console-parity §2.5): 의존 서비스(`/dependencies`), 앱 상태 패널(`/panels`),
// 자원 + Docker 메타데이터(`/resources`). 옛 `/admin/system/*`·ETL 요약 카드를 대신한다.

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
// 공용 `opsResourcesSchema`는 화면에 쓰지 않는 확장 필드를 버린다 — Docker 메타데이터(`image`·`service`·`status_text`·
// `container_id`, parity G9)를 그대로 넘기려고 모양만 확인한다.
const resourcesSchema = z.custom<OpsResources>(
  (value) =>
    value != null &&
    typeof value === 'object' &&
    ['hosts', 'containers', 'db'].every((key) => Reflect.has(value, key)),
);

function message(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

function useOpsRead<T>(path: string, schema: z.ZodType<T>) {
  const scope = useId();
  return useQuery({
    queryKey: ['admin', 'ops', 'read', path, scope],
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => readOps(path, schema, { signal }),
  });
}

export function DependencyHealth() {
  const query = useOpsRead('/dependencies', dependencySchema);
  if (query.isError)
    return (
      <p role="alert" className="text-sm text-error-text">
        {message(query.error, '의존 서비스 상태를 불러오지 못했습니다.')}{' '}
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
        error={query.isError ? message(query.error, '운영 요약을 불러오지 못했습니다.') : null}
        onRetry={() => void query.refetch()}
      />
    </div>
  );
}

export function SystemResources() {
  const query = useOpsRead('/resources', resourcesSchema);
  return (
    <div data-testid="admin-system-resources">
      <ResourceBoard
        data={query.data?.data ?? null}
        meta={query.data?.meta}
        loading={query.isPending}
        error={query.isError ? message(query.error, '자원 상태를 불러오지 못했습니다.') : null}
        onRetry={() => void query.refetch()}
      />
    </div>
  );
}
