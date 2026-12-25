'use client';

import type { SyntheticEvent } from 'react';

/** 누르기와 제출을 막는다. 안쪽 요소의 처리도 실행되지 않게 capture 단계에서 멈춘다. */
function blockEvent(event: SyntheticEvent) {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * 진행 중 단추에 펼쳐 넣는다: `<button {...pendingProps(busy)}>`.
 * 누르기와 그 단추로 하는 제출(입력 칸의 Enter 포함)을 막고 초점은 단추에 남긴다. native `disabled`는 초점을
 * 잃게 하므로 다른 까닭으로 막을 때만 쓴다: `disabled={!busy && !valid}`.
 */
export function pendingProps(pending: boolean) {
  return pending
    ? ({ 'aria-busy': true, 'aria-disabled': true, onClickCapture: blockEvent } as const)
    : {};
}
