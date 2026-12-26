import AdminSystemPage from '@/app/(admin)/admin/system/page';
import { adminOpsSession } from '@/lib/admin-ops-session';
import { apiClient } from '@/lib/admin-api';
import { queryKeys } from '@pinvi/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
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
  const { container } = render(
    <QueryClientProvider client={client}>
      <AdminSystemPage />
    </QueryClientProvider>,
  );
  const name = 'Pinvi 데이터베이스 점검';
  expect(screen.queryByRole('button', { name })).toBeNull();
  expect(container.querySelector('[data-section="checks"]')).toBeNull();
  identity('a', ['operator']);
  const button = await screen.findByRole('button', { name });
  expect(button.closest('[data-slot="settings-workspace"] [data-section]')).toHaveAttribute(
    'data-section',
    'checks',
  );
  expect(request).not.toHaveBeenCalled();
  await userEvent.click(button);
  expect(request).toHaveBeenCalledWith(
    '/admin/api-checks/database',
    expect.objectContaining({ method: 'POST', signal: expect.any(AbortSignal) }),
  );
  expect(await screen.findByText('정상 · 4 ms')).toBeInTheDocument();
  act(() => adminOpsSession.invalidate());
  expect(screen.getByText('점검 전')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name }));
  await screen.findByText('정상 · 4 ms');
  identity('b', ['admin']);
  expect(await screen.findByText('점검 전')).toBeInTheDocument();
  request.mockImplementationOnce(() => new Promise(() => {}));
  await userEvent.click(screen.getByRole('button', { name }));
  const signal = request.mock.calls.at(-1)?.[1]?.signal;
  expect(signal?.aborted).toBe(false);
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'pinvi.admin.logout' }));
  });
  expect(signal?.aborted).toBe(true);
  expect(screen.getByText('점검 전')).toBeInTheDocument();
  identity('b', ['cpo']);
  await waitFor(() => expect(screen.queryByRole('button', { name })).toBeNull());
  expect(container.querySelector('[data-section="checks"]')).toBeNull();
  request.mockRestore();
});
