'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { AdminPage } from '@/components/admin/AdminPage';
import { ApiError, adminApi, queryKeys } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import { pendingProps } from '@kor-travel/ui/pending';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, RefreshCw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { PendingIcon } from '@/components/PendingIcon';

const inputClass = 'rounded-sm border border-admin-control-line px-2 py-1 text-sm';

export default function AdminResetPage() {
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState('');
  const [accessReason, setAccessReason] = useState('');
  const [includeSeed, setIncludeSeed] = useState(true);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [mutationNotice, setMutationNotice] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: queryKeys.admin.resetStatus(),
    queryFn: () => adminApi(apiClient).getResetStatus(),
  });
  const status = statusQuery.data ?? null;
  const unavailable =
    statusQuery.isError &&
    statusQuery.error instanceof ApiError &&
    statusQuery.error.status === 404;
  const error =
    statusQuery.isError && !unavailable
      ? adminErrorText(statusQuery.error, '초기화 상태를 불러오지 못했습니다.')
      : null;

  const resetMutation = useMutation({
    mutationFn: () =>
      adminApi(apiClient).runReset({
        confirm,
        access_reason: accessReason.trim(),
        dry_run: true,
        include_seed: includeSeed,
      }),
    onMutate: () => {
      setMutationError(null);
      setMutationNotice(null);
    },
    onError: (error) => {
      setMutationError(adminErrorText(error, '초기화 모의 실행에 실패했습니다.'));
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.auditAll() });
      setMutationNotice(`초기화 모의 실행 감사 기록 #${result.audit_log_id} 기록 완료`);
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accessReason.trim()) {
      setMutationError('운영 사유를 입력하세요.');
      return;
    }
    resetMutation.mutate();
  };

  return (
    <AdminPage
      title="DB 리셋"
      description="개발·스테이징 전용 모의 실행"
      actions={
        <button
          type="button"
          onClick={() => void statusQuery.refetch()}
          className="inline-flex items-center gap-1 rounded-sm border border-hairline px-3 py-1 text-sm"
          data-testid="admin-reset-refresh"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          갱신
        </button>
      }
    >
      {unavailable ? (
        <p className="rounded-sm border border-hairline bg-surface-soft p-4 text-sm text-muted">
          초기화 경로가 꺼져 있습니다.
        </p>
      ) : (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_28rem]">
          <div className="space-y-3 rounded-sm border border-hairline bg-canvas p-4 text-sm">
            {error && (
              <p role="alert" className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
                <ErrorText>{error}</ErrorText>
              </p>
            )}
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
              <dt className="text-muted">환경</dt>
              <dd data-testid="admin-reset-environment">{status?.environment ?? '—'}</dd>
              <dt className="text-muted">방식</dt>
              <dd>{status?.mode ?? '—'}</dd>
              <dt className="text-muted">대상</dt>
              <dd>{status?.target_schemas.join(', ') ?? '—'}</dd>
              <dt className="text-muted">확인 문구</dt>
              <dd className="font-mono">{status?.confirm_phrase ?? 'RESET'}</dd>
            </dl>
          </div>

          <form
            className="space-y-3 rounded-sm border border-hairline bg-canvas p-4 text-sm"
            onSubmit={submit}
          >
            <label className="block text-xs text-muted">
              확인 문구
              <input
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                className={`${inputClass} mt-1 w-full font-mono`}
                data-testid="admin-reset-confirm"
              />
            </label>
            <label className="block text-xs text-muted">
              운영 사유
              <textarea
                value={accessReason}
                onChange={(event) => setAccessReason(event.target.value)}
                className="mt-1 w-full rounded-sm border border-admin-control-line px-2 py-1 text-sm"
                rows={3}
                data-testid="admin-reset-reason"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-muted">
              <input
                type="checkbox"
                checked={includeSeed}
                onChange={(event) => setIncludeSeed(event.target.checked)}
                data-testid="admin-reset-include-seed"
              />
              seed 포함
            </label>
            {mutationError && (
              <p
                role="alert"
                className="rounded-sm bg-error-bg p-3 text-sm text-error-text"
                data-testid="admin-reset-error"
              >
                <ErrorText>{mutationError}</ErrorText>
              </p>
            )}
            {mutationNotice && (
              <p
                className="rounded-sm bg-surface-soft p-3 text-sm text-body"
                data-testid="admin-reset-notice"
              >
                {mutationNotice}
              </p>
            )}
            <button
              type="submit"
              {...pendingProps(resetMutation.isPending)}
              className="inline-flex items-center gap-1 rounded-sm border border-hairline bg-ink px-3 py-1 text-sm text-canvas disabled:opacity-50 aria-disabled:cursor-wait"
              data-testid="admin-reset-run"
            >
              <PendingIcon pending={resetMutation.isPending} icon={Play} className="h-3.5 w-3.5" />
              모의 실행
            </button>
          </form>
        </section>
      )}
    </AdminPage>
  );
}
