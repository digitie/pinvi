import { render, screen, fireEvent } from '@testing-library/react';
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
  options.onValueChange({}, new Date(2028, 1, 29));
  expect(change).toHaveBeenCalledWith('2028-02-29');
  options.onNeutralButtonPress();
  expect(change).toHaveBeenLastCalledWith('');
});
