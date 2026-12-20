import { useQueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ApiError } from '@pinvi/api-client';
import AdminLayout from '@/app/(admin)/admin/layout';
import AdminUsersPage from '@/app/(admin)/admin/users/page';

const mocks = vi.hoisted(() => ({ me: vi.fn(), list: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: mocks.replace,
  usePathname: () => '/admin/users',
  useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  authApi: () => ({ adminIdentity: mocks.me }),
  adminApi: () => ({ listUsers: mocks.list }),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function page(nickname: string) {
  return {
    total: 1,
    items: [
      {
        user_id: 'one',
        email_masked: 'a***@example.test',
        nickname,
        status: 'active',
        roles: ['user'],
        created_at: '2026-12-21T00:00:00Z',
      },
    ],
  };
}

it.each(['cpo', 'admin'])(
  '탭 로그아웃 후 %s 세션에 이전 목록과 지연 응답을 넘기지 않는다',
  async (role) => {
    vi.clearAllMocks();
    const admin = { user_id: 'a', email: 'a@example.test', roles: ['admin'] };
    const next =
      role === 'admin' ? admin : { user_id: 'b', email: 'b@example.test', roles: ['cpo'] };
    const identity = deferred<typeof admin>();
    const late = deferred<ReturnType<typeof page>>();
    const fresh = deferred<ReturnType<typeof page>>();
    mocks.me.mockResolvedValueOnce(admin).mockReturnValueOnce(identity.promise);
    mocks.list
      .mockResolvedValueOnce(page('previous'))
      .mockReturnValueOnce(late.promise)
      .mockReturnValue(fresh.promise);

    function Users() {
      const client = useQueryClient();
      return (
        <>
          <button onClick={() => void client.refetchQueries({ queryKey: ['admin', 'users'] })}>
            목록 재조회
          </button>
          <AdminUsersPage />
        </>
      );
    }
    render(
      <AdminLayout>
        <Users />
      </AdminLayout>,
    );
    await screen.findAllByText('previous');
    screen.getByText('목록 재조회').click();
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'pinvi.admin.logout', newValue: '1' }),
      );
    });
    await waitFor(() => expect(screen.queryByText('목록 재조회')).toBeNull());
    expect(screen.queryAllByText('previous')).toHaveLength(0);
    await act(async () => identity.resolve(next));
    await screen.findByText('목록 재조회');
    expect(screen.queryAllByText('previous')).toHaveLength(0);
    expect(mocks.list).toHaveBeenCalledTimes(3);
    await act(async () => late.resolve(page('late')));
    expect(screen.queryAllByText('late')).toHaveLength(0);
    if (role === 'cpo') {
      await act(async () => fresh.reject(new ApiError('FORBIDDEN', '조회 거부', 403)));
      await screen.findByTestId('admin-users-error', {}, { timeout: 3000 });
    } else {
      await act(async () => fresh.resolve(page('current')));
      await screen.findAllByText('current');
    }
    expect(screen.queryAllByText(/^(previous|late)$/)).toHaveLength(0);
    expect(mocks.replace).not.toHaveBeenCalled();
  },
);
