'use client';

import { useDialogFocusReturn } from '@kor-travel/ui/dialog-focus-return';
import { useEffect, useRef, type RefObject } from 'react';
import { isRestorableFocusTarget } from './focusTarget';

/** busy로 비활성화된 제출 버튼 대신 패널을 선택한다. 전역 focus trap은 Radix가 소유한다. */
export function useBusyDialogFocus(
  contentRef: RefObject<HTMLElement | null>,
  open: boolean,
  busy: boolean,
) {
  useEffect(() => {
    if (!open || !busy) return;
    const panel = contentRef.current;
    const active = document.activeElement;
    // 저장 버튼의 disabled 전환으로 포커스가 사라질 때만 유효한 도메인 대상을 유지한다.
    // 다른(중첩) 모달의 유효한 포커스는 공통 Radix가 소유한다.
    if (
      panel &&
      (active === document.body ||
        (active instanceof HTMLElement && panel.contains(active) && active.matches(':disabled')))
    ) {
      panel.focus({ preventScroll: true });
    }
  }, [busy, contentRef, open]);
}

/** Radix 생명주기에 초기 대상/비활성 트리거 폴백만 연결한다. trap/stack/격리/scroll은 소유하지 않는다. */
export function useDialogFocus(
  initialFocusRef?: RefObject<HTMLElement | null>,
  returnFocusRef?: RefObject<HTMLElement | null>,
) {
  const contentRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const generation = useRef(0);
  const focus = useDialogFocusReturn({
    onOpenAutoFocus(event) {
      generation.current += 1;
      event.preventDefault();
      openerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const panel = contentRef.current;
      const initial = initialFocusRef?.current;
      if (initial && panel?.contains(initial)) initial.focus({ preventScroll: true });
      if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    },
    finalFocus: () =>
      isRestorableFocusTarget(openerRef.current) ? openerRef.current : returnFocusRef?.current ?? null,
  });
  return {
    contentRef,
    onOpenAutoFocus: focus.onOpenAutoFocus,
    onCloseAutoFocus(event: Event) {
      focus.onCloseAutoFocus(event);
      if (event.defaultPrevented || (!openerRef.current && !returnFocusRef)) return;
      // busy 해제/삭제 후 늦게 활성화되는 대상만 재시도한다. 새 대화상자나 사용자 이동이 우선이다.
      const closing = generation.current;
      let frames = 8;
      const retry = () => {
        if (generation.current !== closing || document.activeElement !== document.body) return;
        const target = isRestorableFocusTarget(openerRef.current)
          ? openerRef.current
          : returnFocusRef?.current;
        if (isRestorableFocusTarget(target)) target.focus({ preventScroll: true });
        else if (--frames > 0) requestAnimationFrame(retry);
      };
      requestAnimationFrame(retry);
    },
  };
}
