import { buildManualPoiCreate, type ManualPoiCreateInput } from '@pinvi/domain';
import type { PoiCreate } from '@pinvi/schemas';

export const emptyManualFields = { isPrivate: false, note: '', category: '' };
export type ManualFields = typeof emptyManualFields;
export type ManualPlaceInput = ManualPoiCreateInput & ManualFields;

export function manualPoiCreate(
  input: ManualPlaceInput,
  day: number,
  last: string | null,
): PoiCreate {
  const body = buildManualPoiCreate(input, day, last);
  return {
    ...body,
    is_private: input.isPrivate,
    user_note: input.note.trim() || null,
    feature_snapshot: {
      ...body.feature_snapshot,
      ...(input.category && { category: input.category }),
    },
  };
}
