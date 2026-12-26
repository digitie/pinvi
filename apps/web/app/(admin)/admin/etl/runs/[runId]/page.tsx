'use client';

import {
  isOpsAccessDenied,
  OPS_LOG_LEVELS,
  projectOpsRunDetail,
  RunDetail,
  useOpsRunEvents,
  type OpsGet,
  type OpsRunDetail,
} from '@kor-travel/ui/ops';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect } from 'react';
import { z } from 'zod';
import { AdminPage, Section } from '@/components/admin/AdminPage';
import { OpsActionHistoryPanel } from '@/components/admin/OpsActionHistoryPanel';
import { readOps } from '@/lib/admin-ops';
import { PipelineAccess, PipelineLive, usePipelineAccess } from '@/components/admin/OpsPipeline';
import { failureHref } from '@/lib/admin-ops-pipeline';
import { adminFixedErrorText } from '@/lib/errorText';

const detail = z.custom<OpsRunDetail>(
  (value) =>
    value != null && typeof value === 'object' && typeof Reflect.get(value, 'run') === 'object',
);

const eventPage = z.object({
  items: z.array(
    z.object({
      log_id: z.string(),
      at: z.string(),
      event: z.string(),
      level: z.enum(OPS_LOG_LEVELS),
      step_key: z.string().nullable(),
      message: z.string().nullish(),
    }),
  ),
});

function getEvents<T>(...[path, params, signal]: Parameters<OpsGet>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value != null) search.set(key, String(value));
  }
  const schema = z.custom<T>((value) => eventPage.safeParse(value).success);
  return readOps(path + '?' + search.toString(), schema, { signal });
}

export default function AdminDagsterRunPage() {
  const { runId } = useParams<{ runId: string }>();
  return (
    <PipelineAccess capability="dagster" key={runId}>
      <Run runId={runId} />
    </PipelineAccess>
  );
}

function Run({ runId }: { runId: string }) {
  const client = useQueryClient();
  const { scope: scopeKey, allowed, actions } = usePipelineAccess();
  const query = useQuery({
    queryKey: ['admin', 'ops', 'runs', runId, scopeKey],
    enabled: !!scopeKey && !!runId,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        return await readOps(
          '/dagster/runs/' + encodeURIComponent(runId),
          detail.refine(
            (item) => item.run?.run_id === runId && Array.isArray(item.allowed_actions),
          ),
          { signal },
        );
      } catch (error) {
        // 접근 거부는 이전 성공 응답도 캐시에서 비운다.
        if (isOpsAccessDenied(error)) return null;
        throw error;
      }
    },
  });

  const { data: response, isFetching } = query;
  const run = response
    ? {
        ...response.data,
        allowed_actions: allowed(response.data.allowed_actions, 'run'),
      }
    : undefined;
  const { events, denied, refresh } = useOpsRunEvents({
    get: getEvents,
    runId,
    scopeKey,
    status: run?.run.status,
    allowed: !!run,
  });

  // 재조회가 거부되면 React Query가 보관한 이전 성공 응답에서도 같은 정보를 지운다.
  useEffect(() => {
    if (!denied || isFetching) return;
    client.setQueryData<typeof response>(
      ['admin', 'ops', 'runs', runId, scopeKey],
      (cached) => cached && { ...cached, data: projectOpsRunDetail(cached.data, false)! },
    );
  }, [client, runId, scopeKey, isFetching, denied]);

  return (
    <AdminPage
      title="Dagster 실행"
      actions={<Link href="/admin/ops/dagster">Dagster 카탈로그로 돌아가기</Link>}
    >
      {run && response && (
        <PipelineLive
          topics={['dagster.run']}
          runId={runId}
          meta={response.meta}
          refetch={query.refetch}
        />
      )}
      <RunDetail
        data={projectOpsRunDetail(run, !denied) ?? null}
        links={{ signature: failureHref }}
        snapshotVersion={response?.meta.request_id}
        events={events}
        meta={run ? query.data?.meta : undefined}
        loading={query.isPending}
        error={
          query.isError || query.data === null
            ? adminFixedErrorText(query.error, '실행 상세를 불러오지 못했습니다.')
            : undefined
        }
        onRetry={() => void query.refetch()}
        actions={{
          ...actions,
          onResult: () => {
            void query.refetch();
            refresh();
          },
        }}
      />
      {run && (
        <Section title="동작 이력">
          <OpsActionHistoryPanel targetKind="run" targetId={runId} />
        </Section>
      )}
    </AdminPage>
  );
}
