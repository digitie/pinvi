'use client';

import { type HistoryEntryLike, stepsBackToTrips } from '@/lib/stepsBackToTrips';
import Link from 'next/link';
import type { ComponentProps, MouseEvent } from 'react';

/** `path`가 바로 앞 화면이면 그 자리로 되돌아간다. 아니면 `false`다. */
export function goBackTo(path: string): boolean {
  const { navigation } = window as unknown as {
    navigation?: { entries: () => HistoryEntryLike[]; currentEntry: HistoryEntryLike | null };
  };
  const steps = navigation && stepsBackToTrips(navigation.entries(), navigation.currentEntry, path);
  if (!steps) return false;
  window.history.go(steps);
  return true;
}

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
