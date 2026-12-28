import { useStationTrail as useSharedTrail } from '@pinvi/hooks';
export type { TrailStation, StationTrail } from '@pinvi/hooks';

/**
 * 초점을 상세로 옮긴다. 누른 버튼은 새 역을 그리며 사라지므로, 먼저 옮겨야 상세를 닫을 때 처음 연 곳으로 초점이 돌아간다.
 */
function focusPanel() {
  document.activeElement
    ?.closest<HTMLElement>('[data-slot="detail-sheet"]')
    ?.focus({ preventScroll: true });
}

export function useStationTrail(rootKey: string | null) {
  return useSharedTrail(rootKey, focusPanel);
}
