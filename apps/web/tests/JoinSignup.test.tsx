import { StrictMode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import SignupPage from '../app/(auth)/signup/page';
import VerifyPendingPage from '../app/(auth)/signup/verify-pending/page';
import VerifyEmailPage from '../app/(auth)/verify-email/page';
import { takeSignupJoin } from '@/lib/joinReturn';

const push = vi.fn();
const replace = vi.fn();
const next = '/join/11111111-1111-4111-8111-111111111111';
const viewer = {
  user_id: '33333333-3333-4333-8333-333333333333',
  nickname: '여행자',
  email: 'traveler@example.com',
  avatar_url: null,
  status: 'active',
  roles: ['user'],
  email_verified_at: '2026-01-01T00:00:00Z',
  has_password: true,
};
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => new URLSearchParams({ token: 'a'.repeat(43) }),
}));

afterEach(() => {
  window.history.replaceState(null, '', '/');
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it('가입과 인증 대기, 같은 탭 이메일 인증이 동행 초대로 이어진다', async () => {
  const fetcher = vi.fn(async (url: string) => {
    if (url.endsWith('/auth/register'))
      return Response.json({
        data: {
          user: { ...viewer, status: 'pending_verification', email_verified_at: null },
          verification_email_dispatched: true,
        },
      });
    if (url.endsWith('/auth/verify-email')) return Response.json({ data: viewer });
    throw new Error('예상 밖의 요청');
  });
  vi.stubGlobal('fetch', fetcher);
  window.history.replaceState(null, '', '/signup?next=' + encodeURIComponent(next + '/secret'));
  const page = render(<SignupPage />);
  expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute(
    'href',
    '/login?next=' + encodeURIComponent(next),
  );
  for (const [id, value] of [
    ['email', viewer.email],
    ['password', 'test-pass-123'],
    ['nickname', viewer.nickname],
  ]) {
    fireEvent.change(screen.getByTestId('signup-' + id), { target: { value } });
  }
  fireEvent.click(screen.getByTestId('signup-consent-required-all'));
  fireEvent.submit(screen.getByTestId('signup-form'));
  await waitFor(() => expect(replace).toHaveBeenCalledOnce());
  const url = new URL(replace.mock.lastCall?.[0] ?? '', window.location.origin);
  expect(url.searchParams.get('next')).toBe(next);
  expect(url.href).not.toContain('secret');
  page.unmount();
  const pending = render(
    await VerifyPendingPage({
      searchParams: Promise.resolve(Object.fromEntries(url.searchParams)),
    }),
  );
  expect(screen.getByRole('link', { name: '인증 후 초대 확인' })).toHaveAttribute('href', next);
  pending.unmount();
  render(
    <StrictMode>
      <VerifyEmailPage />
    </StrictMode>,
  );
  await screen.findByText(/동행 초대로 돌아갑니다/);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(takeSignupJoin(viewer.user_id)).toBe('');
});

it.each([
  '?next=/join/unknown',
  '?next=' + next + '&next=' + next,
  '?next=https://example.com/join/123',
])('잘못되거나 중복된 복귀 주소는 인증 링크에 전달하지 않는다 (%s)', (query) => {
  window.history.replaceState(null, '', '/signup' + query);
  render(<SignupPage />);
  expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login');
});
