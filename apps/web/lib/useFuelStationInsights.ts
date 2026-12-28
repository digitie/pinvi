'use client';

import { apiClient } from '@/lib/api';
import { useFuelStationInsights as useSharedFuel } from '@pinvi/hooks';
import type { FuelProductCode } from '@pinvi/schemas';

export {
  classifyTransportError as classify,
  useTransportRemote as useRemote,
  MAX_RETRY_WAIT_SECONDS,
  type InsightState,
} from '@pinvi/hooks';

export function useFuelStationInsights(
  stationId: string | null,
  productCode: FuelProductCode | null,
) {
  return useSharedFuel(apiClient, stationId, productCode);
}
