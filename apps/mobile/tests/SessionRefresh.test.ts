import { expect, it, vi } from 'vitest';
import { refreshSession } from '../lib/api';

vi.mock('../lib/config', () => ({ mobileConfig: { apiBaseUrl: 'https://pinvi.example' } }));
vi.mock('../lib/tokens', () => ({ getRefreshToken: async () => 'sample' }));

it('멈춘 갱신은 인증 거부로 처리하지 않고 다음 요청에서 새로 갱신한다', async () => {
  vi.useFakeTimers();
  const fetcher = vi
    .fn()
    .mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('갱신 시간 초과')));
        }),
    )
    .mockResolvedValueOnce({ ok: false, status: 401 });
  vi.stubGlobal('fetch', fetcher);
  try {
    const pending = expect(refreshSession()).rejects.toThrow('갱신 시간 초과');
    await vi.advanceTimersByTimeAsync(15000);
    await pending;
    await expect(refreshSession()).resolves.toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
