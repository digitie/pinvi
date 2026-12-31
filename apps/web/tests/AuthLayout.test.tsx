// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AuthLayout from '@/app/(auth)/layout';

const narrow = vi.hoisted(() => ({ value: false }));
vi.mock('next/navigation', () => ({ usePathname: () => '/login' }));
vi.mock('@kor-travel/ui/use-media-query', () => ({ useMediaQuery: () => narrow.value }));
vi.mock('@/components/app/PublicChrome', () => ({
  PublicMasthead: () => null,
  PublicColophon: () => null,
}));
vi.mock('@/components/app/LoginDiscovery', () => ({
  LoginDiscovery: () => <aside>여행 소식</aside>,
}));
afterEach(cleanup);

it('로그인 칸과 소식의 DOM 순서가 보이는 순서와 같고, 폭이 바뀌어도 입력한 값이 남는다', () => {
  const page = (
    <AuthLayout>
      <input aria-label="이메일" />
    </AuthLayout>
  );
  narrow.value = false;
  const { rerender } = render(page);
  const input = screen.getByLabelText<HTMLInputElement>('이메일');
  const after = () =>
    Boolean(
      input.compareDocumentPosition(screen.getByText('여행 소식')) &
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  expect(after()).toBe(false);
  input.value = 'a@example.com';

  narrow.value = true;
  rerender(
    <AuthLayout>
      <input aria-label="이메일" />
    </AuthLayout>,
  );
  expect(after()).toBe(true);
  expect(screen.getByLabelText('이메일')).toBe(input);
  expect(input.value).toBe('a@example.com');
});
