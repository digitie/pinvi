import { describe, expect, it } from 'vitest';
import { ApiClient, tripApi, userApi } from '../index';

const baseUrl = 'https://example.invalid/v1';
const id = '67a85cab-1ad6-42f5-8628-2e40785c6097';
const ok = { ok: true };

function fixture(data: unknown) {
  const calls: unknown[] = [];
  const client = new ApiClient({
    baseUrl,
    fetcher: async (url, init) => {
      calls.push([
        init?.method,
        String(url),
        init?.body ? JSON.parse(String(init.body)) : undefined,
      ]);
      return Response.json({ data });
    },
  });
  return { user: userApi(client), trip: tripApi(client), calls };
}

describe('travel notification endpoints', () => {
  it('unwraps preferences and patches only the specified channel fields', async () => {
    const preferences = {
      push: {
        departure_days: [7, 2, 1],
        daily: true,
        weekly: false,
        weather: false,
        trip_created: true,
        trip_invitation: true,
        trip_join: true,
        send_time: '08:00',
        weekday: 0,
      },
      telegram: { departure_days: [] },
    };
    const { user, calls } = fixture(preferences);
    const patch = { telegram: { departure_days: [] } };
    expect(await user.getTravelNotificationPreferences()).toEqual(preferences);
    expect(await user.patchTravelNotificationPreferences(patch)).toEqual(preferences);
    const path = baseUrl + '/users/me/travel-notification-preferences';
    expect(calls).toEqual([
      ['GET', path, undefined],
      ['PATCH', path, patch],
    ]);
  });

  it('uses one installation UUID for registration, test and removal', async () => {
    const { user, calls } = fixture(ok);
    const body = { token: 'fake', preview: false };
    expect(await user.putPushInstallation(id, body)).toEqual(ok);
    expect(await user.testPushInstallation(id)).toEqual(ok);
    expect(await user.deletePushInstallation(id)).toEqual(ok);
    expect(() => user.deletePushInstallation('bad')).toThrow();
    const path = baseUrl + '/users/me/push-installations/' + id;
    expect(calls).toEqual([
      ['PUT', path, body],
      ['POST', path + '/test', undefined],
      ['DELETE', path, undefined],
    ]);
  });

  it('preserves opaque cursors and handles the final page', async () => {
    const page = {
      items: [{ id: 'event', kind: 'daily', status: 'sent', created_at: '2027-01-01T00:00:00Z' }],
      next_cursor: null,
    };
    const { user, calls } = fixture(page);
    expect(await user.listTravelNotifications({ cursor: '+/=', limit: 5 })).toEqual(page);
    expect(calls).toEqual([
      ['GET', baseUrl + '/users/me/travel-notifications?cursor=%2B%2F%3D&limit=5', undefined],
    ]);
  });

  it('preserves missing periods alongside zero values', async () => {
    const brief = {
      date: '2027-01-01',
      places: [
        {
          name: 'Beach',
          times: [],
          morning: null,
          afternoon: null,
          daily: { label: 'Clear', icon: 'sun', precipitation_probability: 0, temperature_c: 0 },
        },
      ],
    };
    const { trip, calls } = fixture(brief);
    expect(await trip.getDayWeatherBrief(id, 1)).toEqual(brief);
    expect(calls).toEqual([['GET', baseUrl + '/trips/' + id + '/days/1/weather/brief', undefined]]);
  });

  it.each([null, 2])(
    'previews then sends day_index %s with fingerprint and request UUID',
    async (day_index) => {
      const preview = fixture({ fingerprint: 'abc', device_count: 1, text: 'Preview' });
      const { fingerprint } = await preview.trip.previewNotification(id, { day_index });
      const send = fixture(ok);
      const body = { day_index, fingerprint, request_id: id };
      expect(await send.trip.sendNotification(id, body)).toEqual(ok);
      expect(() => send.trip.sendNotification(id, { ...body, request_id: 'bad' })).toThrow();
      const path = baseUrl + '/trips/' + id + '/notifications/';
      expect(preview.calls).toEqual([['POST', path + 'preview', { day_index }]]);
      expect(send.calls).toEqual([['POST', path + 'send', body]]);
    },
  );

  it('rejects a negative acknowledgement', async () => {
    await expect(fixture({ ok: false }).user.testPushInstallation(id)).rejects.toThrow();
  });
});
