import { OPERATION_UNCONFIRMED_LABEL } from '@pinvi/domain';
import { CircleHelp } from 'lucide-react';

/** 90일 넘게 유가 자료에 나오지 않은 주유소. 폐업으로 확인된 것이 아니라 오류 색을 쓰지 않는다. */
export function OperationUnconfirmedBadge({ testId }: { testId: string }) {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-border-strong px-1.5 py-0.5 text-xs font-semibold text-ink"
      data-testid={testId}
    >
      <CircleHelp className="size-3.5 shrink-0" aria-hidden="true" />
      {OPERATION_UNCONFIRMED_LABEL}
    </span>
  );
}
