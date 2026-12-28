import {
  TelegramTargetCreateSchema,
  TelegramTargetSchema,
  TelegramPreferencesSchema,
  TelegramItineraryPreviewSchema,
  TelegramSendRequestSchema,
  TelegramNotificationSchema,
} from '@pinvi/schemas';
import { z } from 'zod';
import type { ApiClient } from '../client';

const telegramPreferencesPatchSchema = TelegramPreferencesSchema.partial()
  .strict()
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), {
    message: '변경할 알림 설정을 선택하세요.',
  });

/** `/users/me/telegram-targets` — `docs/integrations/telegram.md` §6 (T-106). */
export const telegramApi = (client: ApiClient) => ({
  listTargets: () =>
    client.request('/users/me/telegram-targets', {
      method: 'GET',
      schema: z.array(TelegramTargetSchema),
    }),

  createTarget: (body: z.input<typeof TelegramTargetCreateSchema>) =>
    client.request('/users/me/telegram-targets', {
      method: 'POST',
      body: JSON.stringify(TelegramTargetCreateSchema.parse(body)),
      schema: TelegramTargetSchema,
    }),

  verifyTarget: (targetId: string) =>
    client.request(`/users/me/telegram-targets/${targetId}/verify`, {
      method: 'POST',
      schema: TelegramTargetSchema,
    }),

  setDefaultTarget: (targetId: string) =>
    client.request(`/users/me/telegram-targets/${targetId}/default`, {
      method: 'PUT',
      schema: TelegramTargetSchema,
    }),

  testTarget: (targetId: string) =>
    client.requestNoContent(`/users/me/telegram-targets/${targetId}/test`, { method: 'POST' }),

  deleteTarget: (targetId: string) =>
    client.requestNoContent(`/users/me/telegram-targets/${targetId}`, {
      method: 'DELETE',
    }),

  preferences: () =>
    client.request('/users/me/telegram-notification-preferences', {
      method: 'GET',
      schema: TelegramPreferencesSchema,
    }),
  savePreferences: (body: z.input<typeof TelegramPreferencesSchema>) =>
    client.request('/users/me/telegram-notification-preferences', {
      method: 'PUT',
      body: JSON.stringify(TelegramPreferencesSchema.parse(body)),
      schema: TelegramPreferencesSchema,
    }),
  patchPreferences: (changes: z.input<typeof telegramPreferencesPatchSchema>) =>
    client.request('/users/me/telegram-notification-preferences', {
      method: 'PATCH',
      body: JSON.stringify(telegramPreferencesPatchSchema.parse(changes)),
      schema: TelegramPreferencesSchema,
    }),
  previewItinerary: (tripId: string, dayIndex?: number, opts?: { signal?: AbortSignal }) =>
    client.request(
      `/trips/${tripId}/telegram/preview${dayIndex === undefined ? '' : `?day_index=${dayIndex}`}`,
      {
        method: 'GET',
        schema: TelegramItineraryPreviewSchema,
        signal: opts?.signal,
        cache: 'no-store',
      },
    ),
  sendItinerary: (
    tripId: string,
    requestId: string,
    dayIndex?: number,
    expectedTargetIds?: string[],
    expectedContentDigest?: string,
  ) =>
    client.request(`/trips/${tripId}/telegram/send`, {
      method: 'POST',
      body: JSON.stringify(
        TelegramSendRequestSchema.parse({
          request_id: requestId,
          scope: dayIndex === undefined ? 'trip' : 'day',
          day_index: dayIndex,
          expected_target_ids: expectedTargetIds,
          expected_content_digest: expectedContentDigest,
        }),
      ),
      schema: TelegramNotificationSchema,
    }),
  notifications: (tripId?: string) =>
    client.request(
      `/users/me/telegram-notifications${tripId ? `?trip_id=${encodeURIComponent(tripId)}` : ''}`,
      {
        method: 'GET',
        schema: z.array(TelegramNotificationSchema),
      },
    ),

  // trip ↔ target 연결 (§6.5/6.6)
  listTripTargets: (tripId: string) =>
    client.request(`/trips/${tripId}/telegram-targets`, {
      method: 'GET',
      schema: z.array(TelegramTargetSchema),
    }),

  linkTripTarget: (tripId: string, targetId: string) =>
    client.request(`/trips/${tripId}/telegram-targets`, {
      method: 'POST',
      body: JSON.stringify({ telegram_target_id: targetId }),
      schema: TelegramTargetSchema,
    }),

  unlinkTripTarget: (tripId: string, targetId: string) =>
    client.requestNoContent(`/trips/${tripId}/telegram-targets/${targetId}`, {
      method: 'DELETE',
    }),
});
