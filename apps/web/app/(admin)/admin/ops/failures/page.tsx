'use client';

import { FailureInbox, opsNavLabel, type FailureInboxFilters } from '@kor-travel/ui/ops';
import { PipelineAccess, usePipelineSnapshot } from '@/components/admin/OpsPipeline';
import { useState } from 'react';
import { AdminPage } from '@/components/admin/AdminPage';
import { runHref, failureHref, failureSchema } from '@/lib/admin-ops-pipeline';

export default function FailuresPage() {
  return (
    <PipelineAccess capability="failures">
      <Inbox />
    </PipelineAccess>
  );
}

function Inbox() {
  const [filters, setFilters] = useState<FailureInboxFilters>({});
  const [cursor, setCursor] = useState<string>();
  const params = new URLSearchParams({ page_size: '50' });
  if (filters.state) params.set('state', filters.state);
  if (filters.include_canceled) params.set('include_canceled', 'true');
  if (cursor) params.set('cursor', cursor);
  const path = '/failures?' + params.toString();
  const { query, actions, allowed, status } = usePipelineSnapshot(path, failureSchema, [
    'failure.signature',
  ]);
  return (
    <AdminPage title={opsNavLabel('failures')}>
      {status}
      <FailureInbox
        actions={actions}
        snapshotVersion={query.data?.meta.request_id}
        items={
          query.data?.data.items.map((item) => ({
            ...item,
            allowed_actions: allowed(item.allowed_actions, 'failure'),
          })) ?? null
        }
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
        links={{ run: runHref, signature: failureHref }}
        loading={query.isPending}
        error={query.isError ? '실패 알림을 불러오지 못했습니다.' : undefined}
        onRetry={() => void query.refetch()}
      />
    </AdminPage>
  );
}
