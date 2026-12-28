import { afterEach, expect, it, vi } from 'vitest';
import { readManagedPhoto } from '../lib/api';

vi.mock('../lib/config', () => ({ mobileConfig: { apiBaseUrl: 'https://pinvi.example/api/v1' } }));
vi.mock('../lib/tokens', () => ({ getAccessToken: async () => 'mock-session' }));
afterEach(() => vi.unstubAllGlobals());

it('resolves managed photos against the API origin and never sends credentials to other origins', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue({ ok: true, blob: async () => new Blob(['image'], { type: 'image/png' }) });
  vi.stubGlobal('fetch', fetcher);
  const signal = new AbortController().signal;
  await expect(readManagedPhoto('/api/v1/photos/1', signal)).resolves.toMatch(
    /^data:image\/png;base64,/,
  );
  expect(fetcher).toHaveBeenCalledWith('https://pinvi.example/api/v1/photos/1', {
    signal,
    redirect: 'error',
    credentials: 'omit',
    headers: { Authorization: 'Bearer mock-session' },
  });
  for (const invalid of [
    'https://other.example/api/v1/photos/1',
    '//other.example/api/v1/photos/1',
    '/api/v1/../../private',
  ]) {
    await expect(readManagedPhoto(invalid, signal)).rejects.toThrow();
  }
  expect(fetcher).toHaveBeenCalledTimes(1);
});
