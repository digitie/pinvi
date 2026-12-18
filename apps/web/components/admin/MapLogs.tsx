'use client';

import {
  createOpsInboundReader,
  CursorPager,
  InboundRequestTable,
  OpsListError,
  useOpsCursorList,
  LogExplorer,
  type CallExplorerProps,
  type LogExplorerProps,
  type OpsLogFilters,
} from '@kor-travel/ui/ops';
import { useEffect, useState } from 'react';
import { FilterBar, FilterField } from '@/components/admin/filter-bar';
import { Button } from '@/components/admin/ui/button';
import { Input } from '@/components/admin/ui/input';
import { fetchInbound, fetchLogs, requestHref } from '@/lib/admin-ops';

// Map 공용 `{ops}` 로그·인바운드 요청을 PinVi BFF `{ops}/map/*`가 모양 그대로 중계한다(ops-console-parity
// §2.5). logger 정확 필터는 없다 — 공용 검색어(`q`)가 Map 쪽에서 message·event·logger를 함께 찾는다.
const systemSources = ['system'] as const;
const mapRequestHref = (id: string) => requestHref(id, 'map');

const fetchSystem: LogExplorerProps['fetchPage'] = ({ cursor, pageSize, filters }, signal) =>
  fetchLogs(
    {
      min_level: filters.min_level,
      q: filters.q,
      cursor,
      page_size: pageSize,
    },
    signal,
    'map',
  );

export function MapLogs() {
  const [method, setMethod] = useState('');
  const [path, setPath] = useState('');
  const [status, setStatus] = useState('500');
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

  const fetchMapInbound: NonNullable<CallExplorerProps['fetchInbound']> = (
    { cursor, pageSize },
    signal,
  ) =>
    fetchInbound(
      {
        method: method.trim().toUpperCase(),
        route: path.trim(),
        min_status: /^[1-5][0-9]{2}$/.test(status) ? Number(status) : undefined,
        cursor,
        page_size: pageSize,
      },
      signal,
      'map',
    );
  const requests = useOpsCursorList(
    createOpsInboundReader(fetchMapInbound),
    {},
    {
      filterKey: JSON.stringify([method.trim(), path.trim(), status]),
      refreshKey,
    },
  );
  return (
    <div className="grid gap-6">
      <FilterBar>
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
