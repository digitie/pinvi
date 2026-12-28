import { act, render, screen, fireEvent } from '@testing-library/react';
import { it, vi, expect } from 'vitest';
import { PeriodField } from '../components/PeriodField.android';
const picker = vi.hoisted(() => vi.fn());
vi.mock('@react-native-community/datetimepicker', () => ({
  DateTimePickerAndroid: { open: picker },
}));
it('DSR 기간 선택은 현지 날짜를 유지하고 지울 수 있다', () => {
  const change = vi.fn();
  render(<PeriodField label="시작" value="2028-02-01" onChangeText={change} />);
  fireEvent.click(screen.getByText('시작 · 2028-02-01'));
  const options = picker.mock.calls[0]![0];
  expect(options.value.getDate()).toBe(1);
  act(() => options.onValueChange({}, new Date(2028, 1, 29)));
  expect(change).toHaveBeenCalledWith('2028-02-29');
  act(() => options.onNeutralButtonPress());
  expect(change).toHaveBeenLastCalledWith('');
});

it('달력을 중복으로 열지 않고 취소 후 원래 값을 유지한 채 다시 연다', () => {
  picker.mockClear();
  const change = vi.fn();
  render(<PeriodField label="종료" value="2027-01-01" onChangeText={change} />);
  const button = screen.getByRole('button', { name: '종료 · 2027-01-01' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(picker).toHaveBeenCalledOnce();
  act(() => picker.mock.calls[0]![0].onDismiss());
  fireEvent.click(button);
  expect(picker).toHaveBeenCalledTimes(2);
  expect(change).not.toHaveBeenCalled();
});
