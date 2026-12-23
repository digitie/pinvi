'use client';

import { AuthEventTable } from '@kor-travel/ui/settings';
import { adminApi, queryKeys } from '@pinvi/api-client';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/admin-api';

const REASONS: Record<string, string> = {
  authenticated: '로그인 성공',
  user_logout: '직접 로그아웃',
  invalid_credentials: '아이디 또는 비밀번호가 틀림',
  rate_limited: '시도 횟수 제한',
  misconfigured: '로그인 설정 오류',
  rate_limit_unavailable: '시도 횟수를 확인하지 못함',
  password_state_unavailable: '비밀번호 저장소를 읽지 못함',
  session_state_unavailable: '세션 상태를 확인하지 못함',
  invalid_origin: '다른 출처의 요청',
  invalid_json: '읽을 수 없는 요청',
  body_too_large: '너무 큰 요청',
};

function reasonLabel(reason: string | null) {
  if (!reason) return null;
  const dropped = /^records_dropped\.(\d+)$/.exec(reason);
  return dropped ? `같은 실패 ${dropped[1]}건을 줄여 적음` : (REASONS[reason] ?? reason);
}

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
        reason: reasonLabel(event.reason),
        client: event.user_agent,
      }))}
    />
  );
}
