import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import Page from '../app/(admin)/admin/ai-places/page';

const now = '2026-12-27T00:00:00Z';
const row = {
  allowed_actions: ['reject', 'hide', 'show', 'publish', 'edit', 'restore', 'refresh'],
  feature_id: 'branch',
  name: '중앙점',
  address: '서울',
  revision: 3,
  status: 'review',
  hidden: false,
  updated_at: now,
  next_auto_at: null,
  error: null,
  history: [{ revision: 2, action: 'edit', created_at: now, reason: '이전 정정' }],
  data: { visit: { hours: '10시' } },
  candidate: { visit: { hours: '11시' } },
};
afterEach(() => {
  vi.unstubAllGlobals();
});
async function setup(fail = false, hidden = false, overrides: Record<string, unknown> = {}) {
  let current = { ...row, hidden, ...overrides };
  const request = vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      if (fail) return Response.json({}, { status: 409 });
      current = { ...row, revision: 4, allowed_actions: [] as string[] };
      return Response.json({ data: current });
    }
    return Response.json({ data: { items: [current], total: 1 } });
  });
  vi.stubGlobal('fetch', request);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Page />
    </QueryClientProvider>,
  );
  await screen.findByText('이전 정정');
  return request;
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const reason = () =>
  fireEvent.change(screen.getByLabelText('처리 사유'), { target: { value: ' 공식 확인 ' } });
test.each([
  ['다시 조사', 'refresh'],
  ['선택 반영', 'publish'],
])('%s requires explicit scope and reason', async (label, action) => {
  const request = await setup(false, false, action === 'refresh' ? { candidate: null } : {});
  if (action === 'publish') expect(screen.getByText(/11시/)).toBeInTheDocument();
  click(label);
  reason();
  expect(screen.getByRole('button', { name: label + ' 확인' })).toBeDisabled();
  fireEvent.click(screen.getByLabelText('방문 정보'));
  expect(request).toHaveBeenCalledTimes(1);
  click(label + ' 확인');
  await screen.findByText(/처리 완료 · v4/);
  expect(request.mock.calls[1]?.[0]).toBe('/api/admin-proxy/admin/ai-places/branch/action');
  expect(JSON.parse(String(request.mock.calls[1]?.[1].body))).toEqual({
    action,
    fields: ['visit'],
    revision: 3,
    reason: '공식 확인',
  });
});
test('rejects invalid edits and preserves the published revision on conflict', async () => {
  const request = await setup(true);
  click('내용 수정');
  reason();
  fireEvent.change(screen.getByRole('textbox', { name: /공개본 수정/ }), {
    target: { value: '[]' },
  });
  click('내용 수정 확인');
  expect(screen.getByRole('alert')).toHaveTextContent('JSON');
  expect(request).toHaveBeenCalledTimes(1);
  click('이전 판 복원');
  reason();
  fireEvent.change(screen.getByRole('combobox', { name: /복원할 판/ }), { target: { value: '2' } });
  click('이전 판 복원 확인');
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('최신 판'));
  expect(screen.getByText(/10시/)).toBeInTheDocument();
  expect(JSON.parse(String(request.mock.calls[1]?.[1].body))).toEqual({
    action: 'restore',
    revision: 3,
    restore_revision: 2,
    reason: '공식 확인',
  });
  expect(request).toHaveBeenCalledTimes(2);
});

test.each([
  ['숨기기', 'hide'],
  ['다시 표시', 'show'],
  ['후보 반려', 'reject'],
  ['내용 수정', 'edit'],
])('%s sends only the confirmed action', async (label, action) => {
  const request = await setup(false, action === 'show');
  click(label);
  reason();
  const data = { visit: { hours: '12시' } };
  if (action === 'edit')
    fireEvent.change(screen.getByRole('textbox', { name: /공개본 수정/ }), {
      target: { value: JSON.stringify(data) },
    });
  click(label + ' 확인');
  await screen.findByText(/처리 완료 · v4/);
  expect(JSON.parse(String(request.mock.calls[1]?.[1].body))).toEqual({
    action,
    revision: 3,
    reason: '공식 확인',
    ...(action === 'edit' ? { data } : {}),
  });
});
test('search sends encoded filters without starting research', async () => {
  const request = await setup();
  fireEvent.change(screen.getByLabelText('장소 검색'), { target: { value: '서울 & 중앙' } });
  fireEvent.change(screen.getByLabelText('검토 상태'), { target: { value: 'failed' } });
  click('검색');
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  const params = new URL(request.mock.calls[1]![0], 'https://example.org').searchParams;
  expect(Object.fromEntries(params)).toEqual({
    q: '서울 & 중앙',
    status: 'failed',
    limit: '20',
    offset: '0',
  });
  expect(request.mock.calls[1]![1].method).not.toBe('POST');
});

test('reviewer sees only granted actions and loses controls after POST', async () => {
  await setup(false, false, { allowed_actions: ['reject', 'hide', 'unknown'] });
  expect(screen.getByRole('button', { name: '숨기기' })).toBeEnabled();
  for (const name of ['내용 수정', '선택 반영', '이전 판 복원'])
    expect(screen.queryByRole('button', { name })).toBeNull();
  click('후보 반려');
  reason();
  click('후보 반려 확인');
  await screen.findByText(/처리 완료/);
  expect(screen.queryByRole('button', { name: '숨기기' })).toBeNull();
});
test.each([undefined, null, 'publish', ['publish', false], []])(
  'fails closed for invalid or empty permissions %#',
  async (allowed) => {
    await setup(false, false, { allowed_actions: allowed });
    expect(screen.getByText('현재 가능한 작업이 없습니다.')).toBeInTheDocument();
  },
);
test('compares dated evidence and limits candidate scope', async () => {
  await setup(false, false, {
    candidate: {
      category: 'museum',
      menus: [],
      photos: [],
      sources: [{ id: 'a', title: '기관', url: 'https://museum.example/info' }],
      exhibitions: [
        { title: '봄', start_date: '2026-03-01', end_date: '2026-04-01', source_ids: ['a'] },
      ],
    },
  });
  fireEvent.change(screen.getByLabelText(/관람일 예시/), { target: { value: '2026-04-01' } });
  expect(screen.getByText('기간 내')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /근거 · 기관/ })).toHaveAttribute(
    'href',
    'https://museum.example/info',
  );
  expect(screen.queryByRole('button', { name: '다시 조사' })).toBeNull();
  click('선택 반영');
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  expect(screen.getByLabelText('전시·행사')).toBeEnabled();
});

test('새 후보의 운영시간 원본은 중첩된 Common 필드까지 확인할 수 있다', async () => {
  await setup(false, false, {
    candidate: {
      visit: {
        opening_hours: {
          timezone: 'Asia/Seoul',
          partial: true,
          periods: [{ open: { day: 1, time: '0900' }, close: { day: 1, time: '1800' } }],
        },
      },
    },
  });
  fireEvent.click(screen.getByText('운영시간 원본'));
  expect(screen.getByText(/Asia\/Seoul/)).toHaveTextContent('0900');
  expect(screen.queryByText(/\[object Object\]/)).toBeNull();
});

test('공개된 저신뢰 정보도 사후 검토할 수 있다', async () => {
  await setup(false, false, {
    status: 'ready',
    data: { confidence: 1, visit: { hours: '10시' } },
    candidate: null,
  });
  expect(screen.getAllByText('AI 신뢰도 1/5')).toHaveLength(2);
  expect(screen.queryByText('새 조사 후보')).toBeNull();
  expect(screen.getByRole('button', { name: '숨기기' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '선택 반영' })).toBeNull();
});
