import { ApiClient, ApiError } from '@pinvi/api-client';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const HEADER_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const BODY_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

async function failure(response: Response, kind: 'json' | 'empty' = 'json'): Promise<ApiError> {
  const client = new ApiClient({ baseUrl: 'https://pinvi.test', fetcher: async () => response });
  const sent =
    kind === 'json'
      ? client.request('/items', { schema: z.object({ id: z.string() }) })
      : client.requestNoContent('/items', { method: 'DELETE' });
  const error = await sent.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

const problem = (extra: Record<string, unknown> = {}) => ({
  type: 'about:blank',
  title: '찾을 수 없습니다.',
  status: 404,
  code: 'NOT_FOUND',
  ...extra,
});

describe('오류의 요청 번호', () => {
  it.each(['json', 'empty'] as const)('응답 헤더의 번호를 담는다(%s)', async (kind) => {
    const response = Response.json(problem({ request_id: BODY_ID }), {
      status: 404,
      headers: { 'X-Request-ID': HEADER_ID },
    });
    const error = await failure(response, kind);
    expect(error.requestId).toBe(HEADER_ID);
    expect(error.code).toBe('NOT_FOUND');
  });

  it('헤더를 읽지 못하면 본문의 번호를 쓴다', async () => {
    const error = await failure(Response.json(problem({ request_id: BODY_ID }), { status: 404 }));
    expect(error.requestId).toBe(BODY_ID);
  });

  it('감싼 오류와 형식이 다른 성공 응답에도 번호를 담는다', async () => {
    const headers = { 'X-Request-ID': HEADER_ID };
    const wrapped = { error: { code: 'BUSY', message: '잠시 뒤에 다시 시도해 주세요.' } };
    expect((await failure(Response.json(wrapped, { status: 409, headers }))).requestId).toBe(
      HEADER_ID,
    );
    const mismatch = await failure(Response.json({ data: { id: 1 } }, { headers }));
    expect(mismatch).toMatchObject({ code: 'RESPONSE_SHAPE_INVALID', requestId: HEADER_ID });
  });

  it('번호가 없거나 번호 모양이 아니면 비워 둔다', async () => {
    expect((await failure(new Response('실패', { status: 502 }))).requestId).toBeUndefined();
    const odd = Response.json(problem({ request_id: '<b>1</b>' }), { status: 404 });
    expect((await failure(odd)).requestId).toBeUndefined();
  });
});
