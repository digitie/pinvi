'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { Section } from '@/components/admin/AdminPage';
import { apiClient } from '@/lib/admin-api';
import { opsFailure } from '@/lib/admin-ops';
import { adminApi, queryKeys } from '@pinvi/api-client';
import { useQuery } from '@tanstack/react-query';
import { GitBranch } from 'lucide-react';
import { adminFixedErrorText } from '@/lib/errorText';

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

function statusLabel(value: string | null | undefined) {
  return value ? (STATUS_LABEL[value] ?? value) : '—';
}

function formatMetric(value: number | null | undefined) {
  return typeof value === 'number' ? value.toLocaleString('ko-KR') : '—';
}

/** Map 쪽 Dagster와 최근 실행. 없어진 ETL 화면에서 옮겼다. */
export function MapEtlSummary() {
  const {
    data: summary,
    isError,
    error,
  } = useQuery({
    queryKey: queryKeys.admin.etlSummary(),
    queryFn: ({ signal }) =>
      adminApi(apiClient)
        .getEtlSummary({ signal })
        .catch((error) => opsFailure(error, signal)),
    gcTime: 0,
    retry: 1,
  });
  if (isError)
    return (
      <p role="alert" className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
        <ErrorText>{adminFixedErrorText(error, '지도 수집 요약을 불러오지 못했습니다.')}</ErrorText>
      </p>
    );
  return (
    <Section title="지도 수집 요약">
      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-6">
        <div data-testid="admin-etl-kmap-dagster-status">
          <div className="text-xs text-muted">Dagster</div>
          <div className="font-semibold">{statusLabel(summary?.kor_travel_map.dagster_status)}</div>
          <div className="text-xs text-muted">{statusLabel(summary?.kor_travel_map.status)}</div>
        </div>
        <div data-testid="admin-etl-kmap-features">
          <div className="text-xs text-muted">Feature</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.features_total)}
          </div>
        </div>
        <div data-testid="admin-etl-kmap-source-records">
          <div className="text-xs text-muted">원천 기록</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.source_records_total)}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted">데이터셋</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.provider_dataset_count)}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted">실행 중</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.active_operations)}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted">24시간 실패</div>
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
      <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
        <div data-testid="admin-etl-kmap-repositories">
          <div className="text-xs text-muted">저장소</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.repository_count)}
          </div>
        </div>
        <div data-testid="admin-etl-kmap-jobs">
          <div className="text-xs text-muted">작업</div>
          <div className="font-semibold">{formatMetric(summary?.kor_travel_map.job_count)}</div>
        </div>
        <div data-testid="admin-etl-kmap-assets">
          <div className="text-xs text-muted">자산</div>
          <div className="font-semibold">{formatMetric(summary?.kor_travel_map.asset_count)}</div>
        </div>
        <div>
          <div className="text-xs text-muted">예약</div>
          <div className="font-semibold">
            {formatMetric(summary?.kor_travel_map.schedule_count)}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted">제공기관 실패</div>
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
        <h3 className="mb-2 flex items-center gap-1 text-xs font-semibold text-muted">
          <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
          최근 실행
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
