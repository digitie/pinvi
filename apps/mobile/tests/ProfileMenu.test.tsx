import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ProfileMenu } from '../components/ProfileMenu';

const navigate = vi.hoisted(() => vi.fn());
const logout = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('expo-router', () => ({ useRouter: () => ({ navigate }) }));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ user: { nickname: '하늘', email: 'user@example.test' }, logout }),
}));

it('사용자 메뉴에서 텔레그램 설정으로 이동한다', async () => {
  render(<ProfileMenu />);
  fireEvent.click(screen.getByLabelText('프로필 메뉴'));
  fireEvent.click(await screen.findByText('Telegram 알림'));
  expect(navigate).toHaveBeenCalledWith('/settings/telegram');
  expect(logout).not.toHaveBeenCalled();
});

it('메뉴 닫기는 로그인 상태를 유지하고 로그아웃만 세션을 종료한다', async () => {
  render(<ProfileMenu />);
  fireEvent.click(screen.getByLabelText('프로필 메뉴'));
  fireEvent.click(await screen.findByLabelText('메뉴 닫기'));
  expect(logout).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText('프로필 메뉴'));
  fireEvent.click(await screen.findByText('로그아웃'));
  expect(logout).toHaveBeenCalledOnce();
});
