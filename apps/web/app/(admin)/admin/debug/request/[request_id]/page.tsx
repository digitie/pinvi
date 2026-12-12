'use client';

import { RequestTimeline } from '@kor-travel/ui/ops';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AdminPage } from '@/components/admin/AdminPage';
import { fetchTimeline } from '@/lib/admin-ops';

export default function AdminRequestTimelinePage() {
  const { request_id: requestId } = useParams<{ request_id: string }>();
  const timeline = useQuery({
    queryKey: ['admin', 'ops', 'timeline', requestId],
    queryFn: ({ signal }) => fetchTimeline(requestId, signal),
  });

  return (
    <AdminPage
      title="요청 타임라인"
      description={requestId}
      actions={<Link href="/admin/debug/logs">디버그 로그로 돌아가기</Link>}
    >
      <RequestTimeline
        data={timeline.data?.data}
        sources={timeline.data?.meta.sources}
        isLoading={timeline.isLoading}
        isError={timeline.isError}
        onRetry={() => void timeline.refetch()}
      />
    </AdminPage>
  );
}
