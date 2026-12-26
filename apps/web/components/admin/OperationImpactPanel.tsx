import type { AdminOperationImpact } from '@pinvi/schemas';

const COUNT_LABELS: Record<string, string> = {
  days: '날짜',
  pois: '장소',
  attachments: '파일',
  comments: '댓글',
  share_links: '공유 링크',
};

const POLICY_LABELS: Record<string, string> = {
  child_policy: '하위 항목',
  poi_policy: '장소',
  attachment_policy: '파일',
  comment_policy: '댓글',
};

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
        <p className="mt-1 text-ink">
          {Object.entries(impact.counts)
            .map(([key, value]) => `${COUNT_LABELS[key] ?? key} ${value.toLocaleString('ko-KR')}개`)
            .join(' / ') || '하위 항목 없음'}
        </p>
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
