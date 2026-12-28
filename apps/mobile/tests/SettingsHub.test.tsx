import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import Settings from '../app/(app)/settings';
import Tokens from '../app/(app)/settings/mcp-tokens';

const { push, listTargets } = vi.hoisted(() => ({ push: vi.fn(), listTargets: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => ({ push }) }));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    user: { user_id: 'one', nickname: '별', oauth_identities: [{ provider: 'google' }] },
  }),
}));
vi.mock('../lib/accountWeb', () => ({ accountWebOrigin: () => 'https://web.example' }));
vi.mock('../lib/api', () => ({
  api: { telegram: { listTargets }, user: { listMcpTokens: async () => [] } },
}));
vi.mock('lucide-react-native', () =>
  Object.fromEntries(
    [
      'ChevronRight',
      'KeyRound',
      'Link2',
      'Send',
      'ShieldCheck',
      'FileLock2',
      'MessageCircleQuestionMark',
      'ScrollText',
      'Settings2',
      'LogOut',
    ].map((name) => [name, () => null]),
  ),
);

it.each([
  [true, '연결됨'],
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
  fireEvent.click(screen.getByText('90일'));
  expect(screen.getByText('90일')).toBeTruthy();
  expect(screen.queryByText('30일')).toBeNull();
});
