'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

/** 저장하지 않은 내용이 있으면 닫기 전에 묻는다. `confirm`을 화면에 그리고 닫기 대신 `requestClose`를 부른다. */
export function useDiscardGuard(unsaved: boolean, close: () => void) {
  const [asking, setAsking] = useState(false);
  return {
    requestClose: () => (unsaved ? setAsking(true) : close()),
    confirm: (
      <ConfirmDialog
        open={asking}
        title="저장하지 않은 내용이 있어요"
        description="닫으면 입력한 내용이 사라집니다."
        cancelLabel="계속 쓰기"
        confirmLabel="버리기"
        tone="danger"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          close();
        }}
        testId="discard-confirm"
      />
    ),
  };
}
