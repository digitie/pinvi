export interface HistoryEntryLike {
  index: number;
  url: string | null;
}

/** 바로 앞 화면이 여행 목록(또는 `to`)이면 거기까지의 거리(음수)다. 같은 화면이 창마다 남긴 기록은 건너뛴다. */
export function stepsBackToTrips(
  entries: readonly HistoryEntryLike[],
  current: HistoryEntryLike | null,
  to = '/trips',
): number | null {
  if (!current?.url) return null;
  const here = new URL(current.url).pathname;
  for (let index = current.index - 1; index >= 0; index -= 1) {
    const url = entries[index]?.url;
    if (!url) return null;
    const { pathname } = new URL(url);
    if (pathname === here) continue;
    return pathname === to ? index - current.index : null;
  }
  return null;
}
