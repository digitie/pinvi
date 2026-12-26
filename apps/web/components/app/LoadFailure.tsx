'use client';

import { pendingProps } from '@kor-travel/ui/pending';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import { useState } from 'react';
import { buttonClassName } from '@/components/ui/button-styles';

/** 자료를 받지 못했을 때 까닭과 "다시 시도"를 보인다. 받지 못한 것을 "없음"으로 보이지 않는다. */
export function LoadFailure({
  message,
  onRetry,
  testId,
}: {
  message: string;
  onRetry: () => Promise<unknown>;
  testId?: string;
}) {
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text"
      data-testid={testId}
    >
      <span className="min-w-0">
        <ErrorText>{message}</ErrorText>
      </span>
      <button
        type="button"
        onClick={() => void retry()}
        {...pendingProps(retrying)}
        className={buttonClassName({ variant: 'secondary', size: 'sm' })}
      >
        {retrying ? '다시 받는 중…' : '다시 시도'}
      </button>
    </div>
  );
}
