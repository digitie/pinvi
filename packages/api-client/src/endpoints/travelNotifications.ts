import {
  PushInstallationRequestSchema,
  TravelNotificationAckSchema,
  TravelNotificationListSchema,
  TravelNotificationPreferencesPatchSchema,
  TravelNotificationPreferencesSchema,
  TripDayWeatherBriefSchema,
  TripNotificationPreviewRequestSchema,
  TripNotificationPreviewSchema,
  TripNotificationSendRequestSchema,
} from '@pinvi/schemas';
import { z } from 'zod';
import type { ApiClient } from '../client';

const preferencesPath = '/users/me/travel-notification-preferences';
const installationPath = (id: string) => `/users/me/push-installations/${z.uuid().parse(id)}`;

export const userNotifications = (client: ApiClient) => ({
  getTravelNotificationPreferences: () =>
    client.request(preferencesPath, { method: 'GET', schema: TravelNotificationPreferencesSchema }),

  patchTravelNotificationPreferences: (
    body: z.input<typeof TravelNotificationPreferencesPatchSchema>,
  ) =>
    client.request(preferencesPath, {
      method: 'PATCH',
      body: JSON.stringify(TravelNotificationPreferencesPatchSchema.parse(body)),
      schema: TravelNotificationPreferencesSchema,
    }),

  putPushInstallation: (
    installationId: string,
    body: z.input<typeof PushInstallationRequestSchema>,
  ) =>
    client.request(installationPath(installationId), {
      method: 'PUT',
      body: JSON.stringify(PushInstallationRequestSchema.parse(body)),
      schema: TravelNotificationAckSchema,
    }),

  deletePushInstallation: (installationId: string) =>
    client.request(installationPath(installationId), {
      method: 'DELETE',
      schema: TravelNotificationAckSchema,
    }),

  testPushInstallation: (installationId: string) =>
    client.request(`${installationPath(installationId)}/test`, {
      method: 'POST',
      schema: TravelNotificationAckSchema,
    }),

  listTravelNotifications: ({ cursor, limit }: { cursor?: string; limit?: number } = {}) => {
    const query = new URLSearchParams();
    if (cursor !== undefined) query.set('cursor', cursor);
    if (limit !== undefined) query.set('limit', String(limit));
    const params = query.toString();
    return client.request(`/users/me/travel-notifications${params ? '?' + params : ''}`, {
      method: 'GET',
      schema: TravelNotificationListSchema,
    });
  },
});

export const tripNotifications = (client: ApiClient) => ({
  getDayWeatherBrief: (tripId: string, dayIndex: number) =>
    client.request(`/trips/${tripId}/days/${z.int().positive().parse(dayIndex)}/weather/brief`, {
      method: 'GET',
      schema: TripDayWeatherBriefSchema,
    }),

  previewNotification: (
    tripId: string,
    body: z.input<typeof TripNotificationPreviewRequestSchema>,
  ) =>
    client.request(`/trips/${tripId}/notifications/preview`, {
      method: 'POST',
      body: JSON.stringify(TripNotificationPreviewRequestSchema.parse(body)),
      schema: TripNotificationPreviewSchema,
    }),

  sendNotification: (tripId: string, body: z.input<typeof TripNotificationSendRequestSchema>) =>
    client.request(`/trips/${tripId}/notifications/send`, {
      method: 'POST',
      body: JSON.stringify(TripNotificationSendRequestSchema.parse(body)),
      schema: TravelNotificationAckSchema,
    }),
});
