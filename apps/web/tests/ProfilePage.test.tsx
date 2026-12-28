import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '@pinvi/api-client';
import ProfilePage from '@/app/(app)/profile/page';

const api = vi.hoisted(() => ({
  me: vi.fn(),
  oauthProviders: vi.fn(),
  linkOAuth: vi.fn(),
  getAvatarDownloadUrl: vi.fn(),
  request: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('@/lib/api', () => ({ apiClient: api }));
vi.mock('@pinvi/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pinvi/api-client')>()),
  authApi: () => api,
}));

const account = {
  user_id: '8cd1a6ee-0ce1-47f0-b14b-d56032bf43ab',
  email: 'user@example.com',
  email_verified_at: '2026-01-01T00:00:00Z',
  has_password: false,
  has_avatar: true,
  oauth_identities: [{ provider: 'google', linked_at: null }],
};

beforeEach(() => {
  vi.resetAllMocks();
  api.me.mockResolvedValue(account);
  api.getAvatarDownloadUrl.mockResolvedValue({ download_url: '/avatar.png' });
  api.oauthProviders.mockResolvedValue({ providers: [{ provider: 'naver', enabled: true }] });
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

it('내 정보로 돌아가는 링크와 아바타 편집 기능을 유지하고 소셜 계정으로 이동한다', async () => {
  window.history.replaceState(null, '', '/profile?error=OAUTH_STATE_INVALID&provider=kakao#social');
  render(<ProfilePage />);
  expect(await screen.findByRole('link', { name: '내 정보' })).toHaveAttribute('href', '/settings');
  expect(screen.getByTestId('profile-avatar-image')).toHaveAttribute('src', '/avatar.png');
  expect(screen.getByTestId('profile-avatar-input')).toBeEnabled();
  expect(screen.getByTestId('profile-avatar-delete')).toBeEnabled();
  expect(screen.getByRole('region', { name: '소셜 계정 연결' })).toHaveFocus();
  expect(screen.getByTestId('profile-error')).toHaveTextContent('Kakao 연결 요청이 만료');
  expect(window.location.search).toBe('');
  expect(window.location.hash).toBe('#social');
  expect(screen.getByTestId('google-oauth-unlink')).toBeDisabled();
  api.linkOAuth.mockRejectedValueOnce(new Error());
  fireEvent.click(screen.getByTestId('naver-oauth-link'));
  expect(api.linkOAuth).toHaveBeenCalledWith('naver', { return_to: '/profile' });
  expect(await screen.findByTestId('profile-error')).toHaveTextContent(
    'Naver 연결을 시작하지 못했습니다.',
  );
});

it('본인 이메일로만 재설정을 요청하고 서버가 비밀번호 설정을 확인한 뒤 연결 해제를 허용한다', async () => {
  window.history.replaceState(null, '', '/profile#password');
  api.request
    .mockResolvedValueOnce({ accepted: true })
    .mockResolvedValueOnce({ ...account, has_password: true });
  render(<ProfilePage />);
  expect(await screen.findByRole('region', { name: '비밀번호 설정' })).toHaveFocus();
  expect(api.request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '비밀번호 재설정 메일 받기' }));
  const link = await screen.findByLabelText('재설정 링크');
  expect(api.request).toHaveBeenCalledWith(
    '/auth/me/password/reset-request',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email: account.email }),
    }),
  );
  const token = 'a'.repeat(43);
  const password = '테스트용 비밀번호';
  const submit = screen.getByRole('button', { name: '비밀번호 저장' });
  fireEvent.change(link, {
    target: { value: 'https://other.example/reset-password?token=' + token },
  });
  fireEvent.change(screen.getByLabelText('새 비밀번호'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('새 비밀번호 확인'), { target: { value: '다른 문자열' } });
  fireEvent.click(submit);
  expect(await screen.findByRole('alert')).toHaveTextContent('링크를 확인');
  fireEvent.change(link, {
    target: { value: window.location.origin + '/reset-password?token=' + token },
  });
  fireEvent.click(submit);
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('일치하지 않습니다'));
  expect(api.request).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('google-oauth-unlink')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('새 비밀번호 확인'), { target: { value: password } });
  fireEvent.click(submit);
  expect(await screen.findByText('새 비밀번호를 저장했습니다.')).toBeVisible();
  expect(api.request).toHaveBeenLastCalledWith(
    '/auth/me/password/reset',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ expected_user_id: account.user_id, token, new_password: password }),
    }),
  );
  expect(screen.queryByLabelText('재설정 링크')).toBeNull();
  expect(screen.getByTestId('google-oauth-unlink')).toBeEnabled();
});

it('이메일 미인증 계정에서는 비밀번호 재설정을 요청하지 않는다', async () => {
  api.me.mockResolvedValueOnce({ ...account, email_verified_at: null });
  render(<ProfilePage />);
  expect(await screen.findByText(/이메일 인증을 마친 뒤/)).toBeVisible();
  expect(screen.queryByRole('button', { name: '비밀번호 재설정 메일 받기' })).toBeNull();
  expect(api.request).not.toHaveBeenCalled();
});

it('만료된 링크로는 소셜 계정 해제를 허용하지 않고 취소하면 입력값을 지운다', async () => {
  api.request.mockResolvedValueOnce({ accepted: true }).mockRejectedValueOnce(new Error('expired'));
  render(<ProfilePage />);
  fireEvent.click(await screen.findByRole('button', { name: '비밀번호 재설정 메일 받기' }));
  fireEvent.change(await screen.findByLabelText('재설정 링크'), {
    target: { value: window.location.origin + '/reset-password?token=' + 'b'.repeat(43) },
  });
  for (const field of ['새 비밀번호', '새 비밀번호 확인']) {
    fireEvent.change(screen.getByLabelText(field), { target: { value: '테스트용 비밀번호' } });
  }
  fireEvent.click(screen.getByRole('button', { name: '비밀번호 저장' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('링크가 만료');
  expect(screen.getByTestId('google-oauth-unlink')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(screen.queryByLabelText('재설정 링크')).toBeNull();
  expect(screen.queryByLabelText('새 비밀번호')).toBeNull();
});

it('로그인 계정이 바뀌면 민감한 입력을 지우고 공개 재설정으로 재시도하지 않는다', async () => {
  api.request
    .mockResolvedValueOnce({ accepted: true })
    .mockRejectedValueOnce(new ApiError('ACCOUNT_CHANGED', '계정 변경', 409));
  render(<ProfilePage />);
  fireEvent.click(await screen.findByRole('button', { name: '비밀번호 재설정 메일 받기' }));
  fireEvent.change(await screen.findByLabelText('재설정 링크'), {
    target: { value: window.location.origin + '/reset-password?token=' + 'c'.repeat(43) },
  });
  for (const field of ['새 비밀번호', '새 비밀번호 확인']) {
    fireEvent.change(screen.getByLabelText(field), { target: { value: '테스트용 비밀번호' } });
  }
  fireEvent.click(screen.getByRole('button', { name: '비밀번호 저장' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('로그인 계정이 변경');
  expect(screen.queryByLabelText('재설정 링크')).toBeNull();
  expect(screen.queryByLabelText('새 비밀번호')).toBeNull();
  expect(screen.getByTestId('google-oauth-unlink')).toBeDisabled();
  expect(api.request.mock.calls.map(([path]) => path)).toEqual([
    '/auth/me/password/reset-request',
    '/auth/me/password/reset',
  ]);
});
