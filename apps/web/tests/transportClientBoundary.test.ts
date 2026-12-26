import { ApiClient, transportApi } from '@pinvi/api-client';
import { expect, it } from 'vitest';

it('웹·앱 교통 상태와 여행 조회는 Pinvi 세션 경로만 사용한다', async () => {
  const calls: { url: string; headers: Headers }[] = [];
  const client = new ApiClient({
    baseUrl: 'https://pinvi.test',
    fetcher: async (input, init) => {
      calls.push({ url: String(input), headers: new Headers(init?.headers) });
      const data =
        calls.length === 1
          ? { enabled: true, layers: [] }
          : { radius_m: { fuel_station: 10000 }, layers: [] };
      return Response.json({ data, meta: {} });
    },
  });
  const api = transportApi(client);
  expect((await api.status()).enabled).toBe(true);
  await api.markersNear({ points: [{ lon: 127, lat: 37 }], layers: ['fuel_station'] });
  expect(calls.map((call) => call.url)).toEqual([
    'https://pinvi.test/transport/status',
    'https://pinvi.test/transport/markers-near?points=127.00000%2C37.00000&layers=fuel_station',
  ]);
  for (const { headers } of calls) {
    expect(headers.has('X-Kor-Travel-Transport-Service-Token')).toBe(false);
    expect(headers.has('X-Kor-Travel-Map-Service-Token')).toBe(false);
  }
});
