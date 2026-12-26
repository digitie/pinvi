import type { OpsRunDetail, OpsRunEvent } from '@kor-travel/ui/ops';
import { ApiError, queryKeys } from '@pinvi/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import type { ZodType } from 'zod';
import AdminDagsterRunPage from '../app/(admin)/admin/etl/runs/[runId]/page';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-api', () => ({
  apiClient: {
    requestPayload: async (path: string, init: RequestInit, schema: ZodType) =>
      schema.parse(
        path === '/admin/ops/capabilities'
          ? {
              data: {
                capabilities: ['dagster'],
                actions: ['run.force_terminate', 'run.cancel'],
                topics: [],
              },
              meta,
            }
          : path.startsWith('/admin/ops/actions?')
            ? // 실행 상세 아래 동작 이력(공용 ActionHistory) — 이 시험은 상세·이벤트 순서만 본다.
              { data: { items: [] }, meta: { ...meta, page: { page_size: 20, next_cursor: null } } }
            : await request(path, init),
      ),
  },
}));
vi.mock('next/navigation', () => ({ useParams: () => ({ runId: 'run-1' }) }));

const path = '/admin/ops/dagster/runs/run-1';
const meta = { request_id: 'req-1', duration_ms: 1, generated_at: '2026-12-14T09:00:00Z' };
const step = 'load[a+b]';
const detail: OpsRunDetail = {
  run: {
    run_id: 'run-1',
    job_key: 'pinvi:load',
    status: 'FAILURE',
    tags: {},
    attempt: 1,
    created_at: null,
    started_at: null,
    ended_at: null,
    elapsed_ms: null,
    max_runtime_ms: null,
    parent_run_id: null,
    root_run_id: null,
    trigger: null,
    process: null,
  },
  steps: [{ step_key: step, status: 'FAILED', attempts: [], started_at: null, ended_at: null }],
  failure: {
    reason: 'STEP_FAILURE',
    chain: [{ level: 'exception', class: 'LoadError', message: '비공개 예외' }],
  },
  signature: null,
  same_signature_count_30d: null,
  stall: null,
  allowed_actions: [],
  event_cursor: null,
};

function page(message: string, next: string | null = null) {
  const event: OpsRunEvent = {
    log_id: 'event-1',
    at: meta.generated_at,
    event: 'STEP_FAILURE',
    level: 'ERROR',
    step_key: step,
    message,
  };
  return {
    data: { items: [event] },
    meta: { ...meta, page: { page_size: 200, next_cursor: next } },
  };
}

function mount(role: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.admin.me(), { user_id: 'user-1', roles: [role] });
  render(
    <QueryClientProvider client={client}>
      <AdminDagsterRunPage />
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => {
  request.mockReset().mockResolvedValueOnce({ data: detail, meta });
});

test('operator는 서명 커서로 이동하고 step과 오류 필터는 첫 쪽부터 조회한다', async () => {
  request
    .mockResolvedValueOnce(page('첫 이벤트', 'a+b/c='))
    .mockResolvedValueOnce(page('다음 이벤트'))
    .mockResolvedValueOnce(page('선택한 단계'))
    .mockResolvedValueOnce(page('선택한 오류'));
  mount('operator');
  await screen.findByText('첫 이벤트');
  expect(request.mock.calls[0]?.[0]).toBe(path);
  expect(request.mock.calls[1]?.[0]).toBe(path + '/events?page_size=200');
  expect(request.mock.calls[1]?.[1].signal).toBeInstanceOf(AbortSignal);

  // 실행 이벤트 쪽 넘김(아래 동작 이력 표의 쪽 넘김보다 앞).
  fireEvent.click(screen.getAllByRole('button', { name: '다음' })[0]!);
  await screen.findByText('다음 이벤트');
  const params = (index: number) =>
    Object.fromEntries(new URLSearchParams(request.mock.calls[index]?.[0].split('?')[1]));
  expect(params(2)).toEqual({ page_size: '200', cursor: 'a+b/c=' });
  fireEvent.change(screen.getByRole('combobox', { name: 'step' }), { target: { value: step } });
  await screen.findByText('선택한 단계');
  expect(params(3)).toEqual({ page_size: '200', step_key: step });
  fireEvent.click(screen.getByRole('switch', { name: '오류만 보기' }));
  await screen.findByText('선택한 오류');
  expect(params(4)).toEqual({ page_size: '200', step_key: step, errors_only: 'true' });
});

test('이벤트 403이면 실행 정보는 남기고 로그와 상세 JSON의 예외 메시지를 가린다', async () => {
  request
    .mockResolvedValueOnce(page('이전 이벤트', 'next'))
    .mockRejectedValueOnce(new ApiError('FORBIDDEN', '권한 없음', 403));
  const client = mount('admin');
  await screen.findByText('이전 이벤트');
  expect(screen.getByText('비공개 예외')).toBeInTheDocument();
  // 실행 이벤트 쪽 넘김(아래 동작 이력 표의 쪽 넘김보다 앞).
  fireEvent.click(screen.getAllByRole('button', { name: '다음' })[0]!);
  await screen.findByText('message 없음(로그 권한이 없거나 기록되지 않음)');
  expect(screen.queryByText('이벤트 로그')).not.toBeInTheDocument();
  expect(screen.queryByText('이전 이벤트')).not.toBeInTheDocument();
  expect(screen.getByText('run-1')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'JSON 보기' }));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('LoadError');
  expect(dialog).not.toHaveTextContent('비공개 예외');
  const cached = client.getQueriesData({ queryKey: ['admin', 'ops', 'runs'] });
  expect(JSON.stringify(cached)).not.toContain('비공개 예외');
});

test.each([
  [403, 'FORBIDDEN'],
  [404, 'RESOURCE_NOT_FOUND'],
] as const)('상세 재조회 %i이면 이전 실행과 이벤트를 모두 숨긴다', async (status, code) => {
  request
    .mockResolvedValueOnce(page('이전 이벤트'))
    .mockRejectedValueOnce(new ApiError(code, '권한 없음', status));
  const client = mount('admin');
  await screen.findByText('이전 이벤트');
  await act(async () => {
    await client.invalidateQueries({ queryKey: ['admin', 'ops', 'runs'] });
  });
  await waitFor(() => expect(screen.queryByText('run-1')).not.toBeInTheDocument());
  expect(screen.queryByText('이전 이벤트')).not.toBeInTheDocument();
  expect(screen.queryByText('비공개 예외')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'JSON 보기' })).not.toBeInTheDocument();
});

test('운영 콘솔 권한이 없으면 상세와 이벤트 모두 요청하지 않는다', () => {
  mount('user');
  expect(request).not.toHaveBeenCalled();
  expect(screen.queryByText('이벤트 로그')).not.toBeInTheDocument();
});

test.each(['operator', 'admin'])(
  '%s 역할과 서버 허용 목록을 함께 확인해 강제 종료를 표시한다',
  async (role) => {
    request
      .mockReset()
      .mockResolvedValueOnce({
        data: {
          ...detail,
          allowed_actions: [
            { action: 'run.force_terminate', tier: 3 },
            { action: 'run.cancel', tier: 1 },
          ],
        },
        meta,
      })
      .mockResolvedValueOnce(page('실행 이벤트 표본'));
    mount(role);
    await screen.findByRole('button', { name: '실행 취소' });
    expect(Boolean(screen.queryByRole('button', { name: '강제 종료' }))).toBe(role === 'admin');
  },
);
