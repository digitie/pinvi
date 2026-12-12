'use client';

import {
  CursorPager,
  InboundRequestTable,
  OpsListError,
  useOpsCursorList,
  isOpsLogLevel,
  LogExplorer,
  type CallExplorerProps,
  type LogExplorerProps,
} from '@kor-travel/ui/ops';
import { adminApi } from '@pinvi/api-client';
import { useState } from 'react';
import { FilterBar, FilterField } from '@/components/admin/filter-bar';
import { Input } from '@/components/admin/ui/input';
import { requestHref } from '@/lib/admin-ops';
import { apiClient } from '@/lib/api';

const systemSources = ['system'] as const;
const admin = adminApi(apiClient);
const fetchSystem: LogExplorerProps['fetchPage'] = async (
  { cursor, pageSize, filters },
  signal,
) => {
  const result = await admin.listUpstreamSystemLogs(
    {
      q: filters.q,
      cursor: cursor ?? undefined,
      pageSize,
    },
    signal,
  );
  const levels = ['DEBUG', 'INFO', 'WARNING', 'ERROR', 'CRITICAL'];
  return {
    items: result.items.flatMap((row) => {
      const level = row.level.toUpperCase();
      if (
        !isOpsLogLevel(level) ||
        (filters.min_level && levels.indexOf(level) < levels.indexOf(filters.min_level))
      )
        return [];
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

export function MapLogs() {
  const [method, setMethod] = useState('');
  const [path, setPath] = useState('');
  const [status, setStatus] = useState('500');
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
    fetchInbound,
    {},
    {
      filterKey: JSON.stringify([method.trim(), path.trim(), status]),
    },
  );
  return (
    <div className="grid gap-6">
      <LogExplorer sources={systemSources} fetchPage={fetchSystem} requestHref={requestHref} />
      <section aria-label="Map API 요청">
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
          requestHref={requestHref}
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
