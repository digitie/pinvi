'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { SettingsSection } from '@kor-travel/ui/settings';
import { AdminSettingsPage } from '@/components/admin/AdminSettingsPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { tableLoad } from '@/lib/admin/table-load';
import { useServerSort } from '@/lib/admin/use-server-sort';
import { StorageRetentionPanel } from '@/components/admin/StorageRetentionPanel';
import { apiClient } from '@/lib/admin-api';
import { pendingProps } from '@kor-travel/ui/pending';
import { adminApi, queryKeys } from '@pinvi/api-client';
import type { AdminRetentionRun, AdminRetentionSummary } from '@pinvi/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  CheckCircle2,
  PlayCircle,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { PendingIcon } from '@/components/PendingIcon';

const displayFormatter1 = new Intl.NumberFormat('ko-KR');

const SCOPE_OPTIONS = [
  { value: 'all', label: '전체' },
  { value: 'pii', label: '개인정보' },
  { value: 'location', label: '위치 기록' },
] as const;

type RetentionScope = (typeof SCOPE_OPTIONS)[number]['value'];

const inputClass = 'h-10 rounded-sm border border-admin-control-line px-3 text-sm focus-ring';
const textareaClass =
  'min-h-20 rounded-sm border border-admin-control-line px-3 py-2 text-sm focus-ring';

function formatMetric(value: number | null | undefined) {
  return displayFormatter1.format(value ?? 0);
}

function formatDateTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '-';
}

function errorMessage(error: unknown, fallback: string) {
  return adminErrorText(error, fallback);
}

// T-345: `executing`이 `approved`(더 이상 시스템이 쓰지 않는 값) 같은 회색으로 묻히면 지난달
// 멈춘 run과 방금 시작한 run을 구분할 수 없다. 새 색상 토큰을 만들지 않고(현재 디자인 토큰에
// warning류가 없다) pulse 애니메이션으로 "진행 중"을 시각적으로 드러낸다.
const RUN_STATUS_LABEL: Partial<Record<string, string>> = {
  completed: '완료',
  dry_run: '모의 실행',
  failed: '실패',
  rolled_back: '되돌림',
  executing: '삭제 중',
};

function statusClass(status: AdminRetentionRun['status']) {
  if (status === 'completed' || status === 'dry_run') return 'bg-success-bg text-success-text';
  if (status === 'failed' || status === 'rolled_back') return 'bg-error-bg text-error-text';
  if (status === 'executing') return 'bg-surface-soft text-ink animate-pulse';
  return 'bg-surface-soft text-muted';
}

const MANUAL_DRY_RUN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// ADR-083 — 수동 실행은 24시간 안 같은 범위의 관리자 dry-run을 가리키고, 확인 문구에 그 id 앞 8자리가 들어간다.
function manualExecuteGate(
  runs: AdminRetentionRun[],
  scope: string,
  prefix: string | undefined,
): { manualDryRunId: string; expectedConfirmPhrase: string | null; confirmPrefix: string } {
  const confirmPrefix = prefix ?? 'EXECUTE RETENTION';
  const manualDryRun = findManualDryRun(runs, scope);
  // dry-run이 없으면 기대 문구가 없다(null) — 어떤 입력도 맞지 않아 실행 버튼이 잠긴다.
  return {
    manualDryRunId: manualDryRun?.run_id ?? '',
    expectedConfirmPhrase: manualDryRun
      ? `${confirmPrefix} ${manualDryRun.run_id.slice(0, 8)}`
      : null,
    confirmPrefix,
  };
}

function findManualDryRun(runs: AdminRetentionRun[], scope: string): AdminRetentionRun | null {
  const now = Date.now();
  return (
    runs.find(
      (run) =>
        run.trigger === 'admin' &&
        run.mode === 'dry_run' &&
        run.scope === scope &&
        now - Date.parse(run.created_at) < MANUAL_DRY_RUN_MAX_AGE_MS,
    ) ?? null
  );
}

function formatElapsed(startedAt: string | null | undefined): string | null {
  if (!startedAt) return null;
  const started = new Date(startedAt).getTime();
  if (Number.isNaN(started)) return null;
  const seconds = Math.max(0, Math.floor((Date.now() - started) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function nestedNumber(value: Record<string, unknown>, section: string, key: string): number | null {
  const sectionValue = value[section];
  if (!sectionValue || typeof sectionValue !== 'object' || Array.isArray(sectionValue)) return null;
  const raw = (sectionValue as Record<string, unknown>)[key];
  return typeof raw === 'number' ? raw : null;
}

function MetricBox({
  label,
  value,
  testId,
}: {
  label: string;
  value: number | string | null | undefined;
  testId?: string;
}) {
  return (
    <div className="rounded-sm border border-hairline bg-canvas p-3" data-testid={testId}>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-lg [overflow-wrap:anywhere] font-semibold text-ink">
        {typeof value === 'number' ? formatMetric(value) : (value ?? '-')}
      </div>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
      <ErrorText>{message}</ErrorText>
    </p>
  );
}

export default function AdminRetentionPage(...args: Parameters<typeof useAdminRetentionPageModel>) {
  const viewModel = useAdminRetentionPageModel(...args);
  if (viewModel.renderBranch === 'render0')
    return <AdminRetentionPageView0 viewModel={viewModel} />;
  return null;
}

function retentionQueryError(query: { isError: boolean; error: unknown }, fallback: string) {
  return query.isError ? errorMessage(query.error, fallback) : null;
}

function useAdminRetentionPageModel() {
  const queryClient = useQueryClient();
  const [dryScope, setDryScope] = useState<RetentionScope>('all');
  const [dryReason, setDryReason] = useState('');
  const [executeScope, setExecuteScope] = useState<RetentionScope>('all');
  const [executeReason, setExecuteReason] = useState('');
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const summaryQuery = useQuery({
    queryKey: queryKeys.admin.retentionSummary(),
    queryFn: () => adminApi(apiClient).getRetentionSummary(),
  });

  const sort = useServerSort('retentionRuns', { key: 'created_at', order: 'desc' });
  const runsQuery = useQuery({
    queryKey: queryKeys.admin.retentionRuns({ pageSize: 20, ...sort.params }),
    queryFn: () => adminApi(apiClient).listRetentionRuns(20, sort.params),
  });

  const summary = summaryQuery.data ?? null;
  const pii = summary?.pii_retention ?? null;
  const audit = summary?.audit_retention ?? null;
  const location = summary?.location_log_archive ?? null;
  const record = summary?.record_retention ?? null;
  const runs = runsQuery.data?.items ?? summary?.latest_runs ?? [];
  const { manualDryRunId, expectedConfirmPhrase, confirmPrefix } = manualExecuteGate(
    runs,
    executeScope,
    summary?.confirm_phrase,
  );

  // T-350: `executing` 배지 옆 경과시간(`formatElapsed`)은 렌더 시점의 `Date.now()`를 쓴다 —
  // 이 컴포넌트를 재렌더시킬 틱이 없으면 마지막 fetch 시점에 고정된 스냅샷처럼 보인다. `executing`
  // run이 있을 때만 1초마다 재렌더시켜 §5.2의 15분 stale 기준과 실제로 맞물리게 한다.
  const hasExecutingRun = runs.some((run) => run.status === 'executing');
  const [, setElapsedTick] = useState(0);
  useEffect(() => {
    if (!hasExecutingRun) return;
    const id = setInterval(() => setElapsedTick((tick) => tick + 1), 1000);
    return () => clearInterval(id);
  }, [hasExecutingRun]);

  const dryRunMutation = useMutation({
    mutationFn: () =>
      adminApi(apiClient).createRetentionDryRun({
        scope: dryScope,
        access_reason: dryReason.trim(),
      }),
    onSuccess: (run) => {
      setNotice(`${run.run_id} 모의 실행을 기록했습니다.`);
      setDryReason('');
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.retentionAll() });
    },
  });

  const executeMutation = useMutation({
    mutationFn: () =>
      adminApi(apiClient).executeRetention({
        scope: executeScope,
        access_reason: executeReason.trim(),
        confirm_phrase: confirmPhrase,
        dry_run_id: manualDryRunId,
      }),
    onSuccess: (run) => {
      setNotice(`${run.run_id} 보존 정리를 마쳤습니다.`);
      setExecuteReason('');
      setConfirmPhrase('');
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.retentionAll() });
    },
  });

  const error =
    retentionQueryError(summaryQuery, '보존 요약을 불러오지 못했습니다.') ??
    retentionQueryError(dryRunMutation, '보존 모의 실행을 기록하지 못했습니다.') ??
    retentionQueryError(executeMutation, '보존 정리를 실행하지 못했습니다.');

  const refresh = () => {
    setNotice(null);
    void queryClient.invalidateQueries({ queryKey: queryKeys.admin.retentionAll() });
  };

  const submitDryRun = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    dryRunMutation.mutate();
  };

  const submitExecute = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    executeMutation.mutate();
  };

  const columns = useMemo<AdminTableColumn<AdminRetentionRun>[]>(
    () => [
      {
        key: 'run',
        header: '실행',
        sortable: true,
        sortKey: 'created_at',
        cell: (run) => (
          <div>
            <div className="font-mono text-xs">{run.run_id}</div>
            <div className="text-xs text-muted">{formatDateTime(run.created_at)}</div>
          </div>
        ),
      },
      {
        key: 'mode',
        header: '방식',
        sortable: true,
        cell: (run) =>
          `${run.mode === 'dry_run' ? '모의 실행' : '실제 삭제'} / ${SCOPE_OPTIONS.find(({ value }) => value === run.scope)?.label ?? run.scope}`,
      },
      {
        key: 'status',
        header: '상태',
        sortable: true,
        cell: (run) => {
          const elapsed = run.status === 'executing' ? formatElapsed(run.started_at) : null;
          return (
            <div className="flex flex-col gap-0.5">
              <span
                className={`w-fit rounded-sm px-2 py-1 text-xs font-semibold ${statusClass(run.status)}`}
              >
                {RUN_STATUS_LABEL[run.status] ?? run.status}
              </span>
              {/* §5.2의 15분 stale 기준과 시각적으로 맞물리게 경과 시간을 보여준다(T-345). */}
              {elapsed && <span className="text-xs text-muted">{elapsed} 경과</span>}
            </div>
          );
        },
      },
      {
        key: 'result',
        header: '결과',
        cell: (run) => {
          const anonymized = nestedNumber(run.result, 'pii', 'anonymized_users');
          const archived = nestedNumber(run.result, 'location', 'archived_rows');
          if (run.status === 'failed' && run.error_message) {
            return (
              <p
                className="max-w-xs whitespace-normal break-words text-xs text-error-text"
                title={run.error_message}
              >
                {run.error_message}
              </p>
            );
          }
          if (anonymized === null && archived === null) return '-';
          return (
            <div className="text-xs">
              <div>개인정보 {formatMetric(anonymized)}</div>
              <div>위치 기록 {formatMetric(archived)}</div>
            </div>
          );
        },
      },
      {
        key: 'actor',
        header: '실행한 사람',
        cell: (run) =>
          run.trigger === 'schedule' ? (
            <span className="text-xs">예약 {run.schedule_date ?? ''}</span>
          ) : (
            <span className="font-mono text-xs">{run.actor_user_id}</span>
          ),
      },
    ],
    [],
  );

  const executeDisabled =
    !summary?.execute_enabled ||
    executeMutation.isPending ||
    !executeReason.trim() ||
    confirmPhrase !== expectedConfirmPhrase;

  return {
    renderBranch: 'render0' as const,
    audit,
    columns,
    sort,
    confirmPhrase,
    dryReason,
    dryRunMutation,
    dryScope,
    error,
    executeDisabled,
    executeMutation,
    executeReason,
    executeScope,
    confirmPrefix,
    expectedConfirmPhrase,
    location,
    notice,
    pii,
    record,
    refresh,
    runs,
    runsQuery,
    setConfirmPhrase,
    setDryReason,
    setDryScope,
    setExecuteReason,
    setExecuteScope,
    submitDryRun,
    submitExecute,
    summary,
    summaryQuery,
  };
}

// ADR-083 — 예약 파기는 가장 최근 예약 dry-run 영수증을 관리자가 승인하고 24시간이 지나야 실제로 지운다.
function useRetentionRunAction(action: (runId: string, accessReason: string) => Promise<unknown>) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const mutation = useMutation({
    mutationFn: (runId: string) => action(runId, reason.trim()),
    onSuccess: () => {
      setReason('');
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.retentionAll() });
    },
  });
  return { reason, setReason, mutation };
}

function scheduledDryRunSummary(run: AdminRetentionRun): string {
  const record = (run.candidate_snapshot?.record_retention ?? {}) as Record<string, unknown>;
  const count = (key: string) => formatMetric(Number(record[key] ?? 0));
  const kept =
    Number(record.withdrawn_shared_pois_kept ?? 0) +
    Number(record.withdrawn_shared_attachments_kept ?? 0);
  return `${run.schedule_date ?? ''} 모의 실행 · 탈퇴 회원 ${count('withdrawn_users')}명 · 이전 ${count(
    'withdrawn_trips_to_transfer',
  )} · 휴지통 ${count('withdrawn_trips_to_trash')} · 보류 ${count(
    'withdrawn_trips_held',
  )} · 동행 초대 ${count('withdrawn_join_invites')} · 참여 요청 ${count('withdrawn_join_requests')} · 남는 공유 콘텐츠 ${formatMetric(kept)} · 관리자 로그인 기록 ${count(
    'expired_admin_auth_events',
  )} · 처리 끝난 위치 대기열 ${count('expired_location_outbox')}`;
}

function RetentionReasonAction({
  run,
  label,
  reasonLabel,
  failure,
  testId,
  primary,
  action,
}: {
  run: AdminRetentionRun;
  label: string;
  reasonLabel: string;
  failure: string;
  testId: string;
  primary: boolean;
  action: (runId: string, accessReason: string) => Promise<unknown>;
}) {
  const { reason, setReason, mutation } = useRetentionRunAction(action);
  const buttonClass = primary
    ? 'bg-cta hover:bg-cta-hover text-on-primary'
    : 'border border-hairline text-ink hover:bg-surface-soft';
  return (
    <div className="mt-3 space-y-2">
      <textarea
        aria-label={reasonLabel}
        className={`${textareaClass} w-full`}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      {mutation.error && <ErrorBox message={errorMessage(mutation.error, failure)} />}
      <button
        type="button"
        disabled={!mutation.isPending && !reason.trim()}
        {...pendingProps(mutation.isPending)}
        onClick={() => mutation.mutate(run.run_id)}
        className={`inline-flex h-10 items-center gap-2 rounded-sm px-4 text-sm font-semibold disabled:opacity-50 aria-disabled:cursor-wait ${buttonClass}`}
        data-testid={testId}
      >
        <PendingIcon pending={mutation.isPending} icon={ShieldCheck} className="h-4 w-4" />
        {label}
      </button>
    </div>
  );
}

function ScheduledRetentionApproval({
  runs,
  summary,
}: {
  runs: AdminRetentionRun[];
  summary: AdminRetentionSummary | null | undefined;
}) {
  const latest = runs.find((run) => run.trigger === 'schedule');
  const pending = latest?.mode === 'dry_run' && latest.status === 'dry_run' ? latest : null;
  const approved = runs.find((run) => run.trigger === 'schedule' && run.status === 'approved');
  const api = adminApi(apiClient);
  const state = summary?.schedule_approved_at
    ? `승인됨 ${formatDateTime(summary.schedule_approved_at)} — 승인 24시간 뒤부터 매일 실제로 파기합니다.`
    : '승인 전입니다. 예약 실행은 매일 모의 실행 기록만 남깁니다.';
  return (
    <SettingsSection title="예약 파기 승인">
      <p className="text-sm text-muted" data-testid="admin-retention-approval-state">
        {state}
      </p>
      {approved && (
        <RetentionReasonAction
          run={approved}
          label="승인 해제"
          reasonLabel="승인 해제 사유"
          failure="승인 해제에 실패했습니다."
          testId="admin-retention-revoke"
          primary={false}
          action={(runId, accessReason) =>
            api.revokeScheduledRetention(runId, { access_reason: accessReason })
          }
        />
      )}
      {pending && (
        <>
          <p className="mt-3 text-sm text-ink">{scheduledDryRunSummary(pending)}</p>
          <RetentionReasonAction
            run={pending}
            label="이 모의 실행을 승인"
            reasonLabel="승인 사유"
            failure="승인에 실패했습니다."
            testId="admin-retention-approve"
            primary
            action={(runId, accessReason) =>
              api.approveScheduledRetention(runId, { access_reason: accessReason })
            }
          />
        </>
      )}
    </SettingsSection>
  );
}

type AdminRetentionPageView0Model = Extract<
  ReturnType<typeof useAdminRetentionPageModel>,
  { renderBranch: 'render0' }
>;
function AdminRetentionPageView0({ viewModel }: { viewModel: AdminRetentionPageView0Model }) {
  const {
    columns,
    confirmPrefix,
    error,
    notice,
    refresh,
    runs,
    runsQuery,
    sort,
    summary,
    summaryQuery,
  } = viewModel;
  return (
    <AdminSettingsPage
      section="retention"
      title="보존 정책"
      description="개인정보 보존 기간 정리와 위치 기록 보관 상태"
      actions={
        <button
          type="button"
          onClick={refresh}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline px-3 text-sm font-semibold text-ink hover:bg-surface-soft"
          data-testid="admin-retention-refresh"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          새로고침
        </button>
      }
    >
      {notice && (
        <p className="rounded-sm bg-success-bg px-3 py-2 text-sm text-success-text">{notice}</p>
      )}
      {error && <ErrorBox message={error} />}

      <StorageRetentionPanel />
      <SettingsSection title="실행 게이트">
        <div className="grid gap-3 text-sm sm:grid-cols-4" data-testid="admin-retention-summary">
          <MetricBox
            label="실제 삭제"
            value={summary?.execute_enabled ? '켬' : '끔'}
            testId="admin-retention-execute-enabled"
          />
          <MetricBox
            label="자동 실행(매일)"
            value={summary?.auto_execute_enabled ? '켬' : '끔'}
            testId="admin-retention-auto-enabled"
          />
          <MetricBox label="확인 문구" value={`${confirmPrefix} <모의 실행 id 앞 8자리>`} />
          <MetricBox label="집계 시각" value={formatDateTime(summary?.generated_at)} />
        </div>
        {!summary?.execute_enabled && (
          <p className="mt-3 rounded-sm bg-surface-soft p-3 text-sm text-muted">
            `PINVI_RETENTION_EXECUTE_ENABLED=false`
          </p>
        )}
      </SettingsSection>

      <ScheduledRetentionApproval runs={runs} summary={summary} />

      <AdminRetentionPageSection0_0 viewModel={viewModel} />

      <AdminRetentionPageSection0_1 viewModel={viewModel} />

      <SettingsSection title="실행 이력">
        <AdminTable
          columns={columns}
          serverSort={sort.serverSort}
          rows={runs}
          rowKey={(run) => run.run_id}
          {...tableLoad(runsQuery, '보존 실행 기록을 불러오지 못했습니다')}
          loading={summaryQuery.isPending || runsQuery.isPending}
          empty="실행 기록이 없습니다."
          rowTestId={(run) => `admin-retention-row-${run.run_id}`}
        />
      </SettingsSection>
    </AdminSettingsPage>
  );
}

function AdminRetentionPageSection0_0({ viewModel }: { viewModel: AdminRetentionPageView0Model }) {
  const { audit, location, pii, record } = viewModel;
  return (
    <SettingsSection title="대상 요약">
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="rounded-sm border border-hairline p-3">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            개인정보
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <MetricBox
              label="삭제 대상"
              value={pii?.total_candidates}
              testId="admin-retention-pii-total"
            />
            <MetricBox label="탈퇴한 사용자" value={pii?.deleted_user_pii_candidates} />
            <MetricBox
              label="세션"
              value={pii ? pii.old_revoked_sessions + pii.old_expired_sessions : undefined}
            />
          </div>
          <div className="mt-3 grid gap-2 text-xs text-muted sm:grid-cols-2">
            <div>만료된 로그인 시도 {formatMetric(pii?.expired_oauth_login_states)}</div>
            <div>만료된 모바일 로그인 {formatMetric(pii?.expired_mobile_oauth_exchanges)}</div>
            <div>탈퇴자의 동행 초대 {formatMetric(record?.withdrawn_join_invites)}</div>
            <div>탈퇴자의 참여 요청 {formatMetric(record?.withdrawn_join_requests)}</div>
            <div>제외한 관리 계정 {formatMetric(pii?.excluded_privileged_deleted_users)}</div>
          </div>
        </div>

        <div className="rounded-sm border border-hairline p-3">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
            <ScrollText className="h-4 w-4" aria-hidden="true" />
            감사 기록 보존
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <MetricBox
              label="지우지 않는 기록"
              value={audit?.admin_audit_pii_over_retention}
              testId="admin-retention-audit-total"
            />
            <MetricBox label="보존 일수" value={audit?.audit_retention_days} />
          </div>
          <div className="mt-3 grid gap-2 text-xs text-muted">
            <div>기준 시각 {formatDateTime(audit?.audit_cutoff)}</div>
            <div>정책 {audit?.policy ?? '-'}</div>
          </div>
        </div>

        <div className="rounded-sm border border-hairline p-3">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
            <Archive className="h-4 w-4" aria-hidden="true" />
            위치 기록 보관
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <MetricBox
              label="삭제 대상"
              value={location?.total_candidates}
              testId="admin-retention-location-total"
            />
            <MetricBox label="남은 활성 기록" value={location?.active_rows_after_cutoff} />
            <MetricBox
              label="보내기 대기"
              value={`${formatMetric(location?.pending_outbox_before_cutoff)} / ${formatMetric(
                location?.pending_outbox_total,
              )}`}
            />
          </div>
          <div className="mt-3 grid gap-2 text-xs text-muted sm:grid-cols-2">
            <div>기준 시각 {formatDateTime(location?.archive_cutoff)}</div>
            <div data-testid="admin-retention-outbox-processed">
              처리 끝난 대기열(파기 대상) {formatMetric(record?.expired_location_outbox)}
            </div>
            <div data-testid="admin-retention-outbox-pending">
              처리 못 한 대기열(남김) {formatMetric(location?.pending_outbox_total)}
              {location?.oldest_pending_outbox_at
                ? ` · 가장 오래된 것 ${formatDateTime(location.oldest_pending_outbox_at)}`
                : ''}
            </div>
            <div>
              대기열 때문에 막힘 {location?.archive_blocked_by_pending_outbox ? '예' : '아니요'}
            </div>
            <div>마지막 기록 번호 {location?.archive_tail_log_id ?? '-'}</div>
            <div>
              이어짐 확인{' '}
              {location?.chain_bridge_required
                ? location.bridge_anchor_matches
                  ? '맞음'
                  : '다름'
                : '필요 없음'}
            </div>
          </div>
        </div>
      </div>
    </SettingsSection>
  );
}

function AdminRetentionPageSection0_1({ viewModel }: { viewModel: AdminRetentionPageView0Model }) {
  const {
    confirmPhrase,
    dryReason,
    dryRunMutation,
    dryScope,
    executeDisabled,
    executeMutation,
    executeReason,
    executeScope,
    expectedConfirmPhrase,
    setConfirmPhrase,
    setDryReason,
    setDryScope,
    setExecuteReason,
    setExecuteScope,
    submitDryRun,
    submitExecute,
  } = viewModel;
  return (
    <SettingsSection title="작업">
      <div className="grid gap-4 lg:grid-cols-2">
        <form className="space-y-3" onSubmit={submitDryRun}>
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            모의 실행
          </div>
          <select
            aria-label="모의 실행 범위"
            className={inputClass}
            value={dryScope}
            onChange={(event) => setDryScope(event.target.value as RetentionScope)}
          >
            {SCOPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <textarea
            aria-label="모의 실행 사유"
            className={`${textareaClass} w-full`}
            value={dryReason}
            onChange={(event) => setDryReason(event.target.value)}
          />
          <button
            type="submit"
            disabled={!dryRunMutation.isPending && !dryReason.trim()}
            {...pendingProps(dryRunMutation.isPending)}
            className="inline-flex h-10 items-center gap-2 rounded-sm bg-cta hover:bg-cta-hover px-4 text-sm font-semibold text-on-primary disabled:opacity-50 aria-disabled:cursor-wait"
            data-testid="admin-retention-dry-run"
          >
            <PendingIcon
              pending={dryRunMutation.isPending}
              icon={CheckCircle2}
              className="h-4 w-4"
            />
            모의 실행 기록
          </button>
        </form>

        <form className="space-y-3" onSubmit={submitExecute}>
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            실제 삭제
          </div>
          <select
            aria-label="실제 삭제 범위"
            className={inputClass}
            value={executeScope}
            onChange={(event) => setExecuteScope(event.target.value as RetentionScope)}
          >
            {SCOPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <textarea
            aria-label="실제 삭제 사유"
            className={`${textareaClass} w-full`}
            value={executeReason}
            onChange={(event) => setExecuteReason(event.target.value)}
          />
          <p className="text-xs text-muted" data-testid="admin-retention-execute-dry-run">
            {expectedConfirmPhrase === null
              ? '같은 범위로 24시간 안에 기록한 모의 실행이 먼저 필요합니다.'
              : `확인 문구: ${expectedConfirmPhrase}`}
          </p>
          <input
            aria-label="확인 문구"
            className={`${inputClass} w-full font-mono`}
            value={confirmPhrase}
            onChange={(event) => setConfirmPhrase(event.target.value)}
          />
          <button
            type="submit"
            disabled={!executeMutation.isPending && executeDisabled}
            {...pendingProps(executeMutation.isPending)}
            className="inline-flex h-10 items-center gap-2 rounded-sm bg-error-text px-4 text-sm font-semibold text-on-primary disabled:opacity-50 aria-disabled:cursor-wait"
            data-testid="admin-retention-execute"
          >
            <PendingIcon pending={executeMutation.isPending} icon={Trash2} className="h-4 w-4" />
            실제 삭제
          </button>
        </form>
      </div>
    </SettingsSection>
  );
}
