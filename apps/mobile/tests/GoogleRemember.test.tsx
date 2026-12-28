import { render, fireEvent, screen, waitFor } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import LoginScreen from '../app/(auth)/login';

const google = vi.hoisted(() => vi.fn());
vi.mock('../lib/auth', () => ({ useAuth: () => ({ adoptSession: vi.fn() }) }));
vi.mock('../lib/oauth', () => ({ loginWithGoogle: google }));
vi.mock('../components/ResendVerification', () => ({ ResendVerification: () => null }));
vi.mock('expo-router', () => ({ Link: () => null }));
it.each([true, false])(
  'Google 로그인 유지 기본값과 해제 선택을 전송한다 (%s)',
  async (rememberMe) => {
    google.mockClear();
    render(<LoginScreen />);
    if (!rememberMe) fireEvent.click(screen.getByText('Google 로그인 유지'));
    fireEvent.click(screen.getByText('Google로 로그인'));
    await waitFor(() => expect(google).toHaveBeenCalledWith({ rememberMe }));
  },
);
