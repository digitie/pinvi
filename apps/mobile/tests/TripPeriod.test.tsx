import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { TripPeriod } from '../components/TripPeriod';
import { TripPeriod as AndroidPeriod } from '../components/TripPeriod.android';

const pick = vi.hoisted(() => vi.fn());
vi.mock('expo', () => ({
  requireNativeModule: (name: string) => (name === 'PinviRange' ? { pick } : undefined),
}));
beforeEach(() => pick.mockReset());

it('한 번에 두 날짜를 UTC 자정으로 전달하고 같은 날도 유지한다', async () => {
  const change = vi.fn();
  const day = Date.UTC(2028, 1, 29);
  pick.mockResolvedValue([day, day]);
  render(<AndroidPeriod start="2027-12-31" end="2028-01-02" onChange={change} />);
  fireEvent.click(screen.getByRole('button', { name: /2027-12-31/ }));
  expect(pick).toHaveBeenCalledWith(Date.UTC(2027, 11, 31), Date.UTC(2028, 0, 2));
  await waitFor(() => expect(change).toHaveBeenCalledWith('2028-02-29', '2028-02-29'));
});

it('빈 기간에서 양 끝을 함께 정한다', async () => {
  const change = vi.fn();
  pick.mockResolvedValue([Date.UTC(2028, 1, 29), Date.UTC(2028, 2, 1)]);
  render(<AndroidPeriod start="" end="" onChange={change} />);
  fireEvent.click(screen.getByRole('button', { name: '여행 기간 (선택)' }));
  expect(pick).toHaveBeenCalledWith(null, null);
  await waitFor(() => expect(change).toHaveBeenCalledWith('2028-02-29', '2028-03-01'));
});

it('중복 탭으로 창을 더 열지 않고 취소는 값을 보존하며 지우기는 둘 다 비운다', async () => {
  const change = vi.fn();
  let cancel!: () => void;
  pick.mockReturnValue(
    new Promise((resolve) => {
      cancel = () => resolve(null);
    }),
  );
  render(<AndroidPeriod start="2028-02-29" end="2028-02-29" onChange={change} />);
  const button = screen.getByText('2028-02-29');
  fireEvent.click(button);
  fireEvent.click(button);
  expect(pick).toHaveBeenCalledOnce();
  cancel();
  await pick.mock.results[0]!.value;
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '여행 기간 지우기' }));
  expect(change).toHaveBeenCalledWith('', '');
});

it('다른 플랫폼은 기존 시작일과 종료일 입력을 사용한다', () => {
  const change = vi.fn();
  render(<TripPeriod start="2028-01-01" end="2028-01-03" onChange={change} />);
  fireEvent.change(screen.getByLabelText('시작일 (선택)'), { target: { value: '2028-01-02' } });
  expect(change).toHaveBeenCalledWith('2028-01-02', '2028-01-03');
  fireEvent.change(screen.getByLabelText('종료일 (선택)'), { target: { value: '2028-01-04' } });
  expect(change).toHaveBeenCalledWith('2028-01-01', '2028-01-04');
});

it('윤일을 포함한 숙박 일수와 역순 오류를 입력값 변경 없이 표시한다', () => {
  const change = vi.fn();
  const field = (end: string) => <TripPeriod start="2028-02-28" end={end} onChange={change} />;
  const { rerender } = render(field('2028-03-01'));
  expect(screen.getByText('2박 3일')).toBeTruthy();
  rerender(field('2028-02-28'));
  expect(screen.getByText('당일 여행')).toBeTruthy();
  rerender(field('2028-02-27'));
  expect(screen.getByText(/종료일을 시작일/)).toBeTruthy();
  rerender(field('2028-02-31'));
  expect(screen.queryByText(/박 .*일/)).toBeNull();
  expect(change).not.toHaveBeenCalled();
});
