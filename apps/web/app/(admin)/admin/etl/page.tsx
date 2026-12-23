'use client';

import { AdminPage, Section } from '@/components/admin/AdminPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { FilterBar, FilterField } from '@/components/admin/filter-bar';
import { NativeSelect } from '@/components/admin/ui/native-select';
import { NativeSelectOption } from '@/components/admin/ui/native-select-option';
import { DagsterConsole } from '@/components/admin/DagsterConsole';
import { PinviStatusPanels } from '@/components/admin/OpsSystemPanels';
import { opsFailure } from '@/lib/admin-ops';
import { apiClient } from '@/lib/admin-api';
import {
  ApiError,
  adminApi,
  queryKeys,
  type AdminProviderImportJobListParams,
} from '@pinvi/api-client';
import type { AdminProviderImportJobRecord } from '@pinvi/schemas';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Activity, GitBranch, RefreshCw } from 'lucide-react';
import { useId, useMemo, useState } from 'react';

const IMPORT_JOB_STATUS_OPTIONS = [
  { value: 'all', label: '전체' },
  { value: 'queued', label: '대기' },
  { value: 'running', label: '실행 중' },
  { value: 'done', label: '완료' },
  { value: 'failed', label: '실패' },
  { value: 'cancelled', label: '취소' },
] as const;

const STATUS_LABEL: Record<string, string> = {
  queued: '대기',
  running: '실행 중',
  done: '완료',
  failed: '실패',
  cancelled: '취소',
  ok: '정상',
  degraded: '주의',
  down: '중단',
  unknown: '미확인',
  unavailable: '미가용',
  error: '오류',
};

function formatDateTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '—';
}

function statusLabel(value: string | null | undefined) {
  return value ? (STATUS_LABEL[value] ?? value) : '—';
}

function formatMetric(value: number | null | undefined) {
  return typeof value === 'number' ? value.toLocaleString('ko-KR') : '—';
}

function progressLabel(value: number | null | undefined) {
  if (typeof value !== 'number') return '—';
  return `${value}%`;
}

function ErrorBox({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
      {message}
    </p>
  );
}

export default function AdminEtlPage(...args: Parameters<typeof useAdminEtlPageModel>) {
  const viewModel = useAdminEtlPageModel(...args);
  if (viewModel.renderBranch === 'render0') return <AdminEtlPageView0 viewModel={viewModel} />;
  return null;
}

function useAdminEtlPageModel() {
  const scope = useId();
  const [statusFilter, setStatusFilter] =
    useState<(typeof IMPORT_JOB_STATUS_OPTIONS)[number]['value']>('running');

  const importJobParams = useMemo<AdminProviderImportJobListParams>(
    () => ({
      status: statusFilter === 'all' ? undefined : statusFilter,
      pageSize: 50,
    }),
    [statusFilter],
  );

  const summaryQuery = useQuery({
    queryKey: [...queryKeys.admin.etlSummary(), scope],
    queryFn: ({ signal }) =>
      adminApi(apiClient)
        .getEtlSummary({ signal })
        .catch((error) => opsFailure(error, signal)),
    retry: 1,
    gcTime: 0,
  });

  const jobsQuery = useQuery({
    queryKey: [...queryKeys.admin.providerImportJobs(importJobParams), scope],
    queryFn: ({ signal }) =>
      adminApi(apiClient)
        .listProviderImportJobs(importJobParams)
        .catch((error) => opsFailure(error, signal)),
    gcTime: 0,
    placeholderData: keepPreviousData,
  });

  const summary = summaryQuery.data ?? null;
  const importJobs = jobsQuery.data?.items ?? [];
  const summaryError = summaryQuery.isError
    ? summaryQuery.error instanceof ApiError
      ? summaryQuery.error.message
      : 'ETL 요약 조회에 실패했습니다.'
    : null;
  const jobsError = jobsQuery.isError
    ? jobsQuery.error instanceof ApiError
      ? jobsQuery.error.message
      : 'import job 조회에 실패했습니다.'
    : null;

  const columns: AdminTableColumn<AdminProviderImportJobRecord>[] = [
    {
      key: 'job',
      header: 'job',
      sortable: true,
      sortValue: (item) => item.job_id,
      cell: (item) => (
        <div>
          <div className="break-all font-mono text-xs">{item.job_id}</div>
          <div className="text-xs text-muted">
            대표 {item.projected_job_kind} · {item.projected_job_id}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: '상태',
      sortable: true,
      sortValue: (item) => item.status,
      cell: (item) => (
        <div>
          <div>{statusLabel(item.status)}</div>
          <div className="text-xs text-muted">
            대표 job {statusLabel(item.projected_job_status)}
          </div>
        </div>
      ),
    },
    {
      key: 'progress',
      header: '진행',
      sortable: true,
      sortValue: (item) => item.progress ?? 0,
      cell: (item) => (
        <div>
          <div>{progressLabel(item.progress)}</div>
          <div className="text-xs text-muted">
            대표 job {progressLabel(item.projected_job_progress)}
          </div>
        </div>
      ),
      align: 'right',
    },
    {
      key: 'stage',
      header: 'stage',
      sortable: true,
      sortValue: (item) => item.current_stage ?? '',
      cell: (item) => item.current_stage ?? '—',
    },
    {
      key: 'created_at',
      header: '생성',
      sortable: true,
      sortValue: (item) => new Date(item.created_at).getTime(),
      cell: (item) => formatDateTime(item.created_at),
    },
    {
      key: 'finished_at',
      header: '완료',
      sortable: true,
      sortValue: (item) => (item.finished_at ? new Date(item.finished_at).getTime() : 0),
      cell: (item) => formatDateTime(item.finished_at),
    },
  ];

  return {
    renderBranch: 'render0' as const,
    columns,
    importJobs,
    jobsError,
    jobsQuery,
    setStatusFilter,
    statusFilter,
    summary,
    summaryError,
    summaryQuery,
  };
}

type AdminEtlPageView0Model = Extract<
  ReturnType<typeof useAdminEtlPageModel>,
  { renderBranch: 'render0' }
>;
function AdminEtlPageView0({ viewModel }: { viewModel: AdminEtlPageView0Model }) {
  const {
    columns,
    importJobs,
    jobsError,
    jobsQuery,
    setStatusFilter,
    statusFilter,
    summary,
    summaryError,
    summaryQuery,
  } = viewModel;
  return (
    <AdminPage
      title="ETL"
      description="Pinvi app ETL(공용 운영 콘솔)과 kor-travel-map provider ETL 실행 상태"
      actions={
        <button
          type="button"
          onClick={() => {
            void summaryQuery.refetch();
            void jobsQuery.refetch();
          }}
          className="inline-flex items-center gap-1 rounded-sm border border-hairline px-3 py-1 text-sm"
          data-testid="admin-etl-refresh"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          갱신
        </button>
      }
    >
      <FilterBar>
        <FilterField htmlFor="admin-etl-import-status-filter" label="import job 상태">
          <NativeSelect
            id="admin-etl-import-status-filter"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
            data-testid="admin-etl-import-status-filter"
          >
            {IMPORT_JOB_STATUS_OPTIONS.map((item) => (
              <NativeSelectOption key={item.value} value={item.value}>
                {item.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FilterField>
        <span className="ml-auto text-xs text-muted">
          {summary?.generated_at ? `요약 ${formatDateTime(summary.generated_at)}` : '요약 대기'}
        </span>
      </FilterBar>

      {summaryError && <ErrorBox message={summaryError} />}

      <div className="grid gap-4">
        {/* PinVi Dagster: 공용 개요·카탈로그(등록부 대조 `registered`·`missing`·Dagster 버전)·스케줄 보드. */}
        <Section title="Pinvi Dagster">
          <DagsterConsole />
        </Section>

        {/* outbox·PII·감사 보존·위치 로그 archive dry-run 요약 — `{ops}/panels` + 공용 `OpsStatusPanels`. */}
        <Section title="Pinvi 운영 요약">
          <PinviStatusPanels />
        </Section>

        <AdminEtlPageSection0_0 viewModel={viewModel} />
      </div>

      {jobsError && <ErrorBox message={jobsError} />}

      {/* Map은 공용 `{ops}/work-items`를 아직 내지 않는다 — import job 표는 옛 Map 투영(`/admin/provider-import-jobs`)을
          그대로 쓴다(ops-console-parity §4 PinVi 2의 `WorkItemList` 중계는 Map 이관 뒤). */}
      <Section
        title={
          <span className="flex items-center gap-2">
            <Activity className="h-4 w-4" aria-hidden="true" />
            Provider import jobs
          </span>
        }
      >
        <AdminTable
          columns={columns}
          rows={importJobs}
          loading={jobsQuery.isLoading}
          rowKey={(item) => item.job_id}
          rowTestId={(item) => `admin-etl-import-row-${item.job_id}`}
          empty="조회된 import job이 없습니다."
        />
      </Section>
    </AdminPage>
  );
}

function AdminEtlPageSection0_0({ viewModel }: { viewModel: AdminEtlPageView0Model }) {
  const { summary } = viewModel;
  return (
    <Section title="kor-travel-map Dagster">
      <div className="grid gap-3 text-sm sm:grid-cols-6">
        <div data-testid="admin-etl-kmap-dagster-status">
          <div className="text-xs text-muted">Dagster</div>
          <div className="font-semibold">{statusLabel(summary?.kor_travel_map.dagster_status)}</div>
          <div className="text-xs text-muted">{statusLabel(summary?.kor_travel_map.status)}</div>
        </div>
        <div data-testid="admin-etl-kmap-features">
          <div className="text-xs text-muted">features</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.features_total)}
          </div>
        </div>
        <div data-testid="admin-etl-kmap-source-records">
          <div className="text-xs text-muted">source records</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.source_records_total)}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted">providers</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.provider_dataset_count)}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted">active operations</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.active_operations)}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted">failed 24h</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.failed_operations_24h)}
          </div>
        </div>
      </div>
      {Object.keys(summary?.kor_travel_map.operations_by_status ?? {}).length ? (
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">
          {Object.entries(summary?.kor_travel_map.operations_by_status ?? {}).map(
            ([status, count]) => (
              <span key={status} className="rounded-sm bg-surface-soft px-2 py-1">
                {statusLabel(status)} {formatMetric(count)}
              </span>
            ),
          )}
        </div>
      ) : null}
      {summary?.kor_travel_map.dagster_errors.length ? (
        <ul className="mt-4 space-y-1 text-xs text-error-text">
          {summary.kor_travel_map.dagster_errors.map((error) => (
            <li key={`dagster-${error}`}>Dagster: {error}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-5">
        <div data-testid="admin-etl-kmap-repositories">
          <div className="text-xs text-muted">repositories</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.repository_count)}
          </div>
        </div>
        <div data-testid="admin-etl-kmap-jobs">
          <div className="text-xs text-muted">jobs</div>
          <div className="font-semibold">{formatMetric(summary?.kor_travel_map.job_count)}</div>
        </div>
        <div data-testid="admin-etl-kmap-assets">
          <div className="text-xs text-muted">assets</div>
          <div className="font-semibold">{formatMetric(summary?.kor_travel_map.asset_count)}</div>
        </div>
        <div>
          <div className="text-xs text-muted">schedules</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.schedule_count)}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted">failures</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.provider_failure_count)}
          </div>
        </div>
      </div>
      {summary?.kor_travel_map.errors.length ? (
        <ul className="mt-4 space-y-1 text-xs text-error-text">
          {summary.kor_travel_map.errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4">
        <h3 className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-muted">
          <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
          Recent runs
        </h3>
        <ul className="space-y-2 text-sm">
          {(summary?.kor_travel_map.recent_runs ?? []).slice(0, 5).map((run) => (
            <li key={run.run_id} className="rounded-sm bg-surface-soft p-2">
              <div className="font-mono text-xs">{run.job_name ?? run.run_id}</div>
              <div className="text-xs text-muted">{statusLabel(run.status)}</div>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
