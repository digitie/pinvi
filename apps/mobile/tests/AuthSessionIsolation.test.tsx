import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthUserSchema } from '@pinvi/schemas';
import { accountProfileApi } from '@pinvi/domain';
import { api, apiClient } from '../lib/api';
import { AuthProvider, useAuth } from '../lib/auth';
import { resumePath, saveSeen, useSeenPath } from '../lib/lastSeen';

const state = vi.hoisted(() => ({
  access: null as string | null,
  refresh: null as string | null,
  setAuth: vi.fn(),
  clear: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  cached: vi.fn(),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: localStorage }));
vi.mock('../lib/config', () => ({ mobileConfig: { apiBaseUrl: 'https://pinvi.example' } }));
vi.mock('../lib/pendingInvite', () => ({
  readPendingInvite: async () => null,
  savePendingInvite: vi.fn(),
}));
vi.mock('../lib/stores', () => ({
  useAuthStore: (select: (s: typeof state) => unknown) => select(state),
}));
vi.mock('../lib/user-cache', () => ({
  saveCachedUser: state.save,
  clearCachedUser: state.remove,
  getCachedUser: state.cached,
}));
vi.mock('../lib/tokens', () => ({
  getAccessToken: async () => state.access,
  getRefreshToken: async () => state.refresh,
  setTokens: async (access: string, refresh: string) => {
    state.access = access;
    state.refresh = refresh;
  },
  clearTokens: async () => {
    state.access = null;
    state.refresh = null;
  },
}));

function session(name: 'a' | 'b') {
  const user = AuthUserSchema.parse({
    user_id:
      name === 'a'
        ? '11111111-1111-4111-8111-111111111111'
        : '22222222-2222-4222-8222-222222222222',
    email: name + '@example.test',
    nickname: name,
    avatar_url: null,
    status: 'active',
    roles: ['user'],
    email_verified_at: null,
    has_password: true,
  });
  return {
    user,
    access_token: name,
    refresh_token: name + '-refresh',
    expires_at: '2030-01-01T00:00:00Z',
  };
}
const a = session('a'),
  b = session('b');
const fetcher = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  state.access = state.refresh = null;
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => vi.unstubAllGlobals());

function mount(client = new QueryClient()) {
  let auth!: ReturnType<typeof useAuth>;
  function Probe() {
    auth = useAuth();
    return null;
  }
  const view = render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return {
    client,
    unmount: view.unmount,
    get auth() {
      return auth;
    },
  };
}

async function signedIn() {
  const app = mount();
  await waitFor(() => expect(app.auth.status).toBe('unauthenticated'));
  await act(() => app.auth.adoptSession(a));
  return app;
}

// 실제 API 클라이언트가 헤더를 확인하고 text()를 호출한 시점에서 본문만 보류한다.
function delayedBody(status = 200) {
  let finish!: (value: string) => void;
  let reading!: () => void;
  const started = new Promise<void>((resolve) => {
    reading = resolve;
  });
  const text = vi.fn(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
        reading();
      }),
  );
  const response = new Response(null, { status });
  response.text = text;
  fetcher.mockResolvedValueOnce(response);
  return {
    started,
    resolve: (data: unknown) => finish(JSON.stringify({ data })),
  };
}

it('비밀번호 변경 뒤 계정을 바꿔도 쿠키 없이 새 Bearer로 조회하고 갱신·재시도한다', async () => {
  const app = await signedIn();
  fetcher
    .mockResolvedValueOnce(
      Response.json({ data: a.user }, { headers: { 'Set-Cookie': 'pinvi_access=old; HttpOnly' } }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ data: b }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ data: { ...b, access_token: 'rotated' } }))
    .mockResolvedValueOnce(Response.json({ data: b.user }));
  await accountProfileApi(apiClient).resetPassword(a.user.user_id, 'fixture', 'example-password');
  await act(() => app.auth.logout());
  await act(() =>
    app.auth.login({ email: b.user.email, password: 'example-password', remember_me: false }),
  );
  await expect(api.auth.me()).resolves.toEqual(b.user);
  expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
    '/auth/me/password/reset',
    '/mobile/auth/logout',
    '/mobile/auth/login',
    '/auth/me',
    '/mobile/auth/refresh',
    '/auth/me',
  ]);
  for (const [, init] of fetcher.mock.calls) expect(init?.credentials).toBe('omit');
  expect(
    fetcher.mock.calls.map(([, init]) => new Headers(init?.headers).get('authorization')),
  ).toEqual(['Bearer a', 'Bearer a', null, 'Bearer b', null, 'Bearer rotated']);
});

it.each([200, 500, 401])(
  '계정 전환 뒤 도착한 이전 프로필 본문(%i)은 새 사용자와 캐시를 변경하지 않는다',
  async (status) => {
    const app = await signedIn();
    const body = delayedBody(status);
    if (status === 401) fetcher.mockResolvedValueOnce(new Response(null, { status: 401 }));
    let pending!: Promise<void>;
    await act(async () => {
      pending = app.auth.refreshUser();
      await body.started;
    });
    await act(() => app.auth.adoptSession(b));
    state.remove.mockClear();
    state.clear.mockClear();
    state.save.mockClear();
    app.client.setQueryData(['current'], 'b');
    await act(async () => {
      body.resolve(a.user);
      await pending;
    });
    expect(app.auth.user).toEqual(b.user);
    expect(app.auth.status).toBe('authenticated');
    expect(state.setAuth).toHaveBeenLastCalledWith(b.user.user_id);
    expect(state.save).not.toHaveBeenCalled();
    expect(state.remove).not.toHaveBeenCalled();
    expect(state.clear).not.toHaveBeenCalled();
    expect(app.client.getQueryData(['current'])).toBe('b');
  },
);

it('이전 로그인 본문이 늦게 도착해도 새 계정의 토큰을 덮어쓰지 않는다', async () => {
  const app = await signedIn();
  const body = delayedBody();
  const pending = app.auth.login({
    email: a.user.email,
    password: 'example-password',
    remember_me: false,
  });
  await body.started;
  await act(() => app.auth.adoptSession(b));
  await act(async () => {
    body.resolve(a);
    await pending;
  });
  expect(state.access).toBe('b');
  expect(app.auth.user).toEqual(b.user);
});
it('이전 로그아웃이 늦게 끝나도 새 세션을 지우지 않는다', async () => {
  const app = await signedIn();
  const body = delayedBody(500);
  const pending = app.auth.logout();
  await body.started;
  await act(() => app.auth.adoptSession(b));
  await act(async () => {
    body.resolve(null);
    await pending;
  });
  expect(state.access).toBe('b');
  expect(app.auth.user).toEqual(b.user);
  expect(state.clear).not.toHaveBeenCalled();
});
it('시작 시 오프라인 프로필 복구 중 로그인하면 이전 프로필을 무시한다', async () => {
  state.access = 'a';
  fetcher.mockRejectedValueOnce(new Error('오프라인'));
  let finish!: (user: typeof a.user) => void;
  state.cached.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const app = mount();
  await waitFor(() => expect(state.cached).toHaveBeenCalledOnce());
  await act(() => app.auth.adoptSession(b));
  await act(async () => finish(a.user));
  expect(app.auth.user).toEqual(b.user);
  expect(app.auth.offline).toBe(false);
});

it('로그아웃이 끝난 뒤 도착한 내 정보는 세션을 복구하지 않는다', async () => {
  const app = await signedIn();
  const body = delayedBody();
  const pending = app.auth.refreshUser();
  await body.started;
  fetcher.mockResolvedValueOnce(new Response(null, { status: 204 }));
  await act(() => app.auth.logout());
  state.save.mockClear();
  await act(async () => {
    body.resolve(a.user);
    await pending;
  });
  expect(app.auth.status).toBe('unauthenticated');
  expect(app.auth.user).toBeNull();
  expect(state.save).not.toHaveBeenCalled();
});

it('시작 시 내 정보 본문을 기다리는 동안 새로 로그인하면 이전 조회 실패로 캐시를 읽지 않는다', async () => {
  state.access = 'a';
  const body = delayedBody(500);
  const app = mount();
  await body.started;
  await act(() => app.auth.adoptSession(b));
  await act(async () => body.resolve(null));
  expect(state.cached).not.toHaveBeenCalled();
  expect(app.auth.user).toEqual(b.user);
  expect(state.clear).not.toHaveBeenCalled();
});

const paths = () => fetcher.mock.calls.map(([url]) => new URL(String(url)).pathname);

it('화면만 새로 만들어지면 로그인을 다시 묻지 않고, 평소 요청의 401로 끝난 것을 안다', async () => {
  const first = await signedIn();
  first.client.setQueryData(['trips'], ['보던 여행']);
  // 새 화면이 먼저 뜨고 옛 화면이 나중에 내려가도 401을 받는다.
  const app = mount(first.client);
  first.unmount();
  expect(app.auth).toMatchObject({ status: 'authenticated', user: a.user });
  expect(app.client.getQueryData(['trips'])).toEqual(['보던 여행']);
  await act(async () => {});
  expect(paths()).toEqual([]);

  fetcher.mockImplementation(async () => new Response(null, { status: 401 }));
  await act(async () => {
    await api.trips.list({}).catch(() => {});
  });
  expect(app.auth).toMatchObject({ status: 'unauthenticated', user: null });
  expect(app.client.getQueryData(['trips'])).toBeUndefined();
  app.unmount();
  expect(mount(first.client).auth.status).toBe('unauthenticated');
});

it('저장된 정보로 연 것은 화면이 새로 만들어지면 서버에 다시 묻는다', async () => {
  state.access = 'a';
  state.cached.mockResolvedValue(a.user);
  fetcher.mockRejectedValueOnce(new TypeError('연결 실패'));
  const first = mount();
  await waitFor(() => expect(first.auth.offline).toBe(true));
  first.unmount();
  fetcher.mockResolvedValueOnce(Response.json({ data: a.user }));
  const app = mount(first.client);
  await waitFor(() => expect(app.auth).toMatchObject({ status: 'authenticated', offline: false }));
  expect(paths()).toEqual(['/auth/me', '/auth/me']);
});

it('로그아웃하는 동안 화면이 새로 만들어져도 새 화면이 로그아웃된다', async () => {
  const first = await signedIn();
  let answer!: (value: Response) => void;
  fetcher.mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  const pending = first.auth.logout();
  await waitFor(() => expect(fetcher).toHaveBeenCalled());
  const app = mount(first.client);
  first.unmount();
  expect(app.auth.status).toBe('authenticated');
  await act(async () => {
    answer(new Response(null, { status: 204 }));
    await pending;
  });
  expect(app.auth).toMatchObject({ status: 'unauthenticated', user: null });
  expect(state.access).toBeNull();
});

it('로그인하는 동안 화면이 새로 만들어져도 새 화면이 로그인된다', async () => {
  const first = mount();
  await waitFor(() => expect(first.auth.status).toBe('unauthenticated'));
  const body = delayedBody();
  const pending = first.auth.login({
    email: a.user.email,
    password: 'example-password',
    remember_me: false,
  });
  await body.started;
  const app = mount(first.client);
  first.unmount();
  await act(async () => {
    body.resolve(a);
    await pending;
  });
  expect(app.auth).toMatchObject({ status: 'authenticated', user: a.user });
});

it('로그인을 갱신하다 서버가 답하지 못하면 로그인을 끝내지 않는다', async () => {
  const app = await signedIn();
  fetcher
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  await act(async () => {
    await api.trips.list({}).catch(() => {});
  });
  expect(paths()).toEqual(['/trips', '/mobile/auth/refresh']);
  expect(app.auth.status).toBe('authenticated');
  fetcher
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockRejectedValueOnce(new TypeError('연결 실패'));
  await act(() => app.auth.refreshUser());
  expect(app.auth.status).toBe('authenticated');
  expect(state.access).toBe('a');
});

it.each(['로그아웃', '만료', '다른 계정 로그인'])(
  '%s 뒤에는 보던 자리가 기기에도 메모리에도 없다',
  async (how) => {
    const app = await signedIn();
    renderHook(() => useSeenPath('/map', true)).unmount();
    saveSeen();
    await waitFor(() => expect(localStorage.length).toBe(1));
    expect(resumePath('pinvi:///')).toBe('/map');
    await act(async () => {
      if (how === '다른 계정 로그인') return app.auth.adoptSession(b);
      fetcher.mockImplementation(
        async () => new Response(null, { status: how === '만료' ? 401 : 204 }),
      );
      if (how === '로그아웃') return app.auth.logout();
      await api.trips.list({}).catch(() => {});
    });
    await waitFor(() => expect(localStorage.length).toBe(0));
    expect(await resumePath('pinvi:///')).toBe('/');
    saveSeen();
    await act(async () => {});
    expect(localStorage.getItem('pinvi.last_seen.v1') ?? '').not.toContain('/map');
  },
);
