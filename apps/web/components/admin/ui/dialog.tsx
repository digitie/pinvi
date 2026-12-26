'use client';

import {
  Dialog as CommonDialog,
  DialogContent as CommonDialogContent,
} from '@kor-travel/ui/dialog';
import * as React from 'react';
import { useDialogFocusReturn } from '@kor-travel/ui/dialog-focus-return';
export {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kor-travel/ui/dialog';

const UnsavedInputContext = React.createContext(false);
export type DialogProps = React.ComponentProps<typeof CommonDialog> & { hasUnsavedInput?: boolean };

/** 입력이 있는 관리자 폼은 명시적 닫기만 허용한다. */
export function Dialog({ hasUnsavedInput = false, children, ...props }: DialogProps) {
  return (
    <UnsavedInputContext.Provider value={hasUnsavedInput}>
      <CommonDialog {...props}>{children}</CommonDialog>
    </UnsavedInputContext.Provider>
  );
}

type FocusTarget = React.RefObject<HTMLElement | null>;
type DialogContentProps = React.ComponentProps<typeof CommonDialogContent> & {
  initialFocus?: FocusTarget;
  finalFocus?: FocusTarget;
};
export function DialogContent({
  initialFocus,
  finalFocus,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onEscapeKeyDown,
  onPointerDownOutside,
  ...props
}: DialogContentProps) {
  const unsaved = React.useContext(UnsavedInputContext);
  const focus = useDialogFocusReturn({
    initialFocus,
    finalFocus,
    onOpenAutoFocus,
    onCloseAutoFocus,
  });
  return (
    <CommonDialogContent
      showCloseButton={false}
      {...props}
      data-pv-surface="admin"
      {...focus}
      onEscapeKeyDown={(event) => {
        if (unsaved) event.preventDefault();
        onEscapeKeyDown?.(event);
      }}
      onPointerDownOutside={(event) => {
        if (unsaved) event.preventDefault();
        onPointerDownOutside?.(event);
      }}
    />
  );
}
