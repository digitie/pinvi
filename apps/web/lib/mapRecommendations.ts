import { z } from 'zod';
import { apiClient } from '@/lib/api';
import type { Recommendation } from '@/lib/exploreKindFilters';

const schema = z.object({ selected: z.array(z.string()), active: z.boolean() });
const path = '/users/me/map-recommendations';

export const readRecommendations = (signal: AbortSignal) =>
  apiClient.request(path, { method: 'GET', schema, signal });
export const saveRecommendations = (selected: readonly Recommendation[], active: boolean) =>
  apiClient.request(path, { method: 'PUT', schema, body: JSON.stringify({ selected, active }) });
