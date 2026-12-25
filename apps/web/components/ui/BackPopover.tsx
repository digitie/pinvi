'use client';

import { Popover } from '@kor-travel/ui/popover';
import type { ComponentProps } from 'react';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';

/** 메뉴와 설명 풍선. 모바일에서는 뒤로 가기로도 닫힌다. */
export function BackPopover(props: Omit<ComponentProps<typeof Popover>, 'backDismiss'>) {
  return <Popover {...props} backDismiss={useMobileWebLayout()} />;
}
