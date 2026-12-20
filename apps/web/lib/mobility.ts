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

export function useSearch() {
  return mobility.useSearch(apiClient, subscribeResume);
}
export function useParking(place: mobility.Place) {
  return mobility.useParking(apiClient, place, subscribeResume);
}
export function useShelters(visible: boolean, bbox: string | null) {
  return mobility.useShelters(apiClient, visible, bbox);
}
