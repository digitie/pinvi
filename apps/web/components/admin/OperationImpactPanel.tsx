import { DialogFooter } from '@/components/admin/ui/dialog';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import type { AdminOperationImpact, AdminOperationResult } from '@pinvi/schemas';
import type { ReactNode } from 'react';

const COUNT_LABELS: Record<string, string> = {
  trips: '여행',
  days: '날짜',
  pois: '장소',
  attachments: '파일',
  comments: '댓글',
  share_links: '공유 링크',
};

const ACTION_LABELS: Record<string, string> = { copy: '복사', move: '이동', delete: '삭제' };

const POLICY_LABELS: Record<string, string> = {
  child_policy: '하위 항목',
  poi_policy: '장소',
  attachment_policy: '파일',
  comment_policy: '댓글',
};

const formatCounts = (counts: Record<string, number>) =>
  Object.entries(counts)
    .map(([key, value]) =>
      key === 'owner_changed'
        ? '소유자 변경'
        : `${COUNT_LABELS[key] ?? key} ${value.toLocaleString('ko-KR')}개`,
    )
    .join(' / ');

/** 여행·날짜·장소를 복사하거나 옮기거나 지울 때 함께 바뀌는 것. */
export function OperationImpactPanel({ impact }: { impact: AdminOperationImpact | null }) {
  if (!impact) return <p className="text-sm text-muted">영향도를 불러오는 중…</p>;
  return (
    <div
      className="space-y-3 rounded-sm border border-hairline bg-surface-soft p-3 text-sm"
      data-testid="admin-operation-impact"
    >
      <div>
        <p className="text-xs text-muted">영향도</p>
        <p className="mt-1 text-ink">{formatCounts(impact.counts) || '하위 항목 없음'}</p>
      </div>
      {Object.entries(impact.policy_options).map(([key, options]) => (
        <div key={key}>
          <p className="text-xs text-muted">{POLICY_LABELS[key] ?? key}</p>
          <div className="mt-1 grid gap-1">
            {options.map((option) => (
              <p key={option.value} className={option.allowed ? 'text-ink' : 'text-muted'}>
                {option.allowed ? '허용' : '불가'} · {option.label}
                {option.reason ? ` · ${option.reason}` : ''}
              </p>
            ))}
          </div>
        </div>
      ))}
      {impact.warnings.length > 0 && (
        <div className="text-xs text-muted">
          {impact.warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </div>
      )}
    </div>
  );
}

/** 작업 창의 아래. 내용이 길어도 단추와 실행 결과가 늘 보이게 PC에서는 창 아래에 함께 붙인다. */
export function OperationDialogFooter({
  error,
  result,
  testId,
  children,
}: {
  error: string | null;
  result: AdminOperationResult | null;
  testId: string;
  children: ReactNode;
}) {
  return (
    <div className="-mx-4 bg-popover sm:sticky sm:bottom-0">
      {error && (
        <div
          role="alert"
          className="mx-4 mt-2 mb-4 rounded-sm bg-error-bg p-3 text-sm text-error-text"
          data-testid={`${testId}-error`}
        >
          <ErrorText>{error}</ErrorText>
        </div>
      )}
      {result && (
        <p
          role="status"
          className="mx-4 mt-2 mb-4 rounded-sm bg-success-bg p-3 text-sm text-success-text"
          data-testid={`${testId}-result`}
        >
          {ACTION_LABELS[result.action] ?? result.action} 완료 · {formatCounts(result.affected)}
        </p>
      )}
      <DialogFooter className="mx-0">{children}</DialogFooter>
    </div>
  );
}
