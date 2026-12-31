import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Platform } from 'react-native';
import Settings from '../app/(app)/settings';
import Tokens from '../app/(app)/settings/mcp-tokens';

const installed = vi.hoisted(() => ({
  nativeApplicationVersion: null as string | null,
  nativeBuildVersion: null as string | null,
}));
vi.mock('expo-application', () => installed);
vi.mock('expo-constants', () => ({
  default: { expoConfig: { version: '0.1.0', android: { versionCode: 24 } } },
}));
const { push, listTargets } = vi.hoisted(() => ({ push: vi.fn(), listTargets: vi.fn() }));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,
  useRouter: () => ({ push }),
}));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    user: { user_id: 'one', nickname: '별', oauth_identities: [{ provider: 'google' }] },
  }),
}));
vi.mock('../lib/accountWeb', () => ({ accountWebOrigin: () => 'https://web.example' }));
vi.mock('../lib/api', () => ({
  api: { telegram: { listTargets }, user: { listMcpTokens: async () => [] } },
}));

it.each([
  [true, '1개 연결됨'],
  [false, '미연결'],
] as const)('검증된 대화방 활성 상태와 계정 바로가기를 표시한다 (%s)', async (enabled, status) => {
  listTargets.mockResolvedValue([
    { is_enabled: enabled, last_verified_at: '2026-01-01' },
    { is_enabled: true, last_verified_at: null },
  ]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Settings />
    </QueryClientProvider>,
  );
  await screen.findByText(status);
  expect(screen.getByText('Google')).toBeTruthy();
  expect(screen.queryByText('앱 테마')).toBeNull();
  expect(screen.queryByText('앱 정보')).toBeNull();
  expect(screen.getByText('지도 배경')).toBeTruthy();
  fireEvent.click(screen.getByText('비밀번호 변경'));
  fireEvent.click(screen.getByText('소셜 계정 연결'));
  fireEvent.click(screen.getByText('고급 설정'));
  expect(push.mock.calls.slice(-3)).toEqual([
    ['/profile?section=password'],
    ['/profile?section=social'],
    ['/settings/mcp-tokens'],
  ]);
});
it('발급 전 만료 기간을 변경하고 토큰 목록을 확인할 수 있다', async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Tokens />
    </QueryClientProvider>,
  );
  await screen.findByText(/발급한 토큰이 없습니다/);
  fireEvent.click(screen.getByText('30일'));
  expect(screen.getAllByRole('radio', { checked: true })).toHaveLength(1);
  fireEvent.click(screen.getByText('90일'));
  expect(screen.queryAllByRole('radio')).toHaveLength(0);
  expect(screen.getByText('90일')).toBeTruthy();
  expect(screen.queryByText('30일')).toBeNull();
});

it.each([
  ['android', '1.2.3', '89', '1.2.3 (빌드 89)', false],
  ['android', null, null, '0.1.0 (빌드 24)', true],
  ['android', '1.2.3', null, '1.2.3 (빌드 정보 없음)', false],
  ['ios', null, null, '0.1.0 (빌드 정보 없음)', true],
] as const)(
  '%s 설정 마지막에 설치본을 우선하고 설정값을 구분한다 (%s, %s)',
  (os, version, build, expected, fallback) => {
    const platform = vi.spyOn(Platform, 'OS', 'get').mockReturnValue(os);
    installed.nativeApplicationVersion = version;
    installed.nativeBuildVersion = build;
    try {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <Settings />
        </QueryClientProvider>,
      );
      const about = screen.getByText('앱 정보');
      expect(
        screen.getByText('회원 탈퇴').compareDocumentPosition(about) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.getByText(expected)).toBeTruthy();
      expect(!!screen.queryByText('앱 설정 기준')).toBe(fallback);
    } finally {
      platform.mockRestore();
      installed.nativeApplicationVersion = null;
      installed.nativeBuildVersion = null;
    }
  },
);
