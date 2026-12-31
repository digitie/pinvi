import { expect, it } from 'vitest';
import { ApiClient, mobileAuthApi } from '../index';

it('네이티브 Google 요청은 시작과 교환 본문을 분리한다', async () => {
  const calls: Request[] = [];
  const nonce = 'a'.repeat(43);
  const baseUrl = 'https://pinvi.example';
  const api = mobileAuthApi(
    new ApiClient({
      baseUrl,
      fetcher: async (url, init) => {
        calls.push(new Request(url, init));
        if (calls.length === 1)
          return Response.json({ data: { client_id: 'client', nonce }, meta: {} });
        return Response.json(
          { error: { code: 'OAUTH_STATE_INVALID', message: '만료' } },
          { status: 400 },
        );
      },
    }),
  );
  await expect(api.nativeGoogleStart({ remember_me: true })).resolves.toEqual({
    client_id: 'client',
    nonce,
  });
  await expect(api.nativeGoogleExchange(nonce, 'synthetic')).rejects.toMatchObject({
    code: 'OAUTH_STATE_INVALID',
  });
  expect(calls.map((req) => req.url)).toEqual(
    ['start', 'exchange'].map((action) => baseUrl + '/mobile/auth/oauth/google/native/' + action),
  );
  expect(calls.map((req) => req.method)).toEqual(['POST', 'POST']);
  expect(await Promise.all(calls.map((req) => req.json()))).toEqual([
    { remember_me: true },
    { nonce, id_token: 'synthetic' },
  ]);
});
