import { TEMPORARILY_CLOSED_LABEL } from '@pinvi/domain';
import { CalendarOff } from 'lucide-react';

/**
 * "현재 휴장" 배지 — 원천(고캠핑)이 운영 상태를 "휴장"이라고 밝힌 장소(`cardTemporarilyClosed`, ADR-085). 색만으로
 * 뜻을 전하지 않도록 아이콘과 글자를 함께 둔다. 기간·사유는 이용 안내의 휴무 줄(원문)이 맡는다.
 */
export function TemporarilyClosedBadge({ testId }: { testId: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-sm border border-error-text px-1.5 py-0.5 text-xs font-semibold text-error-text"
      data-testid={testId}
    >
      <CalendarOff className="h-3.5 w-3.5" aria-hidden="true" />
      {TEMPORARILY_CLOSED_LABEL}
    </span>
  );
}
