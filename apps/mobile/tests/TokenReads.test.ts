import { expect, it, vi } from 'vitest';
import { getAccessToken, getRefreshToken } from '../lib/tokens';
const read = vi.hoisted(() => vi.fn());
vi.mock('expo-secure-store', () => ({ getItemAsync: read }));
it.each([getAccessToken, getRefreshToken])(
  '보안 저장소가 멈춰도 다음 읽기는 독립적으로 완료된다',
  async (readToken) => {
    vi.useFakeTimers();
    try {
      read.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValueOnce('ok');
      const timed = expect(readToken()).rejects.toThrow('응답 시간 초과');
      await vi.advanceTimersByTimeAsync(4000);
      await timed;
      await expect(readToken()).resolves.toBe('ok');
    } finally {
      vi.useRealTimers();
    }
  },
);
