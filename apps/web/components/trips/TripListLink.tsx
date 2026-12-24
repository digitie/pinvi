'use client';

import { type HistoryEntryLike, stepsBackToTrips } from '@/lib/stepsBackToTrips';
import Link from 'next/link';
import type { ComponentProps, MouseEvent } from 'react';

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
