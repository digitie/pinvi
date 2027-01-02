import { ApiError } from '@pinvi/api-client';

const WAITS_MS = [2_000, 8_000, 30_000];

/** 화면에 알리지 않는 읽기를 몇 번 다시 한다. 서버가 거절한 것(4xx)은 답을 받은 것이라 다시 하지 않는다. */
export async function retryRead<T>(read: () => Promise<T>, signal: AbortSignal): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    try {
      return await read();
    } catch (err) {
      const refused = err instanceof ApiError && err.status >= 400 && err.status < 500;
      if (refused || signal.aborted || tries >= WAITS_MS.length) throw err;
      await new Promise((done) => setTimeout(done, WAITS_MS[tries]));
      if (signal.aborted) throw err;
    }
  }
}
