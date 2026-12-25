'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminApi, queryKeys } from '@pinvi/api-client';
import type { AdminLocationAuditEntry } from '@pinvi/schemas';
import { SettingsSection } from '@kor-travel/ui/settings';
import { AdminSettingsPage } from '@/components/admin/AdminSettingsPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { useServerSort } from '@/lib/admin/use-server-sort';
import { FilterActions, FilterBar, FilterField } from '@/components/admin/filter-bar';
import { Button } from '@/components/admin/ui/button';
import { Input } from '@/components/admin/ui/input';
import { apiClient } from '@/lib/admin-api';

const formatDateTime = (value: string) => new Date(value).toLocaleString('ko-KR');

const columns: AdminTableColumn<AdminLocationAuditEntry>[] = [
  {
    key: 'log_id',
    header: '#',
    sortable: true,
    width: '80px',
    cell: (row) => row.log_id,
  },
  {
    key: 'user',
    header: '사용자',
    cell: (row) => (
      <span className="font-mono text-xs" title={row.user_id}>
        {row.user_id.slice(0, 8)}
      </span>
    ),
  },
  {
    key: 'purpose',
    header: '목적',
    sortable: true,
    cell: (row) => row.purpose,
  },
  {
    key: 'endpoint',
    header: 'API 경로',
    sortable: true,
    cell: (row) => <span className="font-mono text-xs">{row.endpoint}</span>,
  },
  {
    key: 'coord',
    header: '좌표',
    cell: (row) =>
      row.lat_masked && row.lng_masked
        ? `${row.lon_masked ?? row.lng_masked}, ${row.lat_masked}`
        : '—',
  },
  {
    key: 'request',
    header: '요청',
    cell: (row) => (
      <span className="font-mono text-xs" title={row.request_id}>
        {row.request_id.slice(0, 8)}
      </span>
    ),
  },
  {
    key: 'hash',
    header: '해시 앞 8자',
    cell: (row) => (
      <span className="font-mono text-xs" title={row.content_hash}>
        {row.content_hash.slice(0, 8)}
      </span>
    ),
  },
  {
    key: 'occurred',
    header: '발생',
    sortable: true,
    sortKey: 'occurred_at',
    cell: (row) => formatDateTime(row.occurred_at),
  },
];

export default function AdminLocationAuditPage() {
  const [userIdInput, setUserIdInput] = useState('');
  const [fromInput, setFromInput] = useState('');
  const [toInput, setToInput] = useState('');
  const [filters, setFilters] = useState({ userId: '', from: '', to: '' });
  const sort = useServerSort('locationAudit', { key: 'log_id', order: 'desc' });

  const locationAuditQuery = useQuery({
    queryKey: queryKeys.admin.locationAudit({
      userId: filters.userId || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      limit: 100,
      ...sort.params,
    }),
    queryFn: () =>
      adminApi(apiClient).listLocationAudit({
        userId: filters.userId || undefined,
        from: filters.from || undefined,
        to: filters.to || undefined,
        limit: 100,
        ...sort.params,
      }),
  });

  const rows = locationAuditQuery.data ?? [];
  const error = locationAuditQuery.isError
    ? adminErrorText(locationAuditQuery.error, '위치 감사 로그를 불러오지 못했습니다.')
    : null;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFilters({
      userId: userIdInput.trim(),
      from: fromInput ? new Date(fromInput).toISOString() : '',
      to: toInput ? new Date(toInput).toISOString() : '',
    });
  };

  return (
    <AdminSettingsPage
      section="audit"
      title="위치 감사 로그"
      description="개인정보 보호책임자만 보는 위치 기록. 좌표는 4자리로 마스킹됩니다."
      actions={
        <Link
          href="/admin/audit"
          className="rounded-sm border border-hairline bg-canvas px-3 py-2 text-sm font-semibold text-ink"
        >
          일반 감사 로그
        </Link>
      }
    >
      {/* 세 필터 모두 제출로만 적용된다(전환 전과 동일) — form이 툴바 전체를 감싼다.
          User ID 폭은 input이 아니라 FilterField가 갖는다(Input이 `w-full`). */}
      <SettingsSection title="위치 접근 기록">
        <form onSubmit={onSubmit}>
          <FilterBar>
            <FilterField
              className="w-64 max-w-full"
              htmlFor="admin-location-user"
              label="사용자 ID"
            >
              <Input
                id="admin-location-user"
                value={userIdInput}
                onChange={(event) => setUserIdInput(event.target.value)}
                data-testid="admin-location-user"
              />
            </FilterField>
            <FilterField htmlFor="admin-location-from" label="시작">
              <Input
                id="admin-location-from"
                type="datetime-local"
                value={fromInput}
                onChange={(event) => setFromInput(event.target.value)}
                data-testid="admin-location-from"
              />
            </FilterField>
            <FilterField htmlFor="admin-location-to" label="끝">
              <Input
                id="admin-location-to"
                type="datetime-local"
                value={toInput}
                onChange={(event) => setToInput(event.target.value)}
                data-testid="admin-location-to"
              />
            </FilterField>
            <FilterActions>
              <Button type="submit" variant="outline" data-testid="admin-location-submit">
                조회
              </Button>
            </FilterActions>
          </FilterBar>
        </form>

        {error && (
          <p role="alert" className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
            <ErrorText>{error}</ErrorText>
          </p>
        )}

        <AdminTable
          columns={columns}
          serverSort={sort.serverSort}
          rows={rows}
          loading={locationAuditQuery.isLoading}
          rowKey={(row) => String(row.log_id)}
          rowTestId={(row) => `admin-location-row-${row.log_id}`}
          virtualized
          maxHeight="70dvh"
        />
      </SettingsSection>
    </AdminSettingsPage>
  );
}
