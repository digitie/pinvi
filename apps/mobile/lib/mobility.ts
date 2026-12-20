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

export function useSearch() {
  return mobility.useSearch(apiClient);
}
export function useParking(place: mobility.Place) {
  return mobility.useParking(apiClient, place);
}
export function useShelters(visible: boolean, bbox: string | null) {
  return mobility.useShelters(apiClient, visible, bbox);
}
