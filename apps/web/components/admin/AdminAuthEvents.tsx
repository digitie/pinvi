'use client';

import { AuthEventTable } from '@kor-travel/ui/settings';
import { adminApi, queryKeys } from '@pinvi/api-client';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/admin-api';

/** 관리자 로그인 기록. 일반 사용자와 앱의 로그인은 여기에 없다. */
export function AdminAuthEvents() {
  const query = useQuery({
    queryKey: queryKeys.admin.authEvents(),
    queryFn: () => adminApi(apiClient).listAuthEvents(),
  });
  return (
    <AuthEventTable
      ariaLabel="관리자 로그인 기록"
      loading={query.isFetching}
      error={query.isError}
      onRetry={() => void query.refetch()}
      rows={query.data?.map((event) => ({
        id: String(event.event_id),
        at: event.occurred_at,
        type: event.event_type,
        outcome: event.outcome === 'succeeded' ? 'success' : 'failure',
        username: event.username,
        reason: event.reason,
        client: event.user_agent,
      }))}
    />
  );
}
