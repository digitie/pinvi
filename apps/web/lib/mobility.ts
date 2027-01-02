import * as mobility from '@pinvi/hooks/mobility';
import { apiClient } from './api';

export {
  featureCategory,
  facility,
  inBounds,
  parkingFacts,
  placeFacts,
  resultRows,
  searches,
  stamp,
  type Place,
  type Search,
  type Shelters,
} from '@pinvi/hooks/mobility';

function subscribeResume(check: () => void) {
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', check);
  return () => {
    window.removeEventListener('focus', check);
    window.removeEventListener('pageshow', check);
    document.removeEventListener('visibilitychange', check);
  };
}

/** `initial`을 주면 그 시설과 검색어로 연다. */
export function useSearch(initial?: { dataset: mobility.Search; q: string }) {
  return mobility.useSearch(
    apiClient,
    subscribeResume,
    initial && { ...initial, draft: initial.q, offset: 0, selectedId: null },
  );
}
export function useParking(place: mobility.Place) {
  return mobility.useParking(apiClient, place, subscribeResume);
}
export function useShelters(visible: boolean, bbox: string | null) {
  return mobility.useShelters(apiClient, visible, bbox);
}
