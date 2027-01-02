import { describe, expect, it } from 'vitest';
import { ApiClient, myCarApi } from '../index';

const id = '67a85cab-1ad6-42f5-8628-2e40785c6097';

describe('내 차 endpoint', () => {
  it('경로와 본문을 보내고 모르는 값은 보내지 않는다', async () => {
    const calls: unknown[] = [];
    const api = myCarApi(
      new ApiClient({
        baseUrl: 'https://example.invalid/v1',
        fetcher: async (url, init) => {
          calls.push([init?.method, String(url).slice(26), init?.body ?? null]);
          if (init?.method === 'DELETE') return Response.json({ data: { revoked: false } });
          return Response.json({
            data: String(url).endsWith('/connect')
              ? { authorize_url: 'https://account.example.invalid/authorize' }
              : {
                  state: 'not_connected',
                  problem: null,
                  read_at: null,
                  reading: false,
                  cars: [],
                  previous_revoked: false,
                },
          });
        },
      }),
    );
    await api.get();
    await api.connect('app');
    expect(await api.complete('handoff')).toMatchObject({ previous_revoked: false });
    await api.refresh();
    await api.updateVehicle(id, { fuel_type: 'diesel' });
    expect(await api.disconnect()).toEqual({ revoked: false });
    expect(calls).toEqual([
      ['GET', '/users/me/car', null],
      ['POST', '/users/me/car/connect', '{"return_to":"app"}'],
      ['POST', '/users/me/car/complete', '{"connect":"handoff"}'],
      ['POST', '/users/me/car/refresh', null],
      ['PATCH', `/users/me/car/vehicles/${id}`, '{"fuel_type":"diesel"}'],
      ['DELETE', '/users/me/car', null],
    ]);
    expect(() => api.updateVehicle('other', { is_primary: true })).toThrow();
    expect(() => api.connect('https://evil.example' as 'web')).toThrow();
  });
});
