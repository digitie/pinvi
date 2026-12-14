'use client';

import { RequestTimeline } from '@kor-travel/ui/ops';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AdminQueryProvider } from '@/components/admin/AdminQueryProvider';
import { AdminPage } from '@/components/admin/AdminPage';
import { fetchTimeline } from '@/lib/admin-ops';

function TimelineContent() {
  const { request_id: requestId } = useParams<{ request_id: string }>();
  const includeMap = useSearchParams().get('app') === 'map';
  const timeline = useQuery({
    queryKey: ['admin', 'ops', 'timeline', requestId, includeMap],
    queryFn: ({ signal }) => fetchTimeline(requestId, signal, includeMap),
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

export default function AdminRequestTimelinePage() {
  return (
    <Suspense
      fallback={
        <AdminPage title="요청 타임라인">
          <RequestTimeline data={null} isLoading />
        </AdminPage>
      }
    >
      {/* 경계가 상세 화면을 닫을 때 계정별 조회 캐시도 함께 폐기한다. */}
      <AdminQueryProvider>
        <TimelineContent />
      </AdminQueryProvider>
    </Suspense>
  );
}
