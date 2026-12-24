'use client';

import Link from 'next/link';
import type { ComponentProps, MouseEvent } from 'react';

interface HistoryEntryLike {
  index: number;
  url: string | null;
}

/** 바로 앞 화면이 여행 목록이면 거기까지의 거리(음수)다. 같은 화면이 창마다 남긴 기록은 건너뛴다. */
export function stepsBackToTrips(
  entries: readonly HistoryEntryLike[],
  current: HistoryEntryLike | null,
): number | null {
  if (!current?.url) return null;
  const here = new URL(current.url).pathname;
  for (let index = current.index - 1; index >= 0; index -= 1) {
    const url = entries[index]?.url;
    if (!url) return null;
    const { pathname } = new URL(url);
    if (pathname === here) continue;
    return pathname === '/trips' ? index - current.index : null;
  }
  return null;
}

/**
 * 여행 화면에서 여행 목록으로 나간다. 목록에서 왔으면 그 자리로 되돌아가고, 아니면 지금 자리를 목록으로 바꾼다.
 * 어느 쪽이든 목록에서 뒤로 가기를 눌러도 나온 여행이 다시 열리지 않는다.
 */
export function TripListLink(props: Omit<ComponentProps<typeof Link>, 'href' | 'replace'>) {
  const leave = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    const { navigation } = window as unknown as {
      navigation?: { entries: () => HistoryEntryLike[]; currentEntry: HistoryEntryLike | null };
    };
    const steps = navigation && stepsBackToTrips(navigation.entries(), navigation.currentEntry);
    if (!steps) return;
    event.preventDefault();
    window.history.go(steps);
  };
  return <Link href="/trips" replace onClick={leave} {...props} />;
}
