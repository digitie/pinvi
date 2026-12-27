import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminMcpTokensPage from '@/app/(admin)/admin/mcp-tokens/page';
import McpTokensSettingsPage from '@/app/(app)/settings/mcp-tokens/page';
import { TripCompanions } from '@/components/trips/TripCompanions';
import { TripShareLinks } from '@/components/trips/TripShareLinks';

const trip = vi.hoisted(() => ({
  revokeShareToken: vi.fn(),
  removeMember: vi.fn(),
}));
const user = vi.hoisted(() => ({
  listMcpTokens: vi.fn(),
  revokeMcpToken: vi.fn(),
}));
const admin = vi.hoisted(() => ({
  listMcpTokens: vi.fn(),
  revokeMcpToken: vi.fn(),
}));
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  tripApi: () => trip,
  userApi: () => user,
  adminApi: () => admin,
}));
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@/lib/admin-api', () => ({ apiClient: {} }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/mcp-tokens',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const tripId = '00000000-0000-4000-8000-000000000001';
const token = {
  token_id: '00000000-0000-4000-8000-0000000000aa',
  user_id: '00000000-0000-4000-8000-0000000000bb',
  name: '시험 토큰',
  masked_token: 'pv_…abcd',
  scopes: ['trip:read'],
  expires_at: null,
  last_used_at: null,
  revoked_at: null as string | null,
  created_at: '2026-12-01T00:00:00+09:00',
};

beforeEach(() => {
  vi.resetAllMocks();
  trip.revokeShareToken.mockResolvedValue(undefined);
  trip.removeMember.mockResolvedValue(undefined);
});

/** 단추를 눌러도 보내지 않고, 취소하면 그대로이며, 확인해야 한 번 보낸다. */
async function expectAsked(
  open: () => HTMLElement,
  dialogId: string,
  send: ReturnType<typeof vi.fn>,
) {
  open().focus();
  fireEvent.click(open());
  const dialog = await screen.findByTestId(dialogId);
  expect(dialog).toHaveAttribute('role', 'alertdialog');
  await waitFor(() => expect(screen.getByRole('button', { name: '취소' })).toHaveFocus());
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  await waitFor(() => expect(screen.queryByTestId(dialogId)).toBeNull());
  expect(send).not.toHaveBeenCalled();
  // 초점이 누른 단추로 돌아가는 것은 크기를 재야 해서 브라우저 시험(settings-telegram)이 본다.
  fireEvent.click(open());
  fireEvent.click(await screen.findByTestId(`${dialogId}-confirm`));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.queryByTestId(dialogId)).toBeNull());
}

describe('되돌릴 수 없는 일은 묻고 한다', () => {
  it('공유 링크 철회', async () => {
    const onChanged = vi.fn();
    render(
      <TripShareLinks
        tripId={tripId}
        shareLinks={[
          {
            share_id: '00000000-0000-4000-8000-0000000000cc',
            visibility: 'view_only',
            expires_at: null,
            revoked_at: null,
            created_at: '2026-12-01T00:00:00+09:00',
          } as never,
        ]}
        onChanged={onChanged}
      />,
    );
    await expectAsked(
      () => screen.getByRole('button', { name: '공유 링크 철회' }),
      'share-link-revoke',
      trip.revokeShareToken,
    );
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('동반자 제거. 실패하면 이유를 보인다', async () => {
    trip.removeMember.mockRejectedValue(new Error('x'));
    render(
      <TripCompanions
        isOwner
        tripId={tripId}
        companions={[
          {
            companion_id: '00000000-0000-4000-8000-0000000000dd',
            trip_id: tripId,
            user_id: null,
            invited_email: 'friend@example.com',
            invited_nickname: null,
            role: 'editor',
            invited_at: '2026-12-01T00:00:00+09:00',
            joined_at: null,
            created_at: '2026-12-01T00:00:00+09:00',
            updated_at: '2026-12-01T00:00:00+09:00',
          } as never,
        ]}
        onChanged={vi.fn()}
      />,
    );
    await expectAsked(
      () => screen.getByRole('button', { name: '초대 취소' }),
      'companion-remove',
      trip.removeMember,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('제거에 실패했습니다.');
  });

  it('내 MCP 토큰 회수. 줄의 단추가 꺼지면 초점은 제목으로 간다', async () => {
    user.listMcpTokens
      .mockResolvedValueOnce([token])
      .mockResolvedValue([{ ...token, revoked_at: '2026-12-02T00:00:00+09:00' }]);
    user.revokeMcpToken.mockResolvedValue(undefined);
    render(<McpTokensSettingsPage />);
    await screen.findByText('시험 토큰');
    await expectAsked(
      () => screen.getByRole('button', { name: '시험 토큰 토큰 회수' }),
      'settings-mcp-revoke',
      user.revokeMcpToken,
    );
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('관리자 MCP 토큰 회수. 사유를 먼저 받고 초점은 사유 칸으로 간다', async () => {
    admin.listMcpTokens.mockResolvedValueOnce([token]).mockResolvedValue([]);
    admin.revokeMcpToken.mockResolvedValue(undefined);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AdminMcpTokensPage />
      </QueryClientProvider>,
    );
    const open = () => screen.getByRole('button', { name: '시험 토큰 토큰 회수' });
    await screen.findByRole('button', { name: '시험 토큰 토큰 회수' });
    fireEvent.click(open());
    expect(screen.queryByTestId('admin-mcp-revoke-confirm')).toBeNull();
    expect(screen.getByTestId('admin-mcp-revoke-reason')).toHaveFocus();
    fireEvent.change(screen.getByTestId('admin-mcp-revoke-reason'), {
      target: { value: '점검' },
    });
    await expectAsked(open, 'admin-mcp-revoke-confirm', admin.revokeMcpToken);
    expect(admin.revokeMcpToken).toHaveBeenCalledWith(token.token_id, {
      access_reason: '점검',
    });
    await waitFor(() => expect(screen.getByTestId('admin-mcp-revoke-reason')).toHaveFocus());
  });
});
