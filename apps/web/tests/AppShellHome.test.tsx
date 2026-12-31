import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnchorHTMLAttributes } from 'react';
import { render, screen, within } from '@testing-library/react';
import { AppShell } from '@/components/app/AppShell';

const state = vi.hoisted(() => ({ path: '/trips', mobile: false }));
vi.mock('next/navigation', () => ({ usePathname: () => state.path }));
vi.mock('next/link', () => ({
  default: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props} />
  ),
}));
vi.mock('@/lib/useMobileWebLayout', () => ({ useMobileWebLayout: () => state.mobile }));

beforeEach(() => {
  state.path = '/trips';
  state.mobile = false;
});

describe('앱 셸 — 로고·홈은 개인 홈으로', () => {
  it('로고(워드마크)와 데스크톱 홈 탭은 /home을 가리킨다', () => {
    render(<AppShell>본문</AppShell>);
    expect(screen.getByRole('link', { name: 'Pinvi 홈' })).toHaveAttribute('href', '/home');
    expect(screen.getByTestId('app-nav--home')).toHaveAttribute('href', '/home');
  });

  it('/home에서는 홈 탭이 현재 위치다', () => {
    state.path = '/home';
    render(<AppShell>본문</AppShell>);
    expect(screen.getByTestId('app-nav--home')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('app-nav--trips')).not.toHaveAttribute('aria-current');
  });

  it('모바일 하단 탭바의 다섯 번째 칸에서 파일로 바로 이동한다', () => {
    state.mobile = true;
    state.path = '/files';
    render(<AppShell>본문</AppShell>);
    const tabbar = screen.getByRole('navigation', { name: '주요 메뉴' });
    const tabs = within(tabbar).getAllByRole('link');
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual([
      '홈',
      '여행',
      '추천',
      '지도',
      '파일',
    ]);
    expect(tabs[0]).toHaveAttribute('href', '/home');
    expect(tabs[4]).toHaveAttribute('href', '/files');
    expect(tabs[4]).toHaveAttribute('aria-current', 'page');
    expect(within(tabbar).queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([true, false])(
    '프로필은 상단에만 있고 메뉴에는 내 정보 탭이 없다 (모바일 %s)',
    (mobile) => {
      state.mobile = mobile;
      state.path = '/settings';
      render(<AppShell>본문</AppShell>);
      const header = screen.getByRole('banner');
      expect(within(header).getByRole('button', { name: '프로필 메뉴' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: '내 정보' })).not.toBeInTheDocument();
      expect(
        within(screen.getByRole('navigation', { name: '사용자 메뉴' })).getAllByRole('link'),
      ).toHaveLength(5);
    },
  );

  it.each([true, false])(
    '휴대전화 여행 상세만 자체 프로필을 쓰고 나머지는 셸 프로필을 쓴다 (모바일 %s)',
    (mobile) => {
      state.mobile = mobile;
      state.path = '/trips/123';
      const { rerender } = render(<AppShell>여행 상세</AppShell>);
      expect(screen.queryAllByRole('button', { name: '프로필 메뉴' })).toHaveLength(mobile ? 0 : 1);
      state.path = '/trips/trash';
      rerender(<AppShell>휴지통</AppShell>);
      expect(screen.getByRole('button', { name: '프로필 메뉴' })).toBeInTheDocument();
    },
  );
});
