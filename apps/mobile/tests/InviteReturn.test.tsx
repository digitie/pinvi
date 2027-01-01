import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '../lib/auth';
import { readPendingInvite } from '../lib/pendingInvite';
import VerifyEmailScreen from '../app/(auth)/verify-email';
import AuthLayout from '../app/(auth)/_layout';
import JoinScreen from '../app/join/[tripId]/[token]';

const mock = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  read: vi.fn<(key: string) => Promise<string | null>>(),
  verifying: false,
  replace: vi.fn(),
  login: vi.fn(),
  me: vi.fn(),
  cached: vi.fn(),
  preview: vi.fn(),
  accept: vi.fn(),
  clear: vi.fn(),
  setAuth: vi.fn(),
}));

vi.mock('expo-secure-store', () => ({
  getItemAsync: mock.read,
  setItemAsync: async (key: string, value: string) => {
    mock.storage.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    mock.storage.delete(key);
  },
}));
vi.mock('../lib/api', () => ({
  api: {
    auth: { me: mock.me },
    mobileAuth: { login: mock.login },
    trips: { previewJoin: mock.preview, acceptJoin: mock.accept },
  },
  getSessionRevision: () => 1,
  persistSession: vi.fn(async () => 1),
  setUnauthorizedHandler: vi.fn(),
}));
vi.mock('../lib/user-cache', () => ({
  saveCachedUser: vi.fn(),
  clearCachedUser: vi.fn(),
  getCachedUser: mock.cached,
}));
vi.mock('../lib/stores', () => ({
  useAuthStore: (select: (state: typeof mock) => unknown) => select(mock),
}));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,

  useGlobalSearchParams: () => ({}),
  useLocalSearchParams: () =>
    mock.verifying ? { email: 'guest@example.com' } : { tripId: 'trip', token: 'invite-token' },
  useRouter: () => ({ replace: mock.replace, dismissTo: mock.replace }),
  Redirect: ({ href }: { href: string }) => <div>{href}</div>,
}));
const viewer = { user_id: 'u', email: 'guest@example.com' };
function Session({ page }: { page: 'join' | 'verify' | 'login' }) {
  const { status, login } = useAuth();
  if (status === 'loading') return null;
  if (page === 'join') return <JoinScreen />;
  if (page === 'verify') return <VerifyEmailScreen />;
  return status === 'authenticated' ? (
    <AuthLayout />
  ) : (
    <button
      onClick={() => void login({ email: viewer.email, password: 'example', remember_me: false })}
    >
      인증 후 로그인
    </button>
  );
}
function boot() {
  const client = new QueryClient();
  const tree = (page: 'join' | 'verify' | 'login') => (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Session page={page} />
      </AuthProvider>
    </QueryClientProvider>
  );
  const app = render(tree('join'));
  return {
    show: (page: 'join' | 'verify' | 'login') => app.rerender(tree(page)),
    stop: app.unmount,
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  mock.storage.clear();
  mock.read.mockImplementation(async (key) => mock.storage.get(key) ?? null);
  mock.preview.mockResolvedValue({
    title: '경주',
    status: 'available',
    role: 'viewer',
    mode: 'single',
    email_bound: false,
  });
  mock.login.mockResolvedValue({ user: viewer });
});

it('앱 가입 도중 종료하고 웹 인증 후 로그인해도 같은 초대로 돌아와 다시 동의를 기다린다', async () => {
  const first = boot();
  fireEvent.click(await screen.findByText('로그인 또는 회원가입'));
  await waitFor(() => expect(mock.replace).toHaveBeenCalledWith('/login'));
  mock.verifying = true;
  first.show('verify');
  expect(screen.getByText(/로그인하면 동행 초대로/)).toBeTruthy();
  mock.replace.mockClear();
  fireEvent.click(screen.getByText('로그인'));
  expect(mock.replace).toHaveBeenCalledWith('/login');
  first.stop();
  mock.verifying = false;
  expect(await readPendingInvite()).toEqual({ tripId: 'trip', token: 'invite-token' });
  const second = boot();
  second.show('login');
  fireEvent.click(await screen.findByText('인증 후 로그인'));
  await screen.findByText('/join/trip/invite-token');
  second.show('join');
  await screen.findByText('동행으로 참여');
  expect(mock.accept).not.toHaveBeenCalled();
  await waitFor(async () => expect(await readPendingInvite()).toBeNull());
});

it('저장된 외부 경로나 오래된 초대는 복원하지 않는다', async () => {
  const key = 'pinvi.pending_invite';
  mock.storage.set(
    key,
    JSON.stringify({ link: { tripId: 'trip', token: '../other' }, savedAt: Date.now() }),
  );
  expect(await readPendingInvite()).toBeNull();
  mock.storage.set(key, JSON.stringify({ link: { tripId: 'trip', invite: 'id' }, savedAt: 1 }));
  expect(await readPendingInvite()).toBeNull();
});

it('내 정보와 캐시를 모두 읽지 못해도 토큰을 보존하고 로그인 화면을 연다', async () => {
  mock.storage.set('pinvi.access_token', 'sample');
  mock.me.mockRejectedValueOnce(new Error('연결 실패'));
  mock.cached.mockRejectedValueOnce(new Error('캐시 읽기 실패'));
  const app = boot();
  app.show('login');
  await screen.findByText('인증 후 로그인');
  expect(mock.cached).toHaveBeenCalledOnce();
  expect(mock.storage.get('pinvi.access_token')).toBe('sample');
  app.stop();
});

it('토큰 저장소가 응답하지 않아도 로그인 화면을 열고 뒤늦은 토큰을 무시한다', async () => {
  vi.useFakeTimers();
  const pending = new Promise<string>((resolve) => setTimeout(() => resolve('late'), 5000));
  mock.read.mockResolvedValueOnce(null).mockReturnValueOnce(pending);
  const app = boot();
  try {
    app.show('login');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4100);
    });
    expect(screen.getByText('인증 후 로그인')).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(mock.me).not.toHaveBeenCalled();
    expect(screen.getByText('인증 후 로그인')).toBeTruthy();
  } finally {
    app.stop();
    vi.useRealTimers();
  }
});
