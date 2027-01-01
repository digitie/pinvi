'use client';

import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { useState } from 'react';
import { type DiscardWords, useDiscardGuard } from '@/components/ui/useDiscardGuard';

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
  words,
}: {
  unsaved: boolean;
  busy?: boolean;
  /** 버린다고 했을 때 비울 입력. 화면을 떠나지 않는 동작(탭 바꾸기)에서도 부른다. */
  onDiscard?: () => void;
  words?: DiscardWords;
}) {
  const [discarded, setDiscarded] = useState(false);
  if (discarded && !unsaved) setDiscarded(false);
  const guarded = unsaved && !discarded;
  const discard = () => {
    setDiscarded(true);
    onDiscard?.();
  };
  const { leave, confirm } = useDiscardGuard(guarded, discard, words);
  useBackDismiss({
    open: guarded,
    onDismiss: () => {
      if (!busy) leave(goBack);
    },
  });
  return confirm;
}

/** 지금만 보이는 링크나 토큰. 복사하지 않았으면 떠나기 전에 한 번 묻는다. */
export function UncopiedGuard({ name, copied }: { name: '링크' | '토큰'; copied: boolean }) {
  return (
    <UnsavedInput
      unsaved={!copied}
      words={{
        title: `${name === '링크' ? '링크를' : '토큰을'} 복사하지 않고 닫을까요?`,
        description: '닫으면 다시 볼 수 없습니다.',
        cancelLabel: '계속 보기',
        confirmLabel: '닫기',
      }}
    />
  );
}
