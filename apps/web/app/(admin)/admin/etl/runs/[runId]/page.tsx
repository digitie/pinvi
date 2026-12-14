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
import { queryKeys } from '@pinvi/api-client';
import type { AuthUser } from '@pinvi/schemas';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect } from 'react';
import { z } from 'zod';
import { AdminPage } from '@/components/admin/AdminPage';
import { opsActions, readOps } from '@/lib/admin-ops';
import { canReadOps } from '@/lib/admin-ops-menu';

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
  const client = useQueryClient();
  const { runId } = useParams<{ runId: string }>();
  // 상위 관리자 가드가 확인한 세션을 구독한다. admin과 operator 모두 ops:logs를 갖는다.
  const { data: me } = useQuery<AuthUser>({ queryKey: queryKeys.admin.me(), queryFn: skipToken });
  const scopeKey = me && canReadOps(me.roles) ? JSON.stringify([me.user_id, me.roles]) : undefined;
  const query = useQuery({
    queryKey: ['admin', 'ops', 'runs', runId, scopeKey],
    enabled: !!scopeKey && !!runId,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        return await readOps('/dagster/runs/' + encodeURIComponent(runId), detail, { signal });
      } catch (error) {
        // 접근 거부는 이전 성공 응답도 캐시에서 비운다.
        if (isOpsAccessDenied(error)) return null;
        throw error;
      }
    },
  });

  const { data: response, isFetching } = query;
  const run = scopeKey ? response?.data : undefined;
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
    <AdminPage title="Dagster 실행" actions={<Link href="/admin/etl">ETL로 돌아가기</Link>}>
      <RunDetail
        data={projectOpsRunDetail(run, !denied) ?? null}
        events={events}
        meta={run ? query.data?.meta : undefined}
        loading={query.isPending}
        error={
          query.isError || query.data === null ? '실행 상세를 불러오지 못했습니다.' : undefined
        }
        onRetry={() => void query.refetch()}
        actions={{
          ...opsActions,
          onResult: () => {
            void query.refetch();
            refresh();
          },
        }}
      />
    </AdminPage>
  );
}
