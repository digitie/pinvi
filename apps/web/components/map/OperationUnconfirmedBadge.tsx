import { OPERATION_UNCONFIRMED_LABEL, operationUnconfirmedReason } from '@pinvi/domain';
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

/** 상세에서 쓰는 표시와 이유 한 줄. */
export function OperationUnconfirmedNotice({
  testId,
  phone,
}: {
  testId: string;
  phone: string | null | undefined;
}) {
  return (
    <div className="space-y-1">
      <OperationUnconfirmedBadge testId={testId} />
      <p className="text-xs text-body" data-testid={`${testId}-reason`}>
        {operationUnconfirmedReason(phone)}
      </p>
    </div>
  );
}
