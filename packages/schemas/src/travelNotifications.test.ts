import { expect, it } from 'vitest';
import {
  PushNotificationDataSchema,
  TravelNotificationPreferencesPatchSchema,
  TripWeatherPeriodSchema,
} from './travelNotifications';

it('retains explicit opt-outs without filling omitted settings', () => {
  const patch = { push: { weekly: false, departure_days: [] } };
  expect(TravelNotificationPreferencesPatchSchema.parse(patch)).toStrictEqual(patch);
  for (const push of [
    { weekday: 7 },
    { send_time: '24:00' },
    { departure_days: [1, 1] },
    { departure_days: [3] },
  ]) {
    expect(TravelNotificationPreferencesPatchSchema.safeParse({ push }).success).toBe(false);
  }
});

it('accepts string FCM fields and discards untrusted link destinations', () => {
  const data = {
    v: '1',
    kind: 'departure_brief',
    event_id: 'event',
    day_index: '1',
    date: '2027-01-08',
  };
  expect(PushNotificationDataSchema.parse({ ...data, url: 'ignored' })).toEqual(data);
  expect(PushNotificationDataSchema.safeParse({ ...data, day_index: 1 }).success).toBe(false);
  expect(PushNotificationDataSchema.safeParse({ ...data, date: '2027-02-29' }).success).toBe(false);
});

it('accepts unavailable weather values and validates icons and percentages', () => {
  const period = {
    label: 'Unavailable',
    icon: 'unknown',
    temperature_c: null,
    precipitation_probability: null,
  };
  expect(TripWeatherPeriodSchema.parse(period)).toEqual(period);
  expect(TripWeatherPeriodSchema.safeParse({ ...period, icon: 'typhoon' }).success).toBe(false);
  expect(
    TripWeatherPeriodSchema.safeParse({ ...period, precipitation_probability: 101 }).success,
  ).toBe(false);
});
