import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import NewTripScreen from '../app/(app)/trips/new';

const { create, replace } = vi.hoisted(() => ({ create: vi.fn(), replace: vi.fn() }));
vi.mock('../lib/api', () => ({ api: { trips: { create } } }));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,
  useRouter: () => ({ replace }),
}));

it('제목을 입력해야 만들 수 있고, 항목명과 링크 공개 안내를 유지한다', async () => {
  create.mockResolvedValue({ trip_id: 't1' });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NewTripScreen />
    </QueryClientProvider>,
  );
  const submit = screen.getByLabelText('여행 만들기');
  expect(submit.getAttribute('aria-disabled')).toBe('true');
  fireEvent.change(screen.getByLabelText('여행 제목 · 필수'), { target: { value: ' 새해여행 ' } });
  fireEvent.change(screen.getByLabelText('지역 · 선택'), { target: { value: '청송' } });
  expect(screen.getByText('여행 제목 · 필수')).toBeTruthy();
  expect(screen.getByText('지역 · 선택')).toBeTruthy();
  fireEvent.click(screen.getByText('링크 공개'));
  expect(screen.getByText('링크를 가진 사람이 볼 수 있습니다.')).toBeTruthy();
  fireEvent.click(submit);
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/trips/t1'));
  expect(create).toHaveBeenCalledWith({
    title: '새해여행',
    region_hint: '청송',
    visibility: 'unlisted',
    start_date: null,
    end_date: null,
    companions: [],
  });
});
