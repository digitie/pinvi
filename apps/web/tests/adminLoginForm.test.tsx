import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AdminLoginPage from '@/app/(admin)/admin/login/page';

const mocks = vi.hoisted(() => ({
  fetch: vi.fn<typeof fetch>(),
  replace: vi.fn(),
  search: '',
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mocks.search),
}));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.search = '';
  vi.stubGlobal('fetch', mocks.fetch);
  vi.stubGlobal('location', { ...window.location, replace: mocks.replace });
});
afterEach(() => vi.unstubAllGlobals());

function openLogin() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(
    <QueryClientProvider client={queryClient}>
      <AdminLoginPage />
    </QueryClientProvider>,
  );
  return {
    queryClient,
    username: container.querySelector<HTMLInputElement>('[name=username]')!,
    password: container.querySelector<HTMLInputElement>('[name=password]')!,
    form: container.querySelector('form')!,
  };
}

describe('Pinvi 관리자 로그인 화면', () => {
  it('공용 화면에 Pinvi의 이름과 안내를 쓴다', () => {
    const { form, username } = openLogin();
    const main = screen.getByRole('main');
    expect(screen.getByTestId('admin-login')).toContainElement(main);
    expect(main).toHaveClass('bg-surface-soft');
    expect(screen.getByTestId('admin-login-form')).toBe(form);
    expect(screen.getByLabelText('아이디')).toBe(username);
    expect(screen.getByText('관리자 전용 계정으로 로그인하세요.')).toBeVisible();
  });

  it('웹 서버에 로그인하고 이전 계정의 캐시를 지운 뒤 서버가 정한 화면으로 간다', async () => {
    mocks.search = 'next=/admin/users';
    mocks.fetch.mockResolvedValue(Response.json({ ok: true, next: '/admin/users' }));
    const { username, password, queryClient } = openLogin();
    queryClient.setQueryData(['admin', 'me'], { roles: ['operator'] });
    const user = userEvent.setup();
    await user.type(username, 'admin');
    await user.type(password, 'example-pass-123');
    await user.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/admin/users'));
    const [url, init] = mocks.fetch.mock.calls[0]!;
    expect(url).toBe('/api/auth/login');
    expect(JSON.parse(String(init?.body))).toEqual({
      username: 'admin',
      password: 'example-pass-123',
      next: '/admin/users',
    });
    expect(queryClient.getQueryData(['admin', 'me'])).toBeUndefined();
  });

  it('틀린 비밀번호는 이동하지 않고 알린다', async () => {
    mocks.fetch.mockResolvedValue(Response.json({ error: 'INVALID' }, { status: 401 }));
    const { username, password, form } = openLogin();
    fireEvent.change(username, { target: { value: 'admin' } });
    fireEvent.change(password, { target: { value: 'example-pass-123' } });
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByRole('alert')).not.toBeEmptyDOMElement());
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
