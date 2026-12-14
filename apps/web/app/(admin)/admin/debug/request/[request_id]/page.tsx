'use client';

import { OpsRequestTimelineScreen, RequestTimeline } from '@kor-travel/ui/ops';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AdminQueryProvider } from '@/components/admin/AdminQueryProvider';
import { AdminPage } from '@/components/admin/AdminPage';
import { readTimeline } from '@/lib/admin-log-console';

function TimelineContent() {
  const { request_id: requestId } = useParams<{ request_id: string }>();
  const includeMap = useSearchParams().get('app') === 'map';
  return (
    <AdminPage
      title="요청 타임라인"
      description={requestId}
      actions={<Link href="/admin/debug/logs">디버그 로그로 돌아가기</Link>}
    >
      <OpsRequestTimelineScreen
        key={String(includeMap)}
        requestId={requestId}
        loadTimeline={(id, signal) => readTimeline(id, signal, includeMap)}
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
