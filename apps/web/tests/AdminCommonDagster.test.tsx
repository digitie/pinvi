import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { AdminEtlSummarySchema } from '@pinvi/schemas';
import { beforeEach, expect, test, vi } from 'vitest';
import { DagsterConsole } from '../components/admin/DagsterConsole';

const mocks = vi.hoisted(() => ({
  summary: vi.fn(),
  providers: vi.fn(async () => ({
    items: [],
    total: 0,
    schedule_source_status: 'ok',
    schedule_source_errors: [],
  })),
  ops: vi.fn(),
  push: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@pinvi/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pinvi/api-client')>()),
  adminApi: () => ({
    getEtlSummary: mocks.summary,
    listProviderSync: mocks.providers,
    listProviderImportJobs: async () => ({ items: [] }),
  }),
}));
function host(child: React.ReactNode, role = 'operator') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.admin.me(), { user_id: role, roles: [role] });
  return { client, ...render(<QueryClientProvider client={client}>{child}</QueryClientProvider>) };
}
vi.mock('@/lib/admin-ops', () => ({
  readOps: (path: string, ...args: unknown[]) =>
    path === '/capabilities'
      ? Promise.resolve({
          data: { capabilities: ['overview', 'dagster', 'panels'], actions: [], topics: [] },
        })
      : mocks.ops(path, ...args),
  opsLiveUrl: null,
  getOpsTicket: vi.fn(),
  pollOps: vi.fn(),
  opsActions: { run: vi.fn(), checkStatus: vi.fn() },
}));

function snapshot() {
  return AdminEtlSummarySchema.parse({
    generated_at: '2026-10-05T00:00:00Z',
    kor_travel_map: { status: 'down', dagster_status: 'unavailable' },
  });
}
beforeEach(() => {
  vi.clearAllMocks();
});

test('운영 개요가 발송·보존 처리 상태를 함께 읽는다', async () => {
  mocks.ops.mockImplementation(async (path: string) => ({
    data: path === '/panels' ? { items: [] } : { provided: [] },
    meta: { request_id: 'req-1', duration_ms: 1, generated_at: '2026-10-05T00:00:00Z' },
  }));
  const { default: Overview } = await import('../app/(admin)/admin/ops/page');
  host(<Overview />);
  expect(await screen.findByText('발송·보존 처리 상태')).toBeInTheDocument();
  await waitFor(() =>
    expect(mocks.ops.mock.calls.filter(([path]) => path === '/panels')).toHaveLength(1),
  );
});

test.each([
  ['dagster', '/dagster/catalog'],
  ['schedules', '/dagster/schedules'],
] as const)('%s 화면은 자기 자료만 읽고 갱신하면 다시 읽는다', async (view, path) => {
  mocks.ops.mockImplementation(async (target: string) => ({
    data: target === '/dagster/catalog' ? { locations: [] } : { items: [] },
    meta: { request_id: 'req-1', duration_ms: 1, generated_at: '2026-10-05T00:00:00Z' },
  }));
  host(<DagsterConsole view={view} />);
  await waitFor(() => expect(mocks.ops.mock.calls.map(([target]) => target)).toEqual([path]));
  expect(mocks.ops.mock.calls[0]![2]?.signal).toBeInstanceOf(AbortSignal);
  fireEvent.click(await screen.findByRole('button', { name: 'Dagster 갱신' }));
  await waitFor(() => expect(mocks.ops.mock.calls.map(([target]) => target)).toEqual([path, path]));
});

test.each([
  ['operator', 1],
  ['cpo', 0],
])('지도 수집 상태는 %s 역할에서 요약을 %i번 읽는다', async (role, calls) => {
  mocks.summary.mockResolvedValue(snapshot());
  const { default: MapCollections } = await import('../app/(admin)/admin/provider-sync/page');
  host(<MapCollections />, role);
  await screen.findByText('데이터셋별 상태');
  await waitFor(() => expect(mocks.providers).toHaveBeenCalled());
  await waitFor(() => expect(mocks.summary).toHaveBeenCalledTimes(calls));
  expect(screen.queryAllByText('지도 수집 요약')).toHaveLength(calls);
  if (!calls) return;
  expect(await screen.findByText('미가용')).toBeInTheDocument();
  fireEvent.click(screen.getByTestId('admin-provider-sync-refresh'));
  await waitFor(() => expect(mocks.summary).toHaveBeenCalledTimes(2));
});

test.each(['ok', 'unavailable'])(
  '운영 개요의 Dagster %s와 미지원 지표를 구분한다',
  async (status) => {
    const { default: Overview } = await import('../app/(admin)/admin/ops/page');
    mocks.ops.mockResolvedValue({
      data: {
        provided: ['running_runs', 'dependencies', 'open_signatures'],
        dependencies: [{ name: 'dagster', status }],
        running_runs: status === 'ok' ? { count: 0, items: [] } : null,
        open_signatures: { count: 0, items: [] },
      },
      meta: {
        generated_at: '2026-12-13T12:00:00Z',
        sources: [
          { name: 'dagster', status },
          { name: 'postgres', status: 'ok' },
        ],
      },
    });
    host(<Overview />);
    expect((await screen.findByText('대기열')).parentElement).toHaveTextContent(
      status === 'ok' ? '0' : '확인 불가',
    );
    expect(screen.queryByText('24시간 실패')).not.toBeInTheDocument();
  },
);
