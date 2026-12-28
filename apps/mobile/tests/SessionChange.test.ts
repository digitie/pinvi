import { expect, it, vi } from 'vitest';
import { api, endSession, refreshSession } from '../lib/api';

const store = vi.hoisted(() => ({
  getRefreshToken: async () => 'sample',
  setTokens: vi.fn(),
  clearTokens: vi.fn(),
}));
vi.mock('../lib/config', () => ({ mobileConfig: { apiBaseUrl: 'https://pinvi.example' } }));
vi.mock('../lib/tokens', () => store);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

it('로그아웃 뒤에 도착한 이전 세션의 갱신 응답은 토큰을 다시 저장하지 않는다', async () => {
  const body = deferred<unknown>();
  const started = deferred<void>();
  vi.stubGlobal('fetch', async () => ({
    ok: true,
    json: () => {
      started.resolve();
      return body.promise;
    },
  }));
  const logout = vi.spyOn(api.mobileAuth, 'logout').mockResolvedValue(undefined);
  try {
    const pending = refreshSession();
    await started.promise;
    await endSession();
    body.resolve({
      user: {
        user_id: '11111111-1111-4111-8111-111111111111',
        nickname: null,
        avatar_url: null,
        email: 'user@example.test',
        status: 'active',
        roles: ['user'],
        email_verified_at: null,
        has_password: true,
      },
      access_token: 'expired',
      refresh_token: 'stale',
      expires_at: '2026-12-28T00:00:00Z',
    });
    expect(await pending).toBe(false);
    expect(store.clearTokens).toHaveBeenCalledOnce();
    expect(store.setTokens).not.toHaveBeenCalled();
  } finally {
    logout.mockRestore();
    vi.unstubAllGlobals();
  }
});
