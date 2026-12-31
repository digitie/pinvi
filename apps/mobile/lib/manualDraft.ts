import type { Coord } from '@pinvi/schemas';

/** 장소 직접 추가의 입력. 여행을 바꿔 골라도 지킨다. */
export type ManualDraft = {
  title: string;
  note: string;
  category: string;
  isPrivate: boolean;
  latitude: string;
  longitude: string;
};

/** 창을 연 뒤 적거나 고친 것이 있는가. */
export function isManualDraft(draft: ManualDraft, initial?: Coord) {
  return !!(
    draft.title ||
    draft.note ||
    draft.category ||
    draft.isPrivate ||
    draft.latitude !== (initial?.lat.toString() ?? '') ||
    draft.longitude !== (initial?.lon.toString() ?? '')
  );
}
