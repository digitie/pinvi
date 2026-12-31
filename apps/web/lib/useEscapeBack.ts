'use client';

import { dismissTopLayer, useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { useEffect } from 'react';

/** 자기 Escape를 따로 쓰는 자리. 그 안에서 누른 것은 건드리지 않는다. */
const OWN_ESCAPE =
  'input, textarea, select, [contenteditable], dialog, [role=dialog], [role=alertdialog], [role=menu], [role=listbox]';

/** 창이 아닌 것(지도 팝업·메뉴·목록)을 뒤로 가기와 Escape로 똑같이 닫는다. 늘 마지막에 연 것 하나만 닫힌다. */
export function useEscapeBack({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  useBackDismiss({ open, onDismiss });
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest(OWN_ESCAPE)) return;
      event.preventDefault();
      dismissTopLayer();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);
}
