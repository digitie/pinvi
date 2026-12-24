'use client';

import { useEffect, useRef } from 'react';

export const STALE_AFTER_MS = 10 * 60_000;

/** 쓰던 글이나 열어 둔 대화상자가 있는가. 그때 화면을 바꾸면 하던 일이 끊긴다. */
function working(): boolean {
  return (
    document.activeElement?.matches('input:not([type="checkbox"]), textarea, select') === true ||
    document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"]') != null
  );
}

/**
 * 받은 지 10분이 지난 화면으로 돌아오면 다시 받는다. `isBusy`가 true거나 입력 중이면 이번에는 받지 않는다.
 * `received`는 마지막으로 받은 값이다. 바뀔 때마다 시간을 새로 센다.
 */
export function useStaleReload(
  received: unknown,
  reload: () => Promise<unknown>,
  isBusy: () => boolean,
): void {
  const receivedAt = useRef(0);
  useEffect(() => {
    if (received != null) receivedAt.current = Date.now();
  }, [received]);
  const latest = useRef({ reload, isBusy });
  useEffect(() => {
    latest.current = { reload, isBusy };
  });
  useEffect(() => {
    let pending = false;
    const check = () => {
      // 돌아올 때 두 신호가 함께 오기도 한다. 받는 중이면 더 부르지 않는다.
      if (pending || document.visibilityState !== 'visible' || receivedAt.current === 0) return;
      if (Date.now() - receivedAt.current < STALE_AFTER_MS) return;
      if (latest.current.isBusy() || working()) return;
      pending = true;
      void latest.current
        .reload()
        .catch(() => undefined)
        .finally(() => {
          pending = false;
        });
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
    };
  }, []);
}
