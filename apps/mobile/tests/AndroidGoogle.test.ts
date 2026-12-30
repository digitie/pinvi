import { beforeEach, expect, it, vi } from 'vitest';
import { loginWithGoogle, OAuthCancelledError } from '../lib/oauth';
import { api, endSession } from '../lib/api';

const native = vi.hoisted(() => ({
  signIn: vi.fn(),
  clear: vi.fn(),
  load: vi.fn(),
  open: vi.fn(),
  clearTokens: vi.fn(),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-modules-core', () => ({ requireOptionalNativeModule: native.load }));
vi.mock('expo-web-browser', () => ({ openAuthSessionAsync: native.open }));
vi.mock('../lib/config', () => ({ mobileConfig: { apiBaseUrl: 'https://pinvi.example' } }));
vi.mock('../lib/tokens', () => ({
  getRefreshToken: async () => null,
  getAccessToken: async () => null,
  clearTokens: native.clearTokens,
  setTokens: vi.fn(),
}));

const nonce = 'a'.repeat(43);
const result = { access_token: 'pinvi' };
beforeEach(() => {
  vi.clearAllMocks();
  native.load.mockReturnValue(native);
  native.signIn.mockResolvedValue('google-token');
  native.open.mockResolvedValue({ type: 'success', url: 'pinvi://oauth?code=once' });
  Object.assign(api.mobileAuth, {
    nativeGoogleStart: vi.fn().mockResolvedValue({ client_id: 'client', nonce }),
    nativeGoogleExchange: vi.fn().mockResolvedValue(result),
    oauthGoogleStart: vi.fn().mockResolvedValue({ authorize_url: 'https://accounts.google.com' }),
    oauthExchange: vi.fn().mockResolvedValue(result),
  });
});

it('서버 nonce와 client_id를 브리지로 보내고 ID 토큰은 PinVi에서만 교환한다', async () => {
  await expect(loginWithGoogle({ rememberMe: true })).resolves.toBe(result);
  expect(native.load).toHaveBeenCalledWith('KTGoogleSignIn');
  expect(api.mobileAuth.nativeGoogleStart).toHaveBeenCalledWith({ remember_me: true });
  expect(native.signIn).toHaveBeenCalledWith('client', nonce);
  expect(api.mobileAuth.nativeGoogleExchange).toHaveBeenCalledWith(nonce, 'google-token');
  expect(api.mobileAuth.oauthGoogleStart).not.toHaveBeenCalled();
  expect(native.open).not.toHaveBeenCalled();
});

it.each(['CANCELLED', 'FAILED', 'unknown'])(
  '브리지 %s 오류는 브라우저를 열지 않는다',
  async (code) => {
    native.signIn.mockRejectedValueOnce({ code });
    const attempt = loginWithGoogle();
    if (code === 'CANCELLED') await expect(attempt).rejects.toBeInstanceOf(OAuthCancelledError);
    else await expect(attempt).rejects.toMatchObject({ code: 'FAILED' });
    expect(api.mobileAuth.nativeGoogleExchange).not.toHaveBeenCalled();
    expect(api.mobileAuth.oauthGoogleStart).not.toHaveBeenCalled();
  },
);

it.each(['missing', 'UNAVAILABLE'])(
  '브리지를 사용할 수 없을 때만 기존 앱 흐름으로 전환한다 (%s)',
  async (reason) => {
    if (reason === 'missing') native.load.mockReturnValueOnce(null);
    else native.signIn.mockRejectedValueOnce({ code: reason });
    await expect(loginWithGoogle({ rememberMe: true })).resolves.toBe(result);
    expect(api.mobileAuth.oauthGoogleStart).toHaveBeenCalledWith({ remember_me: true });
    expect(api.mobileAuth.oauthExchange).toHaveBeenCalledWith('once');
    expect(api.mobileAuth.nativeGoogleExchange).not.toHaveBeenCalled();
  },
);

it.each(['nativeGoogleStart', 'nativeGoogleExchange'] as const)(
  '서버 %s 오류는 웹으로 우회하지 않는다',
  async (method) => {
    vi.mocked(api.mobileAuth[method]).mockRejectedValueOnce({ code: 'UNAVAILABLE' });
    await expect(loginWithGoogle()).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    expect(api.mobileAuth.oauthGoogleStart).not.toHaveBeenCalled();
  },
);

it('브리지 초기화에 실패해도 로그아웃한다', async () => {
  native.clear.mockRejectedValueOnce(new Error('failed'));
  await endSession();
  expect(native.clearTokens).toHaveBeenCalledOnce();
  expect(native.clear).toHaveBeenCalledOnce();
});

it.each(['', ' ', 'x'.repeat(8193)])(
  '잘못된 ID 토큰을 교환하거나 웹으로 우회하지 않는다',
  async (token) => {
    native.signIn.mockResolvedValueOnce(token);
    await expect(loginWithGoogle()).rejects.toMatchObject({ code: 'FAILED' });
    expect(api.mobileAuth.nativeGoogleExchange).not.toHaveBeenCalled();
    expect(api.mobileAuth.oauthGoogleStart).not.toHaveBeenCalled();
  },
);
