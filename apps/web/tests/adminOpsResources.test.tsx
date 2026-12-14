import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import ResourcesPage from '../app/(admin)/admin/ops/resources/page';
import { readOps } from '@/lib/admin-ops';

vi.mock('@/lib/admin-ops', () => ({ readOps: vi.fn() }));

const meta = { request_id: 'r', duration_ms: 1 };
beforeEach(() => vi.resetAllMocks());

it('운영 메뉴를 볼 수 있어도 서버 자원 권한이 없으면 표본을 읽지 않는다', async () => {
  vi.mocked(readOps).mockResolvedValue({ data: { capabilities: ['logs'] }, meta });
  render(<ResourcesPage />);
  await screen.findByRole('alert');
  expect(readOps).toHaveBeenCalledTimes(1);
  expect(vi.mocked(readOps).mock.calls[0]?.[0]).toBe('/capabilities');
});

it('관리자 자원 경로로 취소 가능한 조회를 보내고 다른 앱의 값을 만들지 않는다', async () => {
  const data = {
    hosts: [], containers: [], db: null, concurrency: null, run_queue: null,
    valkey: { connected_clients: 0, used_memory: 0 },
  };
  vi.mocked(readOps)
    .mockResolvedValueOnce({ data: { capabilities: ['resources'] }, meta })
    .mockResolvedValueOnce({ data, meta });
  const { unmount } = render(<ResourcesPage />);
  expect(await screen.findByRole('heading', { name: 'Valkey' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'PostgreSQL' })).toBeNull();
  const [path, schema, init] = vi.mocked(readOps).mock.calls[1]!;
  expect(path).toBe('/resources');
  expect(schema.safeParse({ ...data, valkey: 'invalid' }).success).toBe(false);
  unmount();
  expect(init?.signal?.aborted).toBe(true);
});
