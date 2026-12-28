import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnchorHTMLAttributes } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppShell } from '@/components/app/AppShell';
const state = vi.hoisted(() => ({ path: '/trips', mobile: true, me: vi.fn(), shared: {} }));
vi.mock('next/navigation', () => ({ usePathname: () => state.path, useRouter: () => ({}) }));
vi.mock('@/lib/api', () => ({ apiClient: {}, sharedApiClient: state.shared }));
vi.mock('@pinvi/api-client', () => ({
  authApi: (client: unknown) => ({ me: () => state.me(client) }),
  ApiError: class extends Error {},
}));
vi.mock('next/link', () => ({
  default: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a
      href={href}
      {...props}
      onClick={(event) => {
        event.preventDefault();
        props.onClick?.(event);
      }}
    />
  ),
}));
vi.mock('@/lib/useMobileWebLayout', () => ({ useMobileWebLayout: () => state.mobile }));
beforeEach(() => {
  state.path = '/trips';
  state.mobile = true;
  state.me.mockReset().mockResolvedValue({ nickname: '지우', email: 'jiwoo@example.com' });
});
function Page() {
  return (
    <AppShell>
      <button>바깥 항목</button>
    </AppShell>
  );
}
const menu = () => screen.getByRole('dialog', { name: '프로필 메뉴' });
const toggle = () => screen.getByRole('button', { name: '프로필 메뉴' });
describe('앱 셸 프로필 메뉴', () => {
  it('메뉴를 열면 내 정보에 초점을 두고 계정 정보를 조회한다', async () => {
    const view = render(<Page />);
    expect(state.me).not.toHaveBeenCalled();
    await userEvent.setup().click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(menu().id).toBe(toggle().getAttribute('aria-controls'));
    expect(document.body).toContainElement(menu());
    expect(view.container).not.toContainElement(menu());
    const account = within(menu()).getByRole('link', { name: '내 정보' });
    expect(account).toHaveAttribute('href', '/settings');
    expect(account).toHaveFocus();
    expect(state.me).toHaveBeenCalledWith(state.shared);
    expect(await within(menu()).findByText('지우')).toBeVisible();
  });
  it('계정 조회가 실패해도 메뉴를 쓰고 현재 경로 링크를 누르면 닫는다', async () => {
    state.me.mockRejectedValueOnce(new Error());
    const user = userEvent.setup();
    render(<Page />);
    await user.click(toggle());
    expect(menu()).toHaveTextContent('내 계정');
    await user.click(within(menu()).getByRole('link', { name: '여행' }));
    await waitFor(() => expect(toggle()).toHaveAttribute('aria-expanded', 'false'));
    await waitFor(() => expect(toggle()).toHaveFocus());
  });
  it('바깥 포인터로 닫고 클릭한 항목의 포커스를 유지한다', async () => {
    render(<Page />);
    const user = userEvent.setup();
    await user.click(toggle());
    const outside = screen.getByRole('button', { name: '바깥 항목' });
    await user.click(outside);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: '프로필 메뉴' })).not.toBeInTheDocument(),
    );
    expect(outside).toHaveFocus();
  });
  it('바깥 포커스 이탈로 닫는다', async () => {
    render(<Page />);
    await userEvent.setup().click(toggle());
    act(() => screen.getByRole('button', { name: '바깥 항목' }).focus());
    await waitFor(() => expect(toggle()).toHaveAttribute('aria-expanded', 'false'));
  });
  it('Escape로 닫은 뒤 토글로 포커스를 돌린다', async () => {
    render(<Page />);
    const user = userEvent.setup();
    await user.click(toggle());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(toggle()).toHaveFocus());
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
  });
  it('경로가 바뀌면 닫는다', async () => {
    const { rerender } = render(<Page />);
    await userEvent.setup().click(toggle());
    expect(menu()).toBeInTheDocument();
    state.path = '/settings/mcp-tokens';
    rerender(<Page />);
    await waitFor(() => expect(toggle()).toHaveAttribute('aria-expanded', 'false'));
  });
  it('데스크톱에서도 같은 프로필 메뉴를 쓴다', async () => {
    state.mobile = false;
    render(<Page />);
    await userEvent.setup().click(toggle());
    expect(within(menu()).getByRole('link', { name: '내 정보' })).toHaveFocus();
  });
});
