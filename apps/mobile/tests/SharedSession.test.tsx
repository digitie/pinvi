import SharedResume from '../app/shared/[tripId]/index';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor, screen, fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import SharedTripScreen from '../app/shared/[tripId]/[token]';
import { api, setUnauthorizedHandler } from '../lib/api';
import { getAccessToken, getRefreshToken } from '../lib/tokens';

const replace = vi.hoisted(() => vi.fn());
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,

  useRouter: () => ({ replace, dismissTo: replace, push: vi.fn() }),
  useLocalSearchParams: () => ({ tripId: 'trip-1', token: 'share-1' }),
}));
vi.mock('../components/VWorldMap', () => ({ VWorldMapView: () => null }));
vi.mock('../lib/config', () => ({ mobileConfig: { apiBaseUrl: 'https://pinvi.example/api/v1' } }));
vi.mock('../lib/tokens', () => ({
  getAccessToken: vi.fn(async () => 'mock-session'),
  getRefreshToken: vi.fn(async () => 'mock-refresh'),
}));

afterEach(() => {
  setUnauthorizedHandler(null);
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('로그인 중 공유 일정과 지도 키가 모두 401이어도 세션을 보내거나 갱신·해제하지 않는다', async () => {
  const unauthorized = vi.fn();
  setUnauthorizedHandler(unauthorized);
  const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', fetcher);
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <SharedTripScreen />
    </QueryClientProvider>,
  );

  await waitFor(() => {
    expect(client.getQueryState(['shared', 'trip-1', 'share-1'])?.status).toBe('error');
    expect(
      client.getQueryState(['mobile', 'vworld-token', 'shared', 'trip-1', 'share-1'])?.status,
    ).toBe('error');
  });
  fireEvent.click(await screen.findByText('홈으로'));
  expect(replace).toHaveBeenCalledWith('/');
  expect(unauthorized).not.toHaveBeenCalled();
  expect(getAccessToken).not.toHaveBeenCalled();
  expect(getRefreshToken).not.toHaveBeenCalled();
  expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).pathname).sort()).toEqual([
    '/api/v1/mobile/shared/trip-1/share-1/vworld/token',
    '/api/v1/trips/trip-1/shared/share-1',
  ]);
  for (const [, init] of fetcher.mock.calls) {
    expect(new Headers(init?.headers).has('Authorization')).toBe(false);
    expect(init?.credentials).toBe('omit');
  }
});

it('로그인이 필요한 요청은 401이면 기존대로 갱신을 시도하고 실패를 알린다', async () => {
  const unauthorized = vi.fn();
  setUnauthorizedHandler(unauthorized);
  const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', fetcher);

  await expect(api.auth.me()).rejects.toMatchObject({ status: 401 });
  expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe(
    'Bearer mock-session',
  );
  expect(fetcher.mock.calls[1]?.[0]).toBe('https://pinvi.example/api/v1/mobile/auth/refresh');
  expect(unauthorized).toHaveBeenCalledTimes(1);
});
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: null, status: 'unauthenticated' }) }));

it('공유 토큰이 없으면 원래 링크를 안내하고 내 여행으로 이동한다', () => {
  render(<SharedResume />);
  expect(screen.getByText('공유 화면으로 돌아가 주세요')).toBeTruthy();
  fireEvent.click(screen.getByText('내 여행'));
  expect(replace).toHaveBeenCalledWith('/trips');
});
