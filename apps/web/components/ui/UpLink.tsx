'use client';

import { goBackTo } from '@/lib/goBackTo';
import Link from 'next/link';
import type { ComponentProps, MouseEvent } from 'react';

/**
 * 위 화면으로 나가는 링크. 그 화면에서 왔으면 그 자리로 되돌아가고, 아니면 지금 자리를 그 화면으로 바꾼다.
 * 어느 쪽이든 나간 뒤 뒤로 가기를 눌러도 나온 화면이 다시 열리지 않는다.
 */
export function UpLink({
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, 'href' | 'replace' | 'onClick'> & { href: string }) {
  const leave = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    if (goBackTo(href)) event.preventDefault();
  };
  return <Link href={href} replace onClick={leave} {...props} />;
}
