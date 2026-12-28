import { z } from 'zod';

const departureDays = z
  .array(z.int().refine((day) => [7, 2, 1].includes(day)))
  .refine((days) => new Set(days).size === days.length);
const telegramPreferences = z.object({ departure_days: departureDays });
const pushPreferences = telegramPreferences.extend({
  daily: z.boolean(),
  weekly: z.boolean(),
  weather: z.boolean(),
  trip_created: z.boolean(),
  trip_invitation: z.boolean(),
  trip_join: z.boolean(),
  send_time: z.iso.time({ precision: -1 }),
  weekday: z.int().min(0).max(6),
});

export const TravelNotificationPreferencesSchema = z.object({
  push: pushPreferences,
  telegram: telegramPreferences,
});
export type TravelNotificationPreferences = z.infer<typeof TravelNotificationPreferencesSchema>;

// Omitted fields retain consent. Only an explicit [] clears departure reminders.
export const TravelNotificationPreferencesPatchSchema = z.strictObject({
  push: pushPreferences.partial().strict().optional(),
  telegram: telegramPreferences.partial().strict().optional(),
});
export type TravelNotificationPreferencesPatch = z.infer<
  typeof TravelNotificationPreferencesPatchSchema
>;

export const PushInstallationRequestSchema = z.strictObject({
  token: z.string().min(1),
  preview: z.boolean(),
});
export const TravelNotificationAckSchema = z.object({ ok: z.literal(true) });

export const TravelNotificationSchema = z.object({
  id: z.string(),
  kind: z.string(),
  status: z.string(),
  created_at: z.string(),
});
export type TravelNotification = z.infer<typeof TravelNotificationSchema>;
export const TravelNotificationListSchema = z.object({
  items: z.array(TravelNotificationSchema),
  next_cursor: z.string().nullable(),
});
export type TravelNotificationList = z.infer<typeof TravelNotificationListSchema>;

export const PushNotificationDataSchema = z.object({
  v: z.literal('1'),
  kind: z.string().min(1),
  event_id: z.string().min(1),
  trip_id: z.uuid().optional(),
  day_index: z
    .string()
    .regex(/^[1-9]\d*$/)
    .optional(),
  date: z.iso.date().optional(),
});
export type PushNotificationData = z.infer<typeof PushNotificationDataSchema>;

export const TripNotificationPreviewRequestSchema = z.strictObject({
  day_index: z.int().positive().nullable(),
});
export const TripNotificationSendRequestSchema = TripNotificationPreviewRequestSchema.extend({
  fingerprint: z.string().min(1),
  request_id: z.uuid(),
});
export const TripNotificationPreviewSchema = z.object({
  fingerprint: z.string().min(1),
  device_count: z.int().nonnegative(),
  text: z.string(),
});
export type TripNotificationPreview = z.infer<typeof TripNotificationPreviewSchema>;

export const TripWeatherPeriodSchema = z.object({
  label: z.string(),
  icon: z.enum(['sun', 'cloud', 'partly_cloudy', 'rain', 'snow', 'sleet', 'fog', 'unknown']),
  precipitation_probability: z.number().min(0).max(100).nullable(),
  temperature_c: z.number().nullable(),
});
export type TripWeatherPeriod = z.infer<typeof TripWeatherPeriodSchema>;
export const TripWeatherBriefPlaceSchema = z.object({
  name: z.string(),
  times: z.array(z.string()),
  morning: TripWeatherPeriodSchema.nullable(),
  afternoon: TripWeatherPeriodSchema.nullable(),
  daily: TripWeatherPeriodSchema.nullable(),
});
export type TripWeatherBriefPlace = z.infer<typeof TripWeatherBriefPlaceSchema>;
export const TripDayWeatherBriefSchema = z.object({
  date: z.iso.date(),
  places: z.array(TripWeatherBriefPlaceSchema),
});
export type TripDayWeatherBrief = z.infer<typeof TripDayWeatherBriefSchema>;
