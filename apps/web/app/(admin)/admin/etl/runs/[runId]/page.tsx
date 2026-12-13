'use client';

import { RunDetail, type OpsRunDetail } from '@kor-travel/ui/ops';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { z } from 'zod';
import { AdminPage } from '@/components/admin/AdminPage';
import { opsActions, readOps } from '@/lib/admin-ops';

const detail = z.custom<OpsRunDetail>(
  (value) =>
    value != null && typeof value === 'object' && typeof Reflect.get(value, 'run') === 'object',
);

export default function AdminDagsterRunPage() {
  const { runId } = useParams<{ runId: string }>();
  const query = useQuery({
    queryKey: ['admin', 'ops', 'runs', runId],
    queryFn: ({ signal }) =>
      readOps('/dagster/runs/' + encodeURIComponent(runId), detail, { signal }),
  });

  return (
    <AdminPage title="Dagster 실행" actions={<Link href="/admin/etl">ETL로 돌아가기</Link>}>
      <RunDetail
        data={query.data?.data ?? null}
        meta={query.data?.meta}
        loading={query.isPending}
        error={query.isError ? '실행 상세를 불러오지 못했습니다.' : undefined}
        onRetry={() => void query.refetch()}
        actions={{ ...opsActions, onResult: () => void query.refetch() }}
      />
    </AdminPage>
  );
}
