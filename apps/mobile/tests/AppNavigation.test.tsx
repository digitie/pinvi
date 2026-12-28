import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { BottomNavigation } from '../components/AppNavigation';
const navigate = vi.hoisted(() => vi.fn());
vi.mock('expo-router', () => ({ useRouter: () => ({ navigate }) }));
it('같은 순서의 다섯 탭으로 앱 경로를 열고 여행 상세에서는 숨긴다', () => {
  const { rerender } = render(<BottomNavigation path="/trips/trash" />);
  const tabs = screen.getAllByRole('tab');
  expect(tabs.map((t) => t.textContent)).toEqual(['홈', '여행', '추천', '지도', '파일']);
  expect(tabs[1]?.getAttribute('aria-selected')).toBe('true');
  tabs.forEach((t) => fireEvent.click(t));
  expect(navigate.mock.calls.flat()).toEqual(['/', '/trips', '/notice-plans', '/map', '/files']);
  rerender(<BottomNavigation path="/trips/abc" />);
  expect(screen.queryByRole('tab')).toBeNull();
});
