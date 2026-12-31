import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { TelegramTimeField } from '../components/TelegramTimeField.android';
import { VisitTimeField } from '../components/VisitTimeField.android';

const native = vi.hoisted(() => ({ pickDay: vi.fn(), pickTime: vi.fn() }));
vi.mock('expo', () => ({ requireNativeModule: () => native }));
beforeEach(() => {
  native.pickDay.mockReset();
  native.pickTime.mockReset();
});

it('방문일을 시작값으로 쓰고 시간 확정 전까지 저장하지 않는다', async () => {
  const onChange = vi.fn();
  let confirm!: (time: [number, number]) => void;
  native.pickDay.mockResolvedValue(Date.UTC(2027, 0, 6));
  native.pickTime.mockReturnValue(new Promise((resolve) => (confirm = resolve)));
  render(<VisitTimeField label="도착 예정" value="" date="2027-01-05" onChange={onChange} />);
  fireEvent.click(screen.getByText('시간 미정'));
  expect(native.pickDay).toHaveBeenCalledWith('도착 예정', Date.UTC(2027, 0, 5));
  await waitFor(() => expect(native.pickTime).toHaveBeenCalledWith('도착 예정', 9, 0));
  expect(onChange).not.toHaveBeenCalled();
  confirm([12, 5]);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('2027-01-06T12:05'));
});

it('시간 창에서 돌아가면 고른 날짜가 보이는 날짜 창으로 간다', async () => {
  const onChange = vi.fn();
  native.pickDay
    .mockResolvedValueOnce(Date.UTC(2027, 0, 6))
    .mockResolvedValueOnce(Date.UTC(2027, 0, 7));
  native.pickTime.mockResolvedValueOnce(null).mockResolvedValueOnce([12, 5]);
  render(<VisitTimeField label="도착 예정" value="" date="2027-01-05" onChange={onChange} />);
  fireEvent.click(screen.getByText('시간 미정'));
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('2027-01-07T12:05'));
  expect(native.pickDay).toHaveBeenLastCalledWith('도착 예정', Date.UTC(2027, 0, 6));
  expect(onChange).toHaveBeenCalledOnce();
});

it('날짜를 취소하면 시각을 묻지 않고, 정한 시간은 지울 수 있다', async () => {
  const onChange = vi.fn();
  native.pickDay.mockResolvedValue(null);
  render(<VisitTimeField label="도착 예정" value="2027-01-05T18:30" onChange={onChange} />);
  fireEvent.click(screen.getByText('2027-01-05 18:30'));
  await native.pickDay.mock.results[0]!.value;
  expect(native.pickTime).not.toHaveBeenCalled();
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '도착 예정 지우기' }));
  expect(onChange).toHaveBeenCalledWith('');
});

it('텔레그램 발송 시각은 시와 분만 주고받는다', async () => {
  const onChange = vi.fn();
  native.pickTime.mockResolvedValue([7, 5]);
  render(<TelegramTimeField value="18:30" disabled={false} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: /발송 시각/ }));
  expect(native.pickTime).toHaveBeenCalledWith('발송 시각 (KST)', 18, 30);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('07:05'));
});
