import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, it, vi, expect } from 'vitest';
import { PeriodField } from '../components/PeriodField.android';

const pickDay = vi.hoisted(() => vi.fn());
vi.mock('expo', () => ({ requireNativeModule: () => ({ pickDay }) }));
beforeEach(() => {
  pickDay.mockReset();
});

it('DSR 기간 선택은 고른 날짜를 유지하고 지울 수 있다', async () => {
  const change = vi.fn();
  pickDay.mockResolvedValue(Date.UTC(2028, 1, 29));
  render(<PeriodField label="시작" value="2028-02-01" onChangeText={change} />);
  fireEvent.click(screen.getByText('시작 · 2028-02-01'));
  expect(pickDay).toHaveBeenCalledWith('시작', Date.UTC(2028, 1, 1));
  await waitFor(() => expect(change).toHaveBeenCalledWith('2028-02-29'));
  fireEvent.click(screen.getByRole('button', { name: '시작 지우기' }));
  expect(change).toHaveBeenLastCalledWith('');
});

it('달력을 중복으로 열지 않고 취소 후 원래 값을 유지한 채 다시 연다', async () => {
  const change = vi.fn();
  let cancel!: () => void;
  pickDay.mockReturnValue(
    new Promise((resolve) => {
      cancel = () => resolve(null);
    }),
  );
  render(<PeriodField label="종료" value="2027-01-01" onChangeText={change} />);
  const button = screen.getByRole('button', { name: '종료 · 2027-01-01' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(pickDay).toHaveBeenCalledOnce();
  await act(async () => cancel());
  fireEvent.click(button);
  expect(pickDay).toHaveBeenCalledTimes(2);
  expect(change).not.toHaveBeenCalled();
});

it('달력을 열지 못하면 알리고 값을 유지한다', async () => {
  const change = vi.fn();
  pickDay.mockRejectedValue(new Error('no activity'));
  render(<PeriodField label="종료" value="" onChangeText={change} />);
  fireEvent.click(screen.getByRole('button', { name: '종료 · 날짜 선택' }));
  expect(await screen.findByText(/날짜 선택을 열지 못했어요/)).toBeTruthy();
  expect(change).not.toHaveBeenCalled();
});
