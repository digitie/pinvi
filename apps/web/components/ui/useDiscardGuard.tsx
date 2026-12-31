'use client';

import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

type AskFirst = (proceed: () => void) => void;

/** 저장하지 않은 내용이 있는 입력. 나중에 연 것이 뒤에 있다. */
const unsavedInputs: AskFirst[] = [];

/** 쓰던 내용이 사라지는 동작을 감싼다. 저장하지 않은 내용이 있으면 버릴지 묻고, 버릴 때만 `proceed`를 실행한다. */
export function leaveUnsaved(proceed: () => void) {
  const ask = unsavedInputs.at(-1);
  if (ask) ask(proceed);
  else proceed();
}

function forget(entry: AskFirst | null) {
  const index = entry ? unsavedInputs.indexOf(entry) : -1;
  if (index >= 0) unsavedInputs.splice(index, 1);
}

/** 지금 화면을 떠나는 보통 클릭이면 그 링크. 새 탭, 내려받기, 전화, 같은 화면 안의 이동은 아니다. */
function leavingLink(event: MouseEvent): HTMLAnchorElement | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return null;
  }
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (!link?.href || !/^https?:$/.test(link.protocol) || link.hasAttribute('download')) return null;
  if (link.target && link.target !== '_self') return null;
  const here = window.location;
  const samePage =
    link.origin === here.origin && link.pathname === here.pathname && link.search === here.search;
  return samePage ? null : link;
}

/**
 * 저장하지 않은 내용이 있으면 닫거나 떠나기 전에 묻는다. `confirm`을 화면에 그리고 닫기 대신 `requestClose`를 부른다.
 * 링크로 다른 화면에 갈 때와 새로 고치거나 탭을 닫을 때도 묻는다.
 */
export function useDiscardGuard(unsaved: boolean, close: () => void) {
  const [proceed, setProceed] = useState<(() => void) | null>(null);
  const registered = useRef<AskFirst | null>(null);

  useEffect(() => {
    if (!unsaved) return;
    const entry: AskFirst = (next) => setProceed(() => next);
    unsavedInputs.push(entry);
    registered.current = entry;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (unsavedInputs.at(-1) === entry) event.preventDefault();
    };
    // 화면의 링크보다 먼저 받아야 이동을 멈출 수 있다.
    const onClick = (event: MouseEvent) => {
      const link = unsavedInputs.at(-1) === entry ? leavingLink(event) : null;
      if (!link) return;
      event.preventDefault();
      event.stopPropagation();
      entry(() => link.click());
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('click', onClick, true);
      forget(entry);
    };
  }, [unsaved]);

  return {
    /** 버린다고 하면 닫은 뒤 이어서 할 일. */
    leave: (next: () => void) => (unsaved ? setProceed(() => next) : next()),
    requestClose: () => (unsaved ? setProceed(() => () => {}) : close()),
    confirm: (
      <ConfirmDialog
        open={proceed != null}
        title="저장하지 않은 내용을 버릴까요?"
        description="닫으면 입력한 내용이 사라집니다."
        cancelLabel="계속 쓰기"
        confirmLabel="버리기"
        tone="danger"
        onCancel={() => setProceed(null)}
        onConfirm={() => {
          setProceed(null);
          // 버리기로 했으므로 이어지는 이동을 다시 막지 않는다.
          forget(registered.current);
          close();
          proceed?.();
        }}
        testId="discard-confirm"
      />
    ),
  };
}

/** 닫는 창이 방문 기록을 정리하기 시작한 다음에 불러야 그 정리가 끝난 뒤 한 번 더 돌아간다. */
const goBack = () => void setTimeout(() => window.history.back());

/**
 * 창이 아니라 페이지에 바로 놓인 입력을 지킨다. 쓴 것이 있는 동안 뒤로 가기도 버릴지 먼저 묻고, 버리면 원래 가려던 곳으로
 * 이어서 돌아간다. `busy`(저장·전송 중)에는 뒤로 가기를 받지 않는다.
 */
export function UnsavedInput({
  unsaved,
  busy = false,
  onDiscard,
}: {
  unsaved: boolean;
  busy?: boolean;
  /** 버린다고 했을 때 비울 입력. 화면을 떠나지 않는 동작(탭 바꾸기)에서도 부른다. */
  onDiscard?: () => void;
}) {
  const [discarded, setDiscarded] = useState(false);
  if (discarded && !unsaved) setDiscarded(false);
  const guarded = unsaved && !discarded;
  const { leave, confirm } = useDiscardGuard(guarded, () => {
    setDiscarded(true);
    onDiscard?.();
  });
  useBackDismiss({
    open: guarded,
    onDismiss: () => {
      if (!busy) leave(goBack);
    },
  });
  return confirm;
}
