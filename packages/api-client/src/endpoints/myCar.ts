import {
  CarConnectSchema,
  CarReturnToSchema,
  CarVehicleUpdateSchema,
  MyCarSchema,
} from '@pinvi/schemas';
import { z } from 'zod';
import type { ApiClient } from '../client';

const path = '/users/me/car';

/** 내 차 — `docs/api/my-car.md`. 허용하지 않은 계정에는 모두 404다. */
export const myCarApi = (client: ApiClient) => ({
  get: (opts?: { signal?: AbortSignal }) =>
    client.request(path, { method: 'GET', schema: MyCarSchema, signal: opts?.signal }),

  connect: (returnTo: z.input<typeof CarReturnToSchema>) =>
    client.request(`${path}/connect`, {
      method: 'POST',
      body: JSON.stringify({ return_to: CarReturnToSchema.parse(returnTo) }),
      schema: CarConnectSchema,
    }),

  complete: (connect: string) =>
    client.request(`${path}/complete`, {
      method: 'POST',
      body: JSON.stringify({ connect }),
      schema: MyCarSchema,
    }),

  refresh: () => client.request(`${path}/refresh`, { method: 'POST', schema: MyCarSchema }),

  updateVehicle: (vehicleId: string, body: z.input<typeof CarVehicleUpdateSchema>) =>
    client.request(`${path}/vehicles/${z.uuid().parse(vehicleId)}`, {
      method: 'PATCH',
      body: JSON.stringify(CarVehicleUpdateSchema.parse(body)),
      schema: MyCarSchema,
    }),

  disconnect: () => client.requestNoContent(path, { method: 'DELETE' }),
});
