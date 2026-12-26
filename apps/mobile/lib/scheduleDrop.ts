import type { PoiMoveTarget } from '@pinvi/domain';

export type DropZone = PoiMoveTarget & { top: number; bottom: number; next: string | null };

export function scheduleDrop(zones: DropZone[], y: number): PoiMoveTarget | null {
  const row = zones.find(({ top, bottom }) => y >= top && y <= bottom);
  if (!row) return null;
  return {
    dayIndex: row.dayIndex,
    beforePoiId: y < (row.top + row.bottom) / 2 ? row.beforePoiId : row.next,
  };
}
