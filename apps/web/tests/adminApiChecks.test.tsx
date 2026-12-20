import AdminSystemPage from '@/app/(admin)/admin/system/page';
import { apiClient } from '@/lib/api';
import { queryKeys } from '@pinvi/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

vi.mock('@/components/admin/OpsSystemPanels', () => ({
  DependencyHealth: () => null,
  SystemResources: () => null,
}));

it('운영 역할만 수동 점검하고 계정 전환 시 이전 결과를 지운다', async () => {
  const client = new QueryClient();
  const identity = (user_id: string, roles: unknown) =>
    client.setQueryData(queryKeys.admin.me(), { user_id, roles });
  identity('a', ['cpo']);
  const request = vi.spyOn(apiClient, 'request').mockResolvedValue({
    id: 'database',
    status: 'ok',
    elapsed_ms: 4,
  });
  render(
    <QueryClientProvider client={client}>
      <AdminSystemPage />
    </QueryClientProvider>,
  );
  const name = 'Pinvi 데이터베이스 점검';
  expect(screen.queryByRole('button', { name })).toBeNull();
  identity('a', ['operator']);
  const button = await screen.findByRole('button', { name });
  expect(request).not.toHaveBeenCalled();
  await userEvent.click(button);
  expect(request).toHaveBeenCalledWith(
    '/admin/api-checks/database',
    expect.objectContaining({ method: 'POST', signal: expect.any(AbortSignal) }),
  );
  expect(await screen.findByText('정상 · 4 ms')).toBeInTheDocument();
  identity('b', ['admin']);
  expect(await screen.findByText('점검 전')).toBeInTheDocument();
  request.mockRestore();
});
