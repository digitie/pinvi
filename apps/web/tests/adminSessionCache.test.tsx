import { useQueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stubAdminSession } from './fixtures/adminSession';
import { ApiError, queryKeys } from '@pinvi/api-client';
import AdminLayout from '@/app/(admin)/admin/layout';
import AdminUsersPage from '@/app/(admin)/admin/users/page';

const mocks = vi.hoisted(() => ({ me: vi.fn(), logout: vi.fn(), list: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: mocks.replace,
  usePathname: () => '/admin/users',
  useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  adminApi: () => ({ listUsers: mocks.list }),
}));

beforeEach(() => stubAdminSession(mocks));
afterEach(() => vi.unstubAllGlobals());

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

it.each([
  { role: 'cpo', pending: false },
  { role: 'admin', pending: false },
  { role: 'cpo', pending: true },
  { role: 'cpo', pending: false, refetch: 'b' },
  { role: 'cpo', pending: false, refetch: 'a' },
  { role: 'admin', pending: false, refetch: 'b' },
])(
  '세션 변경 후 $role 계정에 이전 행을 넘기지 않는다 (로그아웃 대기 $pending, 재조회 $refetch)',
  async ({ role, pending, refetch }) => {
    vi.clearAllMocks();
    const admin = { user_id: 'a', username: 'admin-a', roles: ['admin'] };
    const id = refetch ?? (role === 'admin' ? 'a' : 'b');
    const next = { user_id: id, username: 'admin-' + id, roles: [role] };
    localStorage.removeItem('pinvi.admin.logout');
    const logout = deferred<void>();
    if (pending) mocks.logout.mockReturnValueOnce(logout.promise);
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
          <button
            onClick={() =>
              void client.refetchQueries({ queryKey: queryKeys.admin.me(), exact: true })
            }
          >
            계정 재조회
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
    if (pending) {
      fireEvent.click(screen.getByRole('button', { name: '로그아웃' }));
      await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce());
    }
    if (refetch) {
      fireEvent.click(screen.getByText('계정 재조회'));
      await waitFor(() => expect(mocks.me).toHaveBeenCalledTimes(2));
    } else {
      act(() => {
        window.dispatchEvent(
          new StorageEvent('storage', { key: 'pinvi.admin.logout', newValue: '1' }),
        );
      });
      await waitFor(() => expect(screen.queryByText('목록 재조회')).toBeNull());
      expect(screen.queryAllByText('previous')).toHaveLength(0);
    }
    if (pending) {
      await act(async () => logout.reject(new Error('offline')));
      expect(screen.queryByText(/로그아웃하지 못했습니다/)).toBeNull();
      expect(localStorage.getItem('pinvi.admin.logout')).toBeNull();
    }
    await act(async () => identity.resolve(next));
    await waitFor(() => expect(screen.getByTestId('admin-me')).toHaveTextContent(next.username));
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

it('역할 순서와 다른 조회의 변경은 캐시를 유지하고 계정 교체는 인증 응답만 넘긴다', async () => {
  vi.clearAllMocks();
  const first = { user_id: 'a', username: 'admin-a', roles: ['admin', 'user'] };
  const second = { ...first, user_id: 'b', username: 'admin-b' };
  mocks.me.mockResolvedValue(first);
  const clients = new Set<ReturnType<typeof useQueryClient>>();
  function CacheActions() {
    const client = useQueryClient();
    return (
      <button
        onClick={() => {
          clients.add(client);
          client.setQueryData(['admin', 'other'], second);
          client.setQueryData(queryKeys.admin.me(), { ...first, roles: ['user', 'admin'] });
        }}
      >
        역할 순서 변경
      </button>
    );
  }
  render(
    <AdminLayout>
      <CacheActions />
    </AdminLayout>,
  );
  fireEvent.click(await screen.findByText('역할 순서 변경'));
  const [original] = clients;
  await waitFor(() => expect(screen.getByTestId('admin-me')).toHaveTextContent(first.username));
  expect(original!.getQueryData(['admin', 'other'])).toEqual(second);
  act(() => {
    original!.setQueryData(queryKeys.admin.me(), second);
  });
  await waitFor(() => expect(screen.getByTestId('admin-me')).toHaveTextContent(second.username));
  expect(original!.getQueryCache().getAll()).toHaveLength(0);
  expect(mocks.me).toHaveBeenCalledOnce();
});
