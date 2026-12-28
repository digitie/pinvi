import { ApiClient, telegramApi } from '@pinvi/api-client';
import { TelegramSendRequestSchema } from '@pinvi/schemas';
import { expect, it } from 'vitest';

const requestId = '11111111-1111-4111-8111-111111111111';
const first = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const second = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

it('전송 본문은 확인한 수신자를 중복 없이 정렬하고 구형 호출은 해당 필드를 생략한다', async () => {
  const bodies: unknown[] = [];
  const client = new ApiClient({
    baseUrl: 'http://test',
    fetcher: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json(
        { error: { code: 'TELEGRAM_TARGETS_CHANGED', message: '대상 변경' } },
        { status: 409 },
      );
    },
  });
  const api = telegramApi(client);
  const conflict = { status: 409, code: 'TELEGRAM_TARGETS_CHANGED' };
  await expect(
    api.sendItinerary('trip', requestId, 2, [second, first.toUpperCase(), first], 'a'.repeat(64)),
  ).rejects.toMatchObject(conflict);
  await expect(api.sendItinerary('trip', requestId)).rejects.toMatchObject(conflict);
  expect(bodies).toEqual([
    {
      request_id: requestId,
      scope: 'day',
      day_index: 2,
      expected_target_ids: [first, second],
      expected_content_digest: 'a'.repeat(64),
    },
    { request_id: requestId, scope: 'trip' },
  ]);
});

it('빈 목록, 잘못된 ID, 네 개 이상의 수신자를 거부한다', () => {
  for (const ids of [
    [],
    ['invalid'],
    [first, second, requestId, '33333333-3333-4333-8333-333333333333'],
  ]) {
    expect(
      TelegramSendRequestSchema.safeParse({
        request_id: requestId,
        scope: 'trip',
        expected_target_ids: ids,
      }).success,
    ).toBe(false);
  }
});

it('전체와 일차 미리보기에서 서버가 만든 본문과 확인 값을 함께 받는다', async () => {
  const paths: string[] = [];
  const data = { message: '메모: 첫째 날', content_digest: 'a'.repeat(64), day_indexes: [1, 2] };
  const api = telegramApi(
    new ApiClient({
      baseUrl: 'http://test',
      fetcher: async (url) => {
        paths.push(String(url));
        return Response.json({ data });
      },
    }),
  );
  expect(await api.previewItinerary('trip')).toEqual(data);
  expect(await api.previewItinerary('trip', 1)).toEqual(data);
  expect(paths).toEqual([
    'http://test/trips/trip/telegram/preview',
    'http://test/trips/trip/telegram/preview?day_index=1',
  ]);
});
