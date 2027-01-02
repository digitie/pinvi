import {
  CarConnectedSchema,
  CarConnectSchema,
  CarDisconnectSchema,
  CarReturnToSchema,
  CarVehicleUpdateSchema,
  MyCarSchema,
} from '@pinvi/schemas';
import { z } from 'zod';
import type { ApiClient } from '../client';

const path = '/users/me/car';
/** 서버가 현대자동차를 기다리는 가장 긴 시간(연결을 마칠 때 70초 안쪽)보다 길다. */
const timeoutMs = 90_000;

/** 내 차 — `docs/api/my-car.md`. 허용하지 않은 계정에는 모두 404다. */
export const myCarApi = (client: ApiClient) => ({
  get: (opts?: { signal?: AbortSignal }) =>
    client.request(path, { method: 'GET', schema: MyCarSchema, signal: opts?.signal, timeoutMs }),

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
      schema: CarConnectedSchema,
      timeoutMs,
    }),

  refresh: () =>
    client.request(`${path}/refresh`, { method: 'POST', schema: MyCarSchema, timeoutMs }),

  updateVehicle: (vehicleId: string, body: z.input<typeof CarVehicleUpdateSchema>) =>
    client.request(`${path}/vehicles/${z.uuid().parse(vehicleId)}`, {
      method: 'PATCH',
      body: JSON.stringify(CarVehicleUpdateSchema.parse(body)),
      schema: MyCarSchema,
    }),

  disconnect: () =>
    client.request(path, { method: 'DELETE', schema: CarDisconnectSchema, timeoutMs }),
});
