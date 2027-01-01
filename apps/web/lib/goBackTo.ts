import { type HistoryEntryLike, stepsBackToTrips } from '@/lib/stepsBackToTrips';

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

/** 이 화면 위에 쌓인 뒤로 가기 단계(열린 창·팝업)의 수. */
export function layersAbove(): number {
  const state = window.history.state as { ktBack?: { above?: number } } | null;
  return state?.ktBack?.above ?? 0;
}

/** 닫은 창의 방문 기록이 치워질 때까지 기다린다. 그 전에 바꾸면 화면이 아니라 창이 있던 자리가 바뀐다. */
export async function dialogEntriesGone() {
  for (let i = 0; i < 40; i++) {
    await new Promise((resolve) => setTimeout(resolve, 25));
    if (!layersAbove()) return;
  }
}
