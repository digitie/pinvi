'use client';

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/admin/ui/alert-dialog';
import { Button } from '@/components/admin/ui/button';
import { useRef, type RefObject } from 'react';

/** 되돌릴 수 없는 삭제를 묻는다. 취소에 초점을 두고, 지우는 동안에는 닫히지 않는다. */
export function AdminDeleteConfirm({
  open,
  title,
  description,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
  returnFocusRef,
  testId,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
  testId: string;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  if (!open) return null;
  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onCancel();
      }}
    >
      <AlertDialogContent
        data-testid={testId}
        aria-busy={busy}
        initialFocus={cancelRef}
        finalFocus={returnFocusRef}
      >
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription className="break-words">{description}</AlertDialogDescription>
        <AlertDialogFooter>
          <Button
            ref={cancelRef}
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onCancel}
            data-testid={`${testId}-cancel`}
          >
            취소
          </Button>
          <Button
            type="button"
            variant="destructive-solid"
            loading={busy}
            onClick={onConfirm}
            data-testid={`${testId}-confirm`}
          >
            {busy ? '삭제 중…' : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
