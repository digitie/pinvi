import { render, fireEvent, screen, waitFor } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import LoginScreen from '../app/(auth)/login';

const google = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({}));
vi.mock('../lib/stores', () => ({}));
vi.mock('../lib/accountWeb', () => ({}));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ adoptSession: vi.fn() }) }));
vi.mock('../lib/oauth', () => ({ loginWithGoogle: google }));
vi.mock('../components/ResendVerification', () => ({ ResendVerification: () => null }));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,
  Link: () => null,
}));
it.each([true, false])(
  '이메일과 Google이 공통 로그인 유지 선택을 사용한다 (%s)',
  async (rememberMe) => {
    google.mockClear();
    render(<LoginScreen />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    if (rememberMe) fireEvent.click(screen.getByText('로그인 유지'));
    fireEvent.click(screen.getByText('Google로 로그인'));
    await waitFor(() => expect(google).toHaveBeenCalledWith({ rememberMe }));
  },
);
