'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { RetentionSummary } from '@kor-travel/ui/storage';
import { SettingsSection } from '@kor-travel/ui/settings';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/admin/ui/alert-dialog';
import { buttonClassName } from '@/components/ui/button-styles';
import { apiClient } from '@/lib/admin-api';
import { pendingProps } from '@kor-travel/ui/pending';
import { adminApi } from '@pinvi/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

const key = ['admin', 'storage-retention'] as const;
const reasons: Record<string, string> = {
  AccessDenied: '저장소 삭제 권한을 확인해 주세요.',
  InvalidAccessKeyId: '저장소 접근 키 설정을 확인해 주세요.',
  SignatureDoesNotMatch: '저장소 인증 설정을 확인해 주세요.',
  NoSuchBucket: '파일 버킷 설정을 확인해 주세요.',
  STORAGE_UNAVAILABLE: '저장소 연결이 실패했습니다. 연결을 복구한 뒤 재시도해 주세요.',
};

export function StorageRetentionPanel(...args: Parameters<typeof useStorageRetentionPanelModel>) {
  const viewModel = useStorageRetentionPanelModel(...args);
  if (viewModel.renderBranch === 'render0')
    return <StorageRetentionPanelView0 viewModel={viewModel} />;
  return null;
}

function useStorageRetentionPanelModel() {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [phrase, setPhrase] = useState('');
  const [confirm, setConfirm] = useState(false);
  const summary = useQuery({
    queryKey: key,
    queryFn: () => adminApi(apiClient).getStorageRetention(),
  });
  const run = useMutation({
    mutationFn: () =>
      adminApi(apiClient).executeStorageRetention({
        access_reason: reason.trim(),
        confirm_phrase: 'DELETE EXPIRED FILES',
      }),
    onSuccess: () => {
      setConfirm(false);
      setPhrase('');
    },
    onSettled: () => {
      setConfirm(false);
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
  const data = summary.data;
  const error = run.error ?? summary.error;
  return {
    renderBranch: 'render0' as const,
    confirm,
    data,
    error,
    phrase,
    reason,
    run,
    setConfirm,
    setPhrase,
    setReason,
    summary,
  };
}

type StorageRetentionPanelView0Model = Extract<
  ReturnType<typeof useStorageRetentionPanelModel>,
  { renderBranch: 'render0' }
>;
function StorageRetentionPanelView0({ viewModel }: { viewModel: StorageRetentionPanelView0Model }) {
  return (
    <SettingsSection title="여행 휴지통·첨부 정리">
      <StorageRetentionPanelView0Part0 viewModel={viewModel} />
    </SettingsSection>
  );
}

function StorageRetentionPanelView0Part0({
  viewModel,
}: {
  viewModel: StorageRetentionPanelView0Model;
}) {
  const { summary, data, error, run, setConfirm, confirm } = viewModel;
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="space-y-4" data-testid="storage-retention">
      <p className="text-sm text-muted">
        휴지통의 여행은 삭제 후 30일까지 복원할 수 있습니다. 정리를 실행하면 기한이 지난 여행과 삭제
        파일을 영구 정리합니다. 다른 여행·추천 자료에서 사용하는 파일은 보존합니다.
      </p>
      {summary.isPending ? (
        <p role="status">정리 상태를 확인하는 중…</p>
      ) : (
        data && (
          <>
            <RetentionSummary
              items={[
                { label: '기한 지난 여행', value: data.expired_trips },
                { label: '정리 대상 첨부', value: data.eligible_attachments },
                { label: '만료된 미등록 업로드', value: data.expired_uploads },
                { label: '정리 대기 파일', value: data.pending_objects },
              ]}
            />
            {data.held_attachments > 0 && (
              <p className="text-sm text-muted">
                신고 복원을 위해 보존 중인 첨부 {data.held_attachments}개는 정리하지 않습니다. 보존
                중인 용량은 계속 반영합니다.
              </p>
            )}
            {data.protected_uploads > 0 && (
              <p className="text-sm text-muted">
                결과가 불확실한 업로드 {data.protected_uploads}개를 잠시 보존합니다. 보호 기간 뒤
                다시 정리해 주세요.
              </p>
            )}
            {data.in_progress_objects > 0 && (
              <p role="status" className="text-sm text-muted">
                {data.in_progress_objects}개 파일을 다른 실행에서 처리 중입니다.
              </p>
            )}
            {data.errors.map((item) => (
              <p
                key={[item.phase, item.code].join(':')}
                role="alert"
                className="text-sm text-error-text"
              >
                {item.count}개 파일 정리 실패 · {item.code}:{' '}
                {reasons[item.code.split(':')[0] ?? ''] ??
                  '저장소의 오류를 확인한 뒤 재시도해 주세요.'}{' '}
                {item.phase === 'verify'
                  ? '삭제 상태 재확인에 실패했습니다.'
                  : '삭제 확인 전까지 사용 용량을 유지합니다.'}
              </p>
            ))}
          </>
        )
      )}
      {error && (
        <p role="alert" className="text-sm text-error-text">
          <ErrorText>{adminErrorText(error, '정리 작업을 확인하지 못했습니다.')}</ErrorText> 상태를
          다시 확인한 뒤 재시도해 주세요.
        </p>
      )}
      {!!run.data?.trip_cleanup_errors.length && (
        <p role="alert" className="text-sm text-error-text">
          일부 여행이 다른 작업 중이거나 참조되어 정리되지 않았습니다. 상태를 확인한 뒤 다시 실행해
          주세요. ({run.data.trip_cleanup_errors.join(', ')})
        </p>
      )}
      {run.data && (
        <p role="status" className="text-sm text-muted">
          여행 {run.data.trips_deleted}개·파일 {run.data.objects_deleted}개 정리, 파일{' '}
          {run.data.objects_failed}개 실패.
          {run.data.status.pending_objects > 0 ||
          run.data.status.eligible_attachments > 0 ||
          run.data.status.expired_trips > 0
            ? ' 남은 항목은 다시 실행해 정리할 수 있습니다.'
            : ' 현재 정리 대기 항목이 없습니다.'}
        </p>
      )}
      <button
        type="button"
        className={buttonClassName({ variant: 'ghost' })}
        disabled={!summary.isFetching && run.isPending}
        {...pendingProps(summary.isFetching)}
        onClick={() => void summary.refetch()}
      >
        상태 새로고침
      </button>
      {data?.can_execute && <StorageRetentionPanelView0Part0Part0 viewModel={viewModel} />}
      <AlertDialog
        open={confirm}
        onOpenChange={(open) => {
          if (!run.isPending) setConfirm(open);
        }}
      >
        <AlertDialogContent
          data-testid="storage-retention-confirm"
          aria-busy={run.isPending}
          initialFocus={cancelRef}
        >
          <AlertDialogTitle>보관 기한이 지난 여행과 파일을 정리할까요?</AlertDialogTitle>
          <AlertDialogDescription>
            정리가 시작된 여행은 복원할 수 없습니다. 삭제 실패는 기록되며 다음 실행에서
            재시도합니다.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <button
              ref={cancelRef}
              type="button"
              className={buttonClassName({ variant: 'ghost' })}
              disabled={run.isPending}
              onClick={() => setConfirm(false)}
            >
              취소
            </button>
            <button
              type="button"
              className={buttonClassName({ variant: 'danger' })}
              {...pendingProps(run.isPending)}
              onClick={() => run.mutate()}
              data-testid="storage-retention-confirm-confirm"
            >
              영구 정리 실행
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StorageRetentionPanelView0Part0Part0({
  viewModel,
}: {
  viewModel: StorageRetentionPanelView0Model;
}) {
  const { reason, setReason, run, phrase, setPhrase, setConfirm } = viewModel;
  return (
    <div className="space-y-3">
      <label className="block text-sm">
        첨부 정리 사유
        <textarea
          className="mt-1 block min-h-20 w-full rounded-sm border border-admin-control-line p-3"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={1000}
          disabled={run.isPending}
        />
      </label>
      <label className="block text-sm">
        첨부 정리 확인 문구: DELETE EXPIRED FILES
        <input
          className="mt-1 block min-h-11 w-full rounded-sm border border-admin-control-line px-3"
          value={phrase}
          onChange={(e) => setPhrase(e.target.value)}
          disabled={run.isPending}
        />
      </label>
      <button
        type="button"
        className={buttonClassName({ variant: 'danger' })}
        disabled={run.isPending || reason.trim().length < 5 || phrase !== 'DELETE EXPIRED FILES'}
        onClick={() => setConfirm(true)}
      >
        기한 지난 여행·파일 정리
      </button>
    </div>
  );
}
