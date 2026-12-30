import { describe, expect, it } from 'vitest';
import { ApiClient, isVersionConflictError, poiApi } from '../index';

const baseUrl = 'https://example.invalid/v1';

describe('poiApi.delete', () => {
  it('확인한 방문의 버전만 If-Match로 보내고 기존 두 인자 호출에는 헤더를 붙이지 않는다', async () => {
    const calls: Request[] = [];
    const pois = poiApi(
      new ApiClient({
        baseUrl,
        fetcher: async (url, init) => {
          calls.push(new Request(url, init));
          return new Response(null, { status: 204 });
        },
      }),
    );

    await expect(pois.delete('trip', 'visit', 17)).resolves.toBeUndefined();
    await pois.delete('trip', 'visit');
    await pois.delete('trip', 'visit', 0);

    expect(calls.map((req) => req.headers.get('If-Match'))).toEqual(['17', null, '0']);
    for (const req of calls) {
      expect(req.url).toBe(baseUrl + '/trips/trip/pois/visit');
      expect(req.method).toBe('DELETE');
      expect(req.body).toBeNull();
    }
  });

  it('버전 충돌은 조건 없는 재시도 없이 호출자에게 전달한다', async () => {
    let attempts = 0;
    const pois = poiApi(
      new ApiClient({
        baseUrl,
        fetcher: async () => {
          attempts++;
          return Response.json(
            { error: { code: 'VERSION_CONFLICT', message: '다시 불러와 주세요.' } },
            { status: 409 },
          );
        },
      }),
    );

    await expect(pois.delete('trip', 'visit', 1)).rejects.toSatisfy(isVersionConflictError);
    expect(attempts).toBe(1);
  });
});
