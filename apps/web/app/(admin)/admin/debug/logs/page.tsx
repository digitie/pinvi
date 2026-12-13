'use client';

import {
  createOpsLogTailFeed,
  LogExplorer,
  OpsListError,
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

const logSubscriptionName = (filters: OpsLogFilters) =>
  `logs-${filters.source}-${filters.min_level ?? 'all'}`;

export default function AdminDebugLogsPage() {
  const router = useRouter();
  const [tab, setTab] = useState('pinvi');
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
        setLiveError(reason.slice('error:'.length));
        return;
      }
      resumeLog.current = { name, resume };
      setRefreshKey((key) => key + 1);
    },
  });

  return (
    <AdminPage title={opsNavLabel('logs')}>
      <RequestExplorer
        className="mb-4"
        onOpen={(id) => router.push(requestHref(id, tab === 'map' ? 'map' : undefined))}
      />
      <Tabs
        value={tab}
        onValueChange={(value) => {
          restart();
          setTab(value);
        }}
      >
        <TabsList>
          <TabsTrigger value="pinvi">PinVi</TabsTrigger>
          <TabsTrigger value="map">Map</TabsTrigger>
        </TabsList>
        <TabsContent value="pinvi">
          {liveError && (
            <OpsListError
              message={`실시간 로그 구독에 실패했습니다 (${liveError}).`}
              onRetry={restart}
            />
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
