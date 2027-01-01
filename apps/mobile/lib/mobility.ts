import { AppState } from 'react-native';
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
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') check();
  });
  return () => subscription.remove();
}

export function useSearch(saved?: mobility.SearchSaved) {
  return mobility.useSearch(apiClient, subscribeResume, saved);
}
export function useParking(place: mobility.Place) {
  return mobility.useParking(apiClient, place, subscribeResume);
}
export function useShelters(visible: boolean, bbox: string | null, saved?: mobility.SheltersSaved) {
  return mobility.useShelters(apiClient, visible, bbox, saved);
}
