'use client';

import { ActionHistory } from '@kor-travel/ui/ops';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchActionHistory } from '@/lib/admin-ops';
import { adminFixedErrorText } from '@/lib/errorText';
import { usePipelineAccess } from '@/components/admin/OpsPipeline';

const PAGE_SIZE = 20;

/**
 * 대상 하나의 운영 동작 감사 이력과 결과 미상 동작의 운영자 확정(common `ActionHistory`, parity G2·§3.1).
 * `PipelineAccess` 안에서만 쓴다 — 확정 요청은 보내기 직전 세션·권한을 다시 확인한다.
 */
export function OpsActionHistoryPanel({
  targetKind,
  targetId,
}: {
  targetKind: 'run' | 'signature' | 'schedule' | 'sensor';
  targetId: string;
}) {
  const { scope, resolve } = usePipelineAccess();
  // 앞 쪽 cursor 쌓기 — 첫 쪽은 null.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1] ?? null;
  const query = useQuery({
    queryKey: ['admin', 'ops', 'action-history', targetKind, targetId, cursor, scope],
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) =>
      fetchActionHistory({ targetKind, targetId, pageSize: PAGE_SIZE, cursor }, signal),
  });
  const page = query.data;
  return (
    <div data-testid="admin-ops-action-history">
      <ActionHistory
        items={page?.items ?? null}
        meta={page?.meta}
        loading={query.isPending}
        error={
          query.isError
            ? adminFixedErrorText(query.error, '동작 이력을 불러오지 못했습니다.')
            : undefined
        }
        onRetry={() => void query.refetch()}
        resolve={resolve}
        onResolved={() => void query.refetch()}
        pager={{
          hasPrev: cursors.length > 1,
          nextCursor: page?.nextCursor ?? null,
          pageSize: PAGE_SIZE,
          onFirst: () => setCursors([null]),
          onNext: (next: string) => setCursors((stack) => [...stack, next]),
        }}
      />
    </div>
  );
}
