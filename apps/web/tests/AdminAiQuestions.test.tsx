import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import Page from '../app/(admin)/admin/ai-places/page';

const row = {
  feature_id: 'place',
  name: '휴양지',
  address: '서울',
  revision: 1,
  status: 'ready',
  hidden: false,
  updated_at: '2026-12-29T00:00:00Z',
  next_auto_at: null,
  error: null,
  history: [],
  data: { category: 'general', tips: [{ text: '정비일 확인' }] },
  candidate: null,
  allowed_actions: ['lock_classification', 'refresh'],
  original_code: '04010000',
  effective_code: '04010000',
  is_private: true,
};
const initial = [{ id: 'tips', text: '알아두면 좋은 점은?', hidden: false }];
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
afterEach(() => vi.unstubAllGlobals());

async function setup(conflict = false) {
  let revision = 1;
  let questions = initial;
  const request = vi.fn(async (url: string, init: RequestInit) => {
    const ok = (data: unknown) => Response.json({ data });
    if (url.includes('/place/action')) return ok(row);
    if (url.includes('/questions')) {
      if (init.method === 'POST') {
        const change = JSON.parse(String(init.body));
        if (url.endsWith('/preview'))
          return ok({ affected: 149, prompt: '조사 문구', questions: change.questions });
        revision++;
        if (conflict) return Response.json({}, { status: 409 });
        questions = change.questions;
        return ok({ revision });
      }
      return ok({
        revision,
        scope: 'common',
        parent: null,
        defaults_version: '1',
        questions,
        defaults: initial,
        inherited: [],
        history: [],
        catalog: [{ code: '04010000', label: '온천·스파 > 온천', depth: 2, state: 'inherited' }],
      });
    }
    return ok({
      items: [row],
      total: 1,
      can_manage_questions: true,
      classification_options: { '04010000': '온천', '01040000': '문화시설' },
    });
  });
  vi.stubGlobal('fetch', request);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  );
  await screen.findByRole('button', { name: '질문 관리' });
  return request;
}

test('관리자는 범용 질문을 편집하고 적용 범위를 확인한 뒤 사유와 함께 게시한다', async () => {
  const request = await setup();
  click('질문 관리');
  const text = await screen.findByDisplayValue(initial[0]!.text);
  fireEvent.change(text, { target: { value: '출입구 위치는?' } });
  click('변경 비교 및 미리보기');
  const publish = await screen.findByRole('button', { name: '게시 확인' });
  expect(publish).toBeDisabled();
  expect(screen.getByText(/149개 분류의/)).toBeInTheDocument();
  fill('변경 사유', '동선 확인');
  fireEvent.click(publish);
  await screen.findByText('게시 완료 · v2');
  const writes = request.mock.calls.filter(([url]) => url.endsWith('/questions/common'));
  expect(writes).toHaveLength(1);
  expect(JSON.parse(String(writes[0]![1].body))).toEqual({
    revision: 1,
    action: 'publish',
    reason: '동선 확인',
    questions: [{ id: 'tips', text: '출입구 위치는?', hidden: false }],
  });
});

test('버전 충돌 시 편집을 보존하고 게시를 차단한다', async () => {
  await setup(true);
  click('질문 관리');
  await screen.findByDisplayValue(initial[0]!.text);
  click('질문 추가');
  fill('2. 직접 수정', '현장 접수는?');
  click('2번 질문 위로');
  fill('변경 사유', '테스트');
  click('변경 비교 및 미리보기');
  fireEvent.click(await screen.findByRole('button', { name: '게시 확인' }));
  await screen.findByText('최신 판 다시 불러오기');
  expect(screen.getByDisplayValue('현장 접수는?')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '게시 확인' })).toBeDisabled();
  click('최신 판 다시 불러오기');
  await screen.findByText(/질문 관리 · v2/);
  expect(screen.getByText('현장 접수는?')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '게시 확인' })).toBeNull();
});

test('개인 핀은 재조사를 숨기고 관리자가 고른 분류 코드만 고정 요청으로 전달한다', async () => {
  const request = await setup();
  expect(screen.queryByRole('button', { name: '다시 조사' })).toBeNull();
  click('분류 고정');
  fireEvent.change(screen.getByRole('combobox', { name: /고정할 분류/ }), {
    target: { value: '01040000' },
  });
  fill('처리 사유', '공식 확인');
  click('분류 고정 확인');
  await waitFor(() =>
    expect(request.mock.calls.some(([url]) => url.endsWith('/place/action'))).toBe(true),
  );
  expect(JSON.parse(String(request.mock.calls[1]![1].body))).toEqual({
    revision: 1,
    action: 'lock_classification',
    code: '01040000',
    reason: '공식 확인',
  });
});
