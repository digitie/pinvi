'use client';

import { FailureInbox, opsNavLabel, type FailureInboxFilters } from '@kor-travel/ui/ops';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AdminPage } from '@/components/admin/AdminPage';
import { runHref, failureSchema } from '@/lib/admin-ops-pipeline';
import { readOps } from '@/lib/admin-ops';

export default function FailuresPage() {
  const [filters, setFilters] = useState<FailureInboxFilters>({});
  const [cursor, setCursor] = useState<string>();
  const params = new URLSearchParams({ page_size: '50' });
  if (filters.state) params.set('state', filters.state);
  if (filters.include_canceled) params.set('include_canceled', 'true');
  if (cursor) params.set('cursor', cursor);
  const path = '/failures?' + params.toString();
  const query = useQuery({
    queryKey: ['admin', 'ops', path],
    queryFn: ({ signal }) => readOps(path, failureSchema, { signal }),
  });
  return (
    <AdminPage title={opsNavLabel('failures')}>
      <FailureInbox
        items={query.data?.data.items ?? null}
        meta={query.data?.meta}
        filters={filters}
        onFiltersChange={(next) => {
          setCursor(undefined);
          setFilters(next);
        }}
        hasPrev={Boolean(cursor)}
        onFirst={() => setCursor(undefined)}
        onNext={setCursor}
        pageSize={50}
        links={{ run: runHref }}
        loading={query.isPending}
        error={query.isError ? '실패 알림을 불러오지 못했습니다.' : undefined}
        onRetry={() => void query.refetch()}
      />
    </AdminPage>
  );
}
