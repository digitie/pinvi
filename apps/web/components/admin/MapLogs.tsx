'use client';

import {
  createOpsInboundReader,
  CursorPager,
  InboundRequestTable,
  OpsListError,
  useOpsCursorList,
  isOpsLogLevel,
  LogExplorer,
  type CallExplorerProps,
  type LogExplorerProps,
  type OpsLogFilters,
} from '@kor-travel/ui/ops';
import { adminApi } from '@pinvi/api-client';
import { useEffect, useState } from 'react';
import { FilterBar, FilterField } from '@/components/admin/filter-bar';
import { Button } from '@/components/admin/ui/button';
import { Input } from '@/components/admin/ui/input';
import { requestHref } from '@/lib/admin-ops';
import { apiClient } from '@/lib/api';

const systemSources = ['system'] as const;
const admin = adminApi(apiClient);
const mapRequestHref = (id: string) => requestHref(id, 'map');

export function MapLogs() {
  const [method, setMethod] = useState('');
  const [path, setPath] = useState('');
  const [status, setStatus] = useState('500');
  const [logger, setLogger] = useState('');
  const [logFilters, setLogFilters] = useState<OpsLogFilters>({ source: 'system' });
  const [polling, setPolling] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  function refresh() {
    setRefreshKey((key) => key + 1);
  }
  useEffect(() => {
    if (!polling) return;
    const timer = window.setInterval(refresh, 5000);
    return () => window.clearInterval(timer);
  }, [polling]);

  const fetchSystem: LogExplorerProps['fetchPage'] = async (
    { cursor, pageSize, filters },
    signal,
  ) => {
    const result = await admin.listUpstreamSystemLogs(
      {
        q: filters.q,
        minLevel: filters.min_level,
        source: logger.trim() || undefined,
        cursor: cursor ?? undefined,
        pageSize,
      },
      signal,
    );
    return {
      items: result.items.flatMap((row) => {
        const level = row.level.toUpperCase();
        if (!isOpsLogLevel(level)) return [];
        return [
          {
            log_id: row.log_id,
            at: row.created_at,
            source: 'system',
            app: 'map',
            level,
            logger: row.source,
            event: row.event,
            message: row.message,
            detail: row.detail,
            request_id: row.request_id,
          },
        ];
      }),
      nextCursor: result.next_cursor,
    };
  };
  const fetchInbound: NonNullable<CallExplorerProps['fetchInbound']> = async (
    { cursor, pageSize },
    signal,
  ) => {
    const result = await admin.listUpstreamApiCallLogs(
      {
        method: method.trim().toUpperCase(),
        path: path.trim(),
        minStatus: /^[1-5][0-9]{2}$/.test(status) ? Number(status) : undefined,
        cursor: cursor ?? undefined,
        pageSize,
      },
      signal,
    );
    return {
      items: result.items.map((row) => ({
        request_log_id: row.log_id,
        request_id: row.request_id ?? '',
        at: row.created_at,
        route: row.path,
        method: row.method,
        status: row.status_code,
        duration_ms: row.duration_ms,
        error_code: row.error_code,
      })),
      nextCursor: result.next_cursor,
    };
  };
  const requests = useOpsCursorList(
    createOpsInboundReader(fetchInbound, { allowMissingRequestId: true }),
    {},
    {
      filterKey: JSON.stringify([method.trim(), path.trim(), status]),
      refreshKey,
    },
  );
  return (
    <div className="grid gap-6">
      <FilterBar>
        <FilterField label="로거" htmlFor="map-log-logger">
          <Input
            id="map-log-logger"
            value={logger}
            onChange={(event) => setLogger(event.target.value)}
          />
        </FilterField>
        <Button type="button" variant="outline" onClick={refresh}>
          Map 로그 갱신
        </Button>
        <Button
          type="button"
          variant="outline"
          aria-pressed={polling}
          onClick={() => setPolling((value) => !value)}
        >
          자동 갱신
        </Button>
      </FilterBar>
      <LogExplorer
        key={logger.trim()}
        sources={systemSources}
        filters={logFilters}
        onFiltersChange={setLogFilters}
        fetchPage={fetchSystem}
        refreshKey={refreshKey}
        requestHref={mapRequestHref}
      />
      <section aria-label="Map API 요청" data-slot="ops-call-explorer">
        <FilterBar>
          <FilterField label="메서드" htmlFor="map-log-method">
            <Input
              id="map-log-method"
              value={method}
              onChange={(event) => setMethod(event.target.value)}
            />
          </FilterField>
          <FilterField label="경로" htmlFor="map-log-path">
            <Input
              id="map-log-path"
              value={path}
              onChange={(event) => setPath(event.target.value)}
            />
          </FilterField>
          <FilterField label="최소 HTTP 상태" htmlFor="map-log-status">
            <Input
              id="map-log-status"
              inputMode="numeric"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            />
          </FilterField>
        </FilterBar>
        {requests.status === 'error' && (
          <OpsListError message="Map 요청을 불러오지 못했습니다." onRetry={requests.reload} />
        )}
        <InboundRequestTable
          requests={requests.items}
          isLoading={requests.status === 'loading'}
          requestHref={mapRequestHref}
        />
        <CursorPager
          hasPrev={requests.cursor != null}
          nextCursor={requests.nextCursor}
          onFirst={requests.goFirst}
          onNext={requests.goNext}
          pageSize={requests.pageSize}
          onPageSize={requests.setPageSize}
        />
      </section>
    </div>
  );
}
