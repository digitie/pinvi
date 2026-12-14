'use client';

import {
  createOpsLogTailFeed,
  LogExplorer,
  OpsLogConsole,
  OpsLiveRejection,
  createOpsLogAdapter,
  RequestExplorer,
  logTailFilter,
  type OpsLogSnapshot,
  type OpsLogFilters,
  type OpsLiveResume,
  useOpsLive,
} from '@kor-travel/ui/ops';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kor-travel/ui/tabs';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { opsNavLabel } from '@kor-travel/ui/ops';
import { AdminPage } from '@/components/admin/AdminPage';
import { MapLogs } from '@/components/admin/MapLogs';
import { fetchLogs, getOpsTicket, opsLiveUrl, pollOps, requestHref } from '@/lib/admin-ops';

import { createLogReader, loadTimeline } from '@/lib/admin-log-console';

function LogConsole() {
  const [reader] = useState(() =>
    createOpsLogAdapter(
      { loadLogs: createLogReader(), loadTimeline },
      { requireFirstCursor: true },
    ),
  );
  return (
    <OpsLogConsole
      {...reader}
      scopeNote="최소 수준을 적용한 뒤 시스템·감사·요청별 최신 100건에서 기간과 검색어를 확인합니다. 실행 탭은 실행 ID가 있는 시스템 로그만 보여줍니다."
      requestNote="요청 기록은 서버에 저장된 표본입니다. 요청 ID를 입력하고 Enter를 누르면 목록 밖의 요청도 조회합니다."
    />
  );
}

const logSubscriptionName = (filters: OpsLogFilters) =>
  `logs-${filters.source}-${filters.min_level ?? 'all'}`;

export default function AdminDebugLogsPage() {
  const router = useRouter();
  const [tab, setTab] = useState('console');
  const [feed] = useState(createOpsLogTailFeed);
  const [snapshot, setSnapshot] = useState<OpsLogSnapshot | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [filters, setFilters] = useState<OpsLogFilters>({ source: 'system', min_level: 'ERROR' });
  const [liveError, setLiveError] = useState<string | null>(null);
  function restart() {
    setLiveError(null);
    setSnapshot(null);
    resumeLog.current = null;
    setRefreshKey((key) => key + 1);
  }
  const resumeLog = useRef<{ name: string; resume: OpsLiveResume } | null>(null);
  const live = useOpsLive({
    url: opsLiveUrl,
    getTicket: getOpsTicket,
    poll: pollOps,
    subs: snapshot?.liveCursor
      ? [
          {
            name: logSubscriptionName(snapshot.filters),
            topic: 'log.tail',
            durable: true,
            since: snapshot.liveCursor,
            ledgerId: snapshot.ledgerId,
            filter: logTailFilter(snapshot.filters),
          },
        ]
      : [],
    enabled: tab === 'pinvi' && !liveError && Boolean(snapshot?.liveCursor),
    onEvent: (_name, event) => feed.push(event),
    onReset: (name, reason, resume) => {
      if (reason.startsWith('error:')) {
        setLiveError(reason);
        return;
      }
      resumeLog.current = { name, resume };
      setRefreshKey((key) => key + 1);
    },
  });

  return (
    <AdminPage title={opsNavLabel('logs')}>
      {tab !== 'console' && (
        <RequestExplorer
          className="mb-4"
          onOpen={(id) => router.push(requestHref(id, tab === 'map' ? 'map' : undefined))}
        />
      )}
      <Tabs
        value={tab}
        onValueChange={(value) => {
          restart();
          setTab(value);
        }}
      >
        <TabsList>
          <TabsTrigger value="console">로그</TabsTrigger>
          <TabsTrigger value="pinvi">실시간 로그</TabsTrigger>
          <TabsTrigger value="map">Map</TabsTrigger>
        </TabsList>
        <TabsContent value="console">
          <LogConsole />
        </TabsContent>
        <TabsContent value="pinvi">
          {liveError && (
            <div>
              <OpsLiveRejection reason={liveError} />
              <button type="button" onClick={restart}>
                다시 연결
              </button>
            </div>
          )}
          <LogExplorer
            key={refreshKey}
            fetchPage={({ filters, cursor, pageSize }, signal) =>
              fetchLogs({ ...filters, cursor, page_size: pageSize }, signal)
            }
            live={feed}
            liveState={liveError ? 'offline' : live.state}
            lastEventAt={live.lastEventAt}
            filters={filters}
            onFiltersChange={setFilters}
            onSnapshot={(next) => {
              setSnapshot(next);
              const pending = resumeLog.current;
              if (next.liveCursor && pending?.name === logSubscriptionName(next.filters)) {
                pending.resume(next.liveCursor, next.ledgerId);
              }
              resumeLog.current = null;
            }}
            requestHref={requestHref}
          />
        </TabsContent>
        <TabsContent value="map">
          <MapLogs />
        </TabsContent>
      </Tabs>
    </AdminPage>
  );
}
