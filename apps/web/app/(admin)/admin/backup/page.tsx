'use client';

import { SettingsSection } from '@kor-travel/ui/settings';
import { AdminSettingsPage } from '@/components/admin/AdminSettingsPage';
import { apiClient } from '@/lib/admin-api';
import {
  BACKUP_RECORD_ROLE,
  createSyncRestoreBridge,
  toCommonRestorePlan,
} from '@/lib/admin/backupRestoreBridge';
import { PINVI_BACKUP_STATE_LABELS, backupStateFilterOptions } from '@/lib/admin/backupStateLabels';
import { pendingProps } from '@/lib/pending';
import {
  BackupHistoryTable,
  RestoreSwapDialog,
  type BackupExtraColumn,
  type BackupHeaderLabels,
} from '@kor-travel/ui/backup-restore';
import type {
  BackupRecord,
  RestoreExecuteRequest,
  RestorePlan,
  RestoreRun,
} from '@kor-travel/ui/backup-restore-model';
import { ApiError, adminApi, queryKeys } from '@pinvi/api-client';
import type { AdminBackupRecord } from '@pinvi/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DatabaseBackup, Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';

const displayFormatter1 = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  dateStyle: 'medium',
  timeStyle: 'short',
});

const restoreHotswapUiEnabled = process.env.NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED === '1';
const recordListLimit = 50;
// SPEC V8 RPO 24h — 최신 백업이 30시간(1.25배)을 넘으면 공용 이력 표가 신선도 경고를 낸다.
const expectedIntervalHours = { [BACKUP_RECORD_ROLE]: 24 };
const recordsQueryKey = queryKeys.admin.backupRecords({ limit: recordListLimit });

function formatDateTime(value: string) {
  return displayFormatter1.format(new Date(value));
}

// 대화가 닫혀 있을 때(대상 없음)의 자리표시. 닫힌 대화는 이 함수들을 부르지 않는다.
const noRestoreTarget = () => Promise.reject(new Error('restore target is missing'));
const noRestorePlan: () => Promise<RestorePlan> = noRestoreTarget;
const noRestoreExecute: (request: RestoreExecuteRequest) => Promise<{ run_id: string }> =
  noRestoreTarget;
const noRestoreRun: (runId: string) => Promise<RestoreRun> = noRestoreTarget;

function recordFilename(record: BackupRecord) {
  return record.labels.filename ?? `${record.backup_id}.dump`;
}

/** 크기는 예전 PinVi 표기(1024 단위 B·KB·MB·GB, 소수 한 자리)를 지킨다(common 기본은 KiB·천 단위 쉼표). */
function formatSize(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return '없음';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

// common consumers §13(PinVi): 파일 이름은 앱 전용 열(칸 안 testid를 e2e가 찾는다), 나머지는 표준 열.
const backupColumns = ['filename', 'created_at', 'size', 'state', 'sha256'] as const;
const backupExtraColumns: readonly BackupExtraColumn<BackupRecord>[] = [
  {
    id: 'filename',
    header: '파일',
    cell: (record) => (
      <span className="font-mono text-xs" data-testid="admin-backup-filename">
        {recordFilename(record)}
      </span>
    ),
    sortValue: recordFilename,
  },
];
const backupHeaderLabels: BackupHeaderLabels = {
  created_at: '생성',
  sha256: 'sha256',
  actions: 'restore',
};
const backupRowTestId = (record: BackupRecord) => `admin-backup-row-${recordFilename(record)}`;
const backupSortTestId = (key: string) => `admin-table-sort-${key === 'state' ? 'status' : key}`;

/* Hallmark · component: data-table + dialog(admin, destructive) · design-system: common ui
 * 이력 표와 복원 대화는 공용 `@kor-travel/ui/backup-restore`가 그린다(common backup-restore §8·§9).
 * PinVi 고유 표시(파일 이름·복원 버튼)는 `renderActions` 슬롯으로 넣고, 스키마 교체 실행은
 * 서버 계획(`/restore-hotswap/plan`)과 동기 실행 API를 잇는 어댑터(`backupRestoreBridge`)가 맡는다. */
export default function AdminBackupPage() {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('정기 수동 점검');
  const [recordQuery, setRecordQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AdminBackupRecord['state']>('all');
  const [message, setMessage] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [restoreRecord, setRestoreRecord] = useState<BackupRecord | null>(null);

  const recordsQuery = useQuery({
    queryKey: recordsQueryKey,
    queryFn: () => adminApi(apiClient).listBackupRecords(recordListLimit),
  });

  const createMutation = useMutation({
    mutationFn: (access_reason: string) =>
      adminApi(apiClient).createBackupSnapshot({ access_reason }),
    onSuccess: () => {
      setMessage('수동 백업 snapshot을 생성했습니다.');
      setCreateError(null);
      // 이력은 서버가 공용 BackupRecord 형식으로 만든다 — 낙관적 삽입 대신 다시 읽는다.
      void queryClient.invalidateQueries({ queryKey: recordsQueryKey });
    },
    onError: (err) => {
      setCreateError(err instanceof ApiError ? err.message : '수동 백업을 시작하지 못했습니다.');
    },
  });

  const listError = recordsQuery.isError
    ? recordsQuery.error instanceof ApiError
      ? recordsQuery.error.message
      : '백업 snapshot을 불러오지 못했습니다.'
    : null;
  const error = createError ?? listError;
  const records = useMemo<BackupRecord[]>(() => recordsQuery.data ?? [], [recordsQuery.data]);
  const filteredRecords = useMemo(() => {
    const query = recordQuery.trim().toLowerCase();
    return records.filter((record) => {
      if (statusFilter !== 'all' && record.state !== statusFilter) return false;
      if (!query) return true;
      return (
        recordFilename(record).toLowerCase().includes(query) ||
        record.backup_id.toLowerCase().includes(query) ||
        (record.sha256?.toLowerCase().includes(query) ?? false)
      );
    });
  }, [recordQuery, records, statusFilter]);

  // 대화 한 번(대상 snapshot 하나)마다 어댑터를 새로 만든다. 계획·실행 결과는 그 안에만 둔다.
  const restoreBridge = useMemo(() => {
    if (!restoreRecord) return null;
    return createSyncRestoreBridge({
      loadPlan: async () =>
        toCommonRestorePlan(
          await adminApi(apiClient).getBackupRestorePlan(restoreRecord.backup_id),
        ),
      run: (request) =>
        adminApi(apiClient).restoreBackupHotswap({
          snapshot_id: request.backup_id,
          access_reason: request.reason,
          confirm_schema_swap: true,
          run_id: request.run_id,
          plan_digest: request.plan_digest,
          confirm: request.confirm,
        }),
      onFinished: (run: RestoreRun) => {
        if (run.state === 'done') {
          setMessage(`핫스왑 restore 요청이 완료됐습니다. restore id: ${run.run_id}`);
        }
        void queryClient.invalidateQueries({ queryKey: recordsQueryKey });
      },
    });
  }, [queryClient, restoreRecord]);

  const createSnapshot = () => {
    const trimmed = reason.trim();
    if (!trimmed) {
      setCreateError('백업 사유를 입력하세요.');
      return;
    }
    setMessage(null);
    setCreateError(null);
    createMutation.mutate(trimmed);
  };

  const renderActions = (record: BackupRecord) => (
    <span className="inline-flex items-center justify-end gap-2">
      <button
        type="button"
        onClick={() => setRestoreRecord(record)}
        disabled={!restoreHotswapUiEnabled || record.state === 'unreadable'}
        title={
          restoreHotswapUiEnabled ? undefined : 'NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=1'
        }
        className="inline-flex h-8 items-center gap-1 rounded-sm border border-hairline px-2 text-xs font-semibold text-ink hover:bg-surface-soft disabled:cursor-not-allowed disabled:opacity-50"
        data-testid="admin-backup-restore"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        Restore
      </button>
    </span>
  );

  return (
    <AdminSettingsPage
      section="backup"
      title="백업"
      description="ADR-022 수동 snapshot trigger와 복구 준비 상태."
      actions={
        <button
          type="button"
          onClick={() => void recordsQuery.refetch()}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline bg-canvas px-3 text-sm font-semibold text-ink hover:bg-surface-soft"
          {...pendingProps(recordsQuery.isFetching)}
        >
          {recordsQuery.isFetching ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          )}
          새로고침
        </button>
      }
    >
      {message && (
        <p className="rounded-sm bg-success-bg px-3 py-2 text-sm text-success-text">{message}</p>
      )}
      {error && (
        <p
          className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text"
          data-testid="admin-backup-error"
        >
          {error}
        </p>
      )}

      <SettingsSection title="수동 snapshot">
        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          <label className="space-y-1 text-sm font-semibold text-ink">
            사유
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="h-10 w-full rounded-sm border border-hairline px-3 text-sm font-normal text-ink"
              maxLength={500}
              data-testid="admin-backup-reason"
            />
          </label>
          <button
            type="button"
            onClick={createSnapshot}
            {...pendingProps(createMutation.isPending)}
            className="mt-6 inline-flex h-10 items-center justify-center gap-2 rounded-sm bg-cta hover:bg-cta-hover px-4 text-sm font-semibold text-on-primary disabled:opacity-50 aria-disabled:opacity-50 md:mt-auto"
            data-testid="admin-backup-create"
          >
            {createMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <DatabaseBackup className="h-4 w-4" aria-hidden="true" />
            )}
            지금 백업
          </button>
        </div>
      </SettingsSection>

      <SettingsSection title="Snapshot 목록">
        <div className="grid gap-3 md:grid-cols-[1fr_180px_auto]">
          <label className="space-y-1 text-sm font-semibold text-ink">
            검색
            <input
              value={recordQuery}
              onChange={(event) => setRecordQuery(event.target.value)}
              className="h-10 w-full rounded-sm border border-hairline px-3 text-sm font-normal text-ink"
              data-testid="admin-backup-search"
              maxLength={120}
            />
          </label>
          <label className="space-y-1 text-sm font-semibold text-ink">
            상태
            <select
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as 'all' | AdminBackupRecord['state'])
              }
              className="h-10 w-full rounded-sm border border-hairline px-3 text-sm font-normal text-ink"
              data-testid="admin-backup-status-filter"
            >
              <option value="all">전체</option>
              {backupStateFilterOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <p className="self-end pb-2 text-sm text-muted" data-testid="admin-backup-visible-count">
            {filteredRecords.length} / {records.length}
          </p>
        </div>
        <BackupHistoryTable
          items={filteredRecords}
          // 신선도는 거르지 않은 전체 목록으로 판정한다(필터로 최신 백업이 빠져도 경고가 틀리지 않는다).
          freshnessItems={recordsQuery.isSuccess ? records : null}
          expectedIntervalHours={expectedIntervalHours}
          columns={backupColumns}
          extraColumns={backupExtraColumns}
          headerLabels={backupHeaderLabels}
          // 상태 표시는 필터 option과 같은 PinVi 표(`lib/admin/backupStateLabels`) — 값은 영어 엔진 값 그대로.
          stateLabels={PINVI_BACKUP_STATE_LABELS}
          getRowTestId={backupRowTestId}
          containerTestId="admin-table-scroll"
          sortButtonTestId={backupSortTestId}
          caption="백업 snapshot 목록"
          placeholder="없음"
          sortable
          renderActions={renderActions}
          formatTime={formatDateTime}
          formatSize={formatSize}
          isLoading={recordsQuery.isLoading}
          error={listError ? '백업 이력을 불러오지 못했습니다.' : undefined}
          emptyText={
            records.length > 0 ? '조건에 맞는 snapshot이 없습니다.' : '생성된 snapshot이 없습니다.'
          }
        />
      </SettingsSection>

      <SettingsSection title="Restore">
        <p className="text-sm text-muted">
          핫스왑 restore는 동일 DB schema-swap 스크립트로 실행되며 결과 단계와 schema 이름이 audit
          log에 남는다. staging/production은 root restore runner만 실행하고 이 화면은 읽기 전용
          계획만 보인다.
        </p>
      </SettingsSection>

      <RestoreSwapDialog
        open={restoreRecord !== null}
        onOpenChange={(open) => {
          if (!open) setRestoreRecord(null);
        }}
        title="Restore schema-swap"
        loadPlan={restoreBridge?.loadPlan ?? noRestorePlan}
        execute={restoreBridge?.execute ?? noRestoreExecute}
        loadRun={restoreBridge?.loadRun ?? noRestoreRun}
      />
    </AdminSettingsPage>
  );
}
