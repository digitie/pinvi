'use client';

import { Popover } from '@kor-travel/ui/popover';
import type { ComponentProps } from 'react';

/** 메뉴와 설명 풍선. 뒤로 가기로도 닫힌다. */
export function BackPopover(props: Omit<ComponentProps<typeof Popover>, 'backDismiss'>) {
  return <Popover {...props} backDismiss />;
}
