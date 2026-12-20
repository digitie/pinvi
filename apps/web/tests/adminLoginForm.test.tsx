import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@pinvi/api-client';
import AdminLoginPage from '@/app/(admin)/admin/login/page';

const mocks = vi.hoisted(() => ({ login: vi.fn(), logout: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@pinvi/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pinvi/api-client')>()),
  authApi: () => ({ login: mocks.login, logout: mocks.logout }),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('location', { ...window.location, replace: mocks.replace });
  mocks.login.mockResolvedValue({ roles: ['admin'] });
});
afterEach(() => {
  vi.unstubAllGlobals();
});
function openLogin() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <AdminLoginPage />
    </QueryClientProvider>,
  );
  const username = rendered.container.querySelector<HTMLInputElement>('[name=username]')!;
  const password = rendered.container.querySelector<HTMLInputElement>('[name=password]')!;
  const form = rendered.container.querySelector('form')!;
  return { queryClient, username, password, form };
}
describe('Pinvi 공통 관리자 로그인', () => {
  it('공용 로그인 표면과 Pinvi 관리자 안내를 유지한다', () => {
    const { form, username } = openLogin();
    const main = screen.getByRole('main');
    expect(screen.getByTestId('admin-login')).toContainElement(main);
    expect(main).toHaveAttribute('data-kt-surface');
    expect(main).toHaveClass('bg-surface-soft');
    expect(screen.getByTestId('admin-login-form')).toBe(form);
    expect(screen.getByLabelText('이메일 또는 아이디')).toBe(username);
    expect(screen.getByText('관리자/운영자/CPO 계정으로 로그인하세요.')).toBeVisible();
  });
  it.each(['operator', 'cpo'])('%s 계정의 고정 로그인 ID를 그대로 전달한다', async (role) => {
    mocks.login.mockResolvedValueOnce({ roles: [role] });
    const { username, password, form } = openLogin();
    fireEvent.change(username, { target: { value: 'ops123' } });
    fireEvent.change(password, { target: { value: 'example-pass-123' } });
    fireEvent.submit(form);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/admin'));
    expect(mocks.login).toHaveBeenCalledWith({ email: 'ops123', password: 'example-pass-123' });
    expect(mocks.logout).not.toHaveBeenCalled();
  });
  it('RHF 입력을 Pinvi 인증 계약으로 전달하고 관리자 화면으로 이동한다', async () => {
    const { username, password, queryClient } = openLogin();
    queryClient.setQueryData(['admin', 'me'], { roles: ['operator'] });
    const clear = vi.spyOn(queryClient, 'clear');
    const user = userEvent.setup();
    await user.type(username, 'admin@example.test');
    await user.type(password, 'example-pass-123');
    await user.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() =>
      expect(mocks.login).toHaveBeenCalledWith({
        email: 'admin@example.test',
        password: 'example-pass-123',
      }),
    );
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/admin'));
    expect(clear).toHaveBeenCalledBefore(mocks.replace);
    expect(queryClient.getQueryData(['admin', 'me'])).toBeUndefined();
  });
  it('change 이벤트 없는 비밀번호 관리자 자동완성도 제출 시 실제 DOM 값을 읽는다', async () => {
    const { username, password, form } = openLogin();
    username.value = 'admin@example.test';
    password.value = 'example-pass-123';
    fireEvent.submit(form);
    await waitFor(() =>
      expect(mocks.login).toHaveBeenCalledWith({
        email: 'admin@example.test',
        password: 'example-pass-123',
      }),
    );
  });
  it.each([
    ['AUTH_INVALID_CREDENTIALS', 400, '아이디 또는 비밀번호가 올바르지 않습니다.'],
    ['EMAIL_NOT_VERIFIED', 403, '이메일 인증이 필요합니다.'],
    ['UNKNOWN', 429, '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.'],
    ['UNKNOWN', 500, '로그인하지 못했습니다. 잠시 후 다시 시도해 주세요.'],
  ] as const)('%s (%i) 원격 오류 원문을 노출하지 않는다', async (code, status, expected) => {
    const detail = 'private-upstream-detail';
    mocks.login.mockRejectedValueOnce(new ApiError(code, detail, status));
    const { username, password, form } = openLogin();
    fireEvent.change(username, { target: { value: 'admin@example.test' } });
    fireEvent.change(password, { target: { value: 'example-pass-123' } });
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(expected));
    expect(document.body).not.toHaveTextContent(detail);
    expect(mocks.replace).not.toHaveBeenCalled();
  });
  it('Pinvi Zod 이메일 검증 실패는 API를 부르지 않고 이메일 입력에 표시한다', async () => {
    const { username, password } = openLogin();
    const user = userEvent.setup();
    await user.type(username, 'not-an-email');
    await user.type(password, 'example-pass-123');
    await user.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect(username).toHaveAttribute('aria-invalid', 'true'));
    expect(username).toHaveValue('not-an-email');
    expect(password).not.toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).not.toBeEmptyDOMElement();
    await user.clear(username);
    await waitFor(() => expect(username).not.toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    expect(mocks.login).not.toHaveBeenCalled();
  });
});

it.each([true, false])('관리자 로그인 거부 시 캐시 폐기와 로그아웃 전파 (서버 성공 %s)', async (ok) => {
  localStorage.clear();
  if (ok) {
    mocks.login.mockResolvedValueOnce({ roles: ['user'] });
    mocks.logout.mockResolvedValueOnce(undefined);
  } else {
    mocks.login.mockRejectedValueOnce(new ApiError('RESPONSE_SHAPE_INVALID', 'invalid', 200));
    mocks.logout.mockRejectedValueOnce(new Error('offline'));
  }
  const { username, password: field, form, queryClient } = openLogin();
  queryClient.setQueryData(['admin', 'me'], { roles: ['admin'] });
  username.value = 'ops123';
  field.value = 'example-pass-123';
  fireEvent.submit(form);
  await screen.findByRole('alert');
  expect(mocks.logout).toHaveBeenCalledTimes(1);
  expect(mocks.replace).not.toHaveBeenCalled();
  expect(queryClient.getQueryData(['admin', 'me'])).toBeUndefined();
  expect(Boolean(localStorage.getItem('pinvi.admin.logout'))).toBe(ok);
});
