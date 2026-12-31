import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TripProfileMenu } from '@/components/trips/TripProfileMenu';

const session = vi.hoisted(() => ({
  logout: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  mobile: false,
}));
vi.mock('next/navigation', () => ({ useRouter: () => session }));
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', () => ({ authApi: () => session, ApiError: class extends Error {} }));
vi.mock('@/lib/useMobileWebLayout', () => ({ useMobileWebLayout: () => session.mobile }));

const account = { nickname: '김지우', email: 'jiwoo@example.com' };
const trigger = () => screen.getByRole('button', { name: '프로필 메뉴' });
const menu = () => screen.getByRole('dialog', { name: '프로필 메뉴' });

beforeEach(() => {
  vi.clearAllMocks();
  session.mobile = false;
});

describe('여행 프로필 메뉴', () => {
  it('현재 계정과 목적지를 표시하고 키보드로 이동한 뒤 Escape로 초점을 돌린다', async () => {
    const user = userEvent.setup();
    render(<TripProfileMenu user={account} />);
    expect(trigger()).toHaveClass('size-[48px]');
    await user.tab();
    await user.keyboard('{Enter}');
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(trigger()).toHaveAttribute('aria-controls', menu().id);
    expect(menu()).toHaveTextContent(account.nickname);
    expect(menu()).toHaveTextContent(account.email);
    for (const [label, href] of [
      ['내 정보', '/settings'],
      ['앱 푸시 알림', '/settings/notifications'],
      ['Telegram 알림', '/settings/telegram'],
      ['홈', '/home'],
      ['여행', '/trips'],
      ['파일', '/files'],
    ] as const) {
      const link = within(menu()).getByRole('link', { name: label });
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveFocus();
      await user.tab();
    }
    expect(within(menu()).getByRole('combobox', { name: '지도 종류' })).toHaveFocus();
    await user.tab();
    expect(within(menu()).getByRole('button', { name: '로그아웃' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger()).toHaveFocus());
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(session.logout).not.toHaveBeenCalled();
  });

  it('모바일에서 터치로 열고 바깥을 눌러 닫는다', async () => {
    session.mobile = true;
    const user = userEvent.setup();
    render(
      <>
        <TripProfileMenu user={{ ...account, nickname: null }} />
        <button type="button">지도 보기</button>
      </>,
    );
    await user.pointer({ keys: '[TouchA]', target: trigger() });
    expect(within(menu()).getByText('jiwoo')).toBeInTheDocument();
    const outside = screen.getByRole('button', { name: '지도 보기' });
    await user.pointer({ keys: '[TouchA]', target: outside });
    await waitFor(() => expect(trigger()).toHaveAttribute('aria-expanded', 'false'));
    expect(outside).toHaveFocus();
  });

  it('세션 조회 전에도 열리고 조회 뒤 현재 계정으로 바뀐다', async () => {
    const { rerender } = render(<TripProfileMenu user={null} />);
    await userEvent.setup().click(trigger());
    expect(menu()).toHaveTextContent('내 계정');
    rerender(<TripProfileMenu user={account} />);
    expect(menu()).toHaveTextContent(account.email);
  });

  it('로그아웃 실패 시 메뉴에서 다시 시도하고 성공한 뒤에만 로그인으로 이동한다', async () => {
    session.logout.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(<TripProfileMenu user={account} />);
    await user.click(trigger());
    const logout = within(menu()).getByRole('button', { name: '로그아웃' });
    await user.click(logout);
    expect(await screen.findByRole('alert')).toHaveTextContent('로그아웃하지 못했습니다');
    expect(session.replace).not.toHaveBeenCalled();
    await user.click(logout);
    await waitFor(() => expect(session.replace).toHaveBeenCalledWith('/login'));
    expect(session.logout).toHaveBeenCalledTimes(2);
    expect(session.refresh).toHaveBeenCalledOnce();
  });
});
