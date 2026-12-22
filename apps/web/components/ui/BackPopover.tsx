'use client';

import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { Popover } from '@kor-travel/ui/popover';
import { useState, type ComponentProps } from 'react';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';

/** 메뉴와 설명 풍선. 모바일에서는 뒤로 가기로도 닫힌다. */
export function BackPopover({
  open,
  onOpenChange,
  ...props
}: Omit<ComponentProps<typeof Popover>, 'defaultOpen'>) {
  const mobile = useMobileWebLayout();
  const [local, setLocal] = useState(false);
  const shown = open ?? local;
  const change = (next: boolean) => {
    setLocal(next);
    onOpenChange?.(next);
  };
  useBackDismiss({ open: shown && mobile, onDismiss: () => change(false) });
  return <Popover {...props} open={shown} onOpenChange={change} />;
}
