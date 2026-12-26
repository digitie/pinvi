'use client';

import { FailureInbox, opsNavLabel } from '@kor-travel/ui/ops';
import { PipelineAccess, usePipelineSnapshot } from '@/components/admin/OpsPipeline';
import { useOpsFailurePaging } from '@kor-travel/ui/ops-failure-paging';
import { AdminPage } from '@/components/admin/AdminPage';
import { runHref, failureHref, failureSchema } from '@/lib/admin-ops-pipeline';
import { adminFixedErrorText } from '@/lib/errorText';

export default function FailuresPage() {
  return (
    <PipelineAccess capability="failures">
      <Inbox />
    </PipelineAccess>
  );
}

function Inbox() {
  const { cursor, ...paging } = useOpsFailurePaging({ initialPageSize: 50, fixedPageSize: true });
  const { filters, pageSize } = paging;
  const params = new URLSearchParams({ page_size: String(pageSize) });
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
        {...paging}
        links={{ run: runHref, signature: failureHref }}
        loading={query.isPending}
        error={
          query.isError
            ? adminFixedErrorText(query.error, '실패 알림을 불러오지 못했습니다.')
            : undefined
        }
        onRetry={() => void query.refetch()}
      />
    </AdminPage>
  );
}
