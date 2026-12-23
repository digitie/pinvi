import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { AdminEtlSummarySchema } from '@pinvi/schemas';
import { beforeEach, expect, test, vi } from 'vitest';
import AdminEtlPage from '../app/(admin)/admin/etl/page';

const mocks = vi.hoisted(() => ({
  summary: vi.fn(),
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
    listProviderImportJobs: async () => ({ items: [] }),
  }),
}));
function host(child: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.admin.me(), { user_id: 'operator', roles: ['operator'] });
  return { client, ...render(<QueryClientProvider client={client}>{child}</QueryClientProvider>) };
}
vi.mock('@/lib/admin-ops', () => ({
  readOps: (path: string, ...args: unknown[]) =>
    path === '/capabilities'
      ? Promise.resolve({
          data: { capabilities: ['overview', 'dagster'], actions: [], topics: [] },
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

test('ETL reads Common pipeline screens and refreshes them with an abort signal', async () => {
  mocks.summary.mockResolvedValue(snapshot());
  mocks.ops.mockImplementation(async (path: string) => {
    const meta = { request_id: 'req-1', duration_ms: 1, generated_at: '2026-10-05T00:00:00Z' };
    if (path === '/overview') return { data: { provided: [] }, meta };
    if (path === '/dagster/catalog') return { data: { locations: [] }, meta };
    return { data: { items: [] }, meta };
  });
  const { container } = host(<AdminEtlPage />);
  await waitFor(() =>
    expect(container.querySelector('[data-slot="dagster-catalog"]')).toBeInTheDocument(),
  );
  // PinVi 운영 요약 패널(`{ops}/panels`)은 Dagster 화면과 따로 읽는다.
  const dagsterCalls = () =>
    mocks.ops.mock.calls.filter(([path]) => path !== '/panels') as [
      string,
      unknown,
      { signal?: AbortSignal } | undefined,
    ][];
  expect(dagsterCalls().map(([path]) => path)).toEqual([
    '/overview',
    '/dagster/catalog',
    '/dagster/schedules',
  ]);
  expect(dagsterCalls()[0]![2]?.signal).toBeInstanceOf(AbortSignal);
  await waitFor(() =>
    expect(mocks.ops.mock.calls.filter(([path]) => path === '/panels')).toHaveLength(1),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Dagster 갱신' }));
  await waitFor(() => expect(dagsterCalls()).toHaveLength(6));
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
