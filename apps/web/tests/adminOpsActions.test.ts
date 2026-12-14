import { ActionButton } from '@kor-travel/ui/ops';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { opsActions } from '@/lib/admin-ops';

const fetcher = vi.fn<typeof fetch>();
const target = { kind: 'signature', id: 'sample' };
const intent = {
  actionId: '8f3a91c2-36bc-4ac6-8cd3-3a1c9989dd02',
  action: 'failure.ack',
  target,
};
const meta = { request_id: 'sample', duration_ms: 2 };

beforeEach(() => {
  fetcher.mockReset();
  vi.stubGlobal('fetch', fetcher);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function conflict(code: string, actionId: string | null, result?: string) {
  return Response.json(
    { title: 'Conflict', status: 409, code, action_id: actionId, result, request_id: 'sample' },
    { status: 409, headers: { 'content-type': 'application/problem+json' } },
  );
}

it('진행 중인 409 차단 뒤에는 같은 키로 조회하고 같은 본문과 키로 재시도한다', async () => {
  fetcher
    .mockImplementationOnce(async (_, init) =>
      conflict(
        'IDEMPOTENCY_IN_PROGRESS',
        new Headers(init?.headers).get('Idempotency-Key'),
        'blocked',
      ),
    )
    .mockResolvedValueOnce(Response.json({ data: { result: 'unknown' }, meta }))
    .mockResolvedValueOnce(Response.json({ data: { result: 'accepted' }, meta }, { status: 202 }));

  render(
    createElement(ActionButton, {
      allowed: { action: intent.action, tier: 0 },
      label: '확인 표시',
      run: (request) =>
        opsActions.run({ ...request, target: { ...target, kind: 'failure_signature' } }),
      checkStatus: opsActions.checkStatus,
    }),
  );
  const button = screen.getByRole('button', { name: '확인 표시' });
  fireEvent.click(button);
  const check = await screen.findByRole('button', { name: '결과 확인' });
  expect(button).toBeDisabled();
  const [url, init] = fetcher.mock.calls[0]!;
  const headers = new Headers(init?.headers);
  const key = headers.get('Idempotency-Key');
  expect(key).toBeTruthy();
  expect(String(url)).toMatch(/\/admin\/ops\/actions$/);
  expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
  expect(headers.get('content-type')).toBe('application/json');
  expect(JSON.parse(String(init?.body))).toEqual({ action: intent.action, target });

  fireEvent.click(check);
  fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(button).toBeEnabled());
  expect(fetcher).toHaveBeenCalledTimes(3);
  const [lookup, get] = fetcher.mock.calls[1]!;
  expect(lookup).toBe(url + '/' + key);
  expect(get?.method ?? 'GET').toBe('GET');
  expect(get?.body).toBeUndefined();
  const [retry, post] = fetcher.mock.calls[2]!;
  expect(retry).toBe(url);
  expect(new Headers(post?.headers).get('Idempotency-Key')).toBe(key);
  expect(post?.body).toBe(init?.body);
});

it('result가 없는 진행 중 응답도 미확정이며 키 불일치는 확정 차단이다', async () => {
  fetcher
    .mockResolvedValueOnce(conflict('IDEMPOTENCY_IN_PROGRESS', intent.actionId))
    .mockResolvedValueOnce(conflict('IDEMPOTENCY_KEY_MISMATCH', intent.actionId, 'blocked'));
  await expect(opsActions.run(intent)).resolves.toMatchObject({
    result: 'unknown',
    httpStatus: 409,
    reason_code: 'IDEMPOTENCY_IN_PROGRESS',
  });
  await expect(opsActions.run(intent)).resolves.toMatchObject({
    result: 'blocked',
    httpStatus: 409,
    reason_code: 'IDEMPOTENCY_KEY_MISMATCH',
  });
});

it('인증 클라이언트의 응답 검증과 확정 결과가 없는 오류를 유지한다', async () => {
  fetcher
    .mockResolvedValueOnce(Response.json({ data: { result: 'accepted' } }))
    .mockResolvedValueOnce(
      Response.json({ title: 'Not Found', status: 404, code: 'ACTION_NOT_FOUND' }, { status: 404 }),
    );
  await expect(opsActions.run(intent)).rejects.toMatchObject({ code: 'RESPONSE_SHAPE_INVALID' });
  await expect(opsActions.checkStatus(intent.actionId)).rejects.toMatchObject({
    code: 'ACTION_NOT_FOUND',
    status: 404,
  });
});

it.each(['ticket', 'poll'])(
  '역할 회수 404는 %s 전송을 종료하고 현재 세션을 폐기한다',
  async (kind) => {
    const { getOpsTicket, pollOps } = await import('@/lib/admin-ops');
    const invalidated = vi.fn();
    window.addEventListener('pinvi.admin.logout', invalidated, { once: true });
    fetcher.mockResolvedValueOnce(
      Response.json(
        {
          error: { code: 'RESOURCE_NOT_FOUND', message: 'Not found.' },
        },
        { status: 404 },
      ),
    );
    await expect(kind === 'ticket' ? getOpsTicket() : pollOps('subs')).rejects.toMatchObject({
      status: 403,
    });
    expect(invalidated).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);
