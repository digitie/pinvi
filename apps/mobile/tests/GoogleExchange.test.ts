import { expect, it, vi } from 'vitest';
import { loginWithGoogle } from '../lib/oauth';

const { start, open, exchange } = vi.hoisted(() => ({
  start: vi.fn(),
  open: vi.fn(),
  exchange: vi.fn(),
}));
vi.mock('../lib/api', () => ({
  api: { mobileAuth: { oauthGoogleStart: start, oauthExchange: exchange } },
}));
vi.mock('expo-web-browser', () => ({ openAuthSessionAsync: open }));

it.each([undefined, false, true])(
  'Google 로그인 유지(%s)는 시작 요청에만 전달하고 PinVi 코드로 교환한다',
  async (rememberMe) => {
    const authorize = 'https://accounts.google.com/o/oauth2/v2/auth';
    start.mockResolvedValue({ authorize_url: authorize });
    open.mockResolvedValue({ type: 'success', url: 'pinvi://oauth?code=single-use' });
    exchange.mockResolvedValue({ user: { id: 'pinvi' } });
    await loginWithGoogle(rememberMe === undefined ? {} : { rememberMe });
    expect(start).toHaveBeenLastCalledWith({ remember_me: rememberMe ?? false });
    expect(open).toHaveBeenLastCalledWith(authorize, 'pinvi://oauth');
    expect(exchange).toHaveBeenLastCalledWith('single-use');
  },
);
