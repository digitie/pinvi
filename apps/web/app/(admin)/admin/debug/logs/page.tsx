'use client';

import { LogExplorer, OpsLogWorkspace, RequestExplorer, opsNavLabel } from '@kor-travel/ui/ops';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kor-travel/ui/tabs';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AdminPage } from '@/components/admin/AdminPage';
import { MapLogs } from '@/components/admin/MapLogs';
import { createLogReader, loadTimeline } from '@/lib/admin-log-console';
import { fetchLogs, getOpsTicket, opsLiveUrl, pollOps, requestHref } from '@/lib/admin-ops';
import { adminOpsSession } from '@/lib/admin-ops-session';

function LogConsole() {
  const [loadLogs] = useState(createLogReader);
  return (
    <OpsLogWorkspace
      loadLogs={loadLogs}
      loadTimeline={loadTimeline}
      links={{ requestHref }}
      live={{
        url: opsLiveUrl,
        getTicket: getOpsTicket,
        poll: pollOps,
        onDenied: adminOpsSession.invalidate,
        requestHref,
        fetchPage: ({ filters, cursor, pageSize }, signal) =>
          fetchLogs({ ...filters, cursor, page_size: pageSize }, signal),
      }}
      scopeNote="최소 수준을 적용한 뒤 시스템·감사·요청별 최신 100건에서 기간과 검색어를 확인합니다. 실행 탭은 실행 ID가 있는 시스템 로그만 보여줍니다."
      requestNote="요청 기록은 서버에 저장된 표본입니다. 요청 ID를 입력하고 Enter를 누르면 목록 밖의 요청도 조회합니다."
    />
  );
}

export default function AdminDebugLogsPage() {
  const router = useRouter();
  return (
    <AdminPage title={opsNavLabel('logs')}>
      <Tabs defaultValue="console">
        <TabsList>
          <TabsTrigger value="console">로그</TabsTrigger>
          <TabsTrigger value="history">요청·감사 기록</TabsTrigger>
          <TabsTrigger value="map">Map</TabsTrigger>
        </TabsList>
        <TabsContent value="console">
          <LogConsole />
        </TabsContent>
        <TabsContent value="history">
          <RequestExplorer className="mb-4" onOpen={(id) => router.push(requestHref(id))} />
          <LogExplorer
            sources={['request', 'audit']}
            requestHref={requestHref}
            fetchPage={({ filters, cursor, pageSize }, signal) =>
              fetchLogs({ ...filters, cursor, page_size: pageSize }, signal)
            }
          />
        </TabsContent>
        <TabsContent value="map">
          <RequestExplorer className="mb-4" onOpen={(id) => router.push(requestHref(id, 'map'))} />
          <MapLogs />
        </TabsContent>
      </Tabs>
    </AdminPage>
  );
}
