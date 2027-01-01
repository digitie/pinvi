'use client';

import { dismissTopLayer, useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { useEffect } from 'react';

/** 자기 Escape를 따로 쓰는 자리. 그 안에서 누른 것은 건드리지 않는다. */
const OWN_ESCAPE =
  'input, textarea, select, [contenteditable], dialog, [role=dialog], [role=alertdialog], [role=menu], [role=listbox]';

/**
 * 창이 아닌 것(지도 팝업·메뉴·목록)을 뒤로 가기와 Escape로 똑같이 닫는 단계. 늘 마지막에 연 것 하나만 닫힌다.
 * 공용 창은 document의 캡처 단계에서 Escape를 먼저 받고 표시하므로, 위에 창이 떠 있으면 여기서는 아무것도 하지 않는다.
 *
 * 위에 연 것이 닫히며 되살아날 화면(팝업에서 연 상세, 목록에서 고른 장소)의 단계는 그동안에도 열어 둔다. 닫힌 뒤 새로
 * 더하면 브라우저의 뒤로 단추가 사용자 조작 없이 더한 기록으로 보고 페이지 밖까지 건너뛴다. 먼저 닫힐 것을 나중에
 * 그린다.
 */
export function EscapeBackLayer({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  useBackDismiss({ open, onDismiss });
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest(OWN_ESCAPE)) return;
      event.preventDefault();
      dismissTopLayer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);
  return null;
}
