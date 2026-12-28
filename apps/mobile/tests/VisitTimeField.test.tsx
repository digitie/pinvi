import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { VisitTimeField } from '../components/VisitTimeField.android';

const open = vi.hoisted(() => vi.fn());
vi.mock('@react-native-community/datetimepicker', () => ({ DateTimePickerAndroid: { open } }));

it('방문일을 시작값으로 쓰고 시간 확정 전까지 저장하지 않는다', () => {
  const onChange = vi.fn();
  render(<VisitTimeField label="도착 예정" value="" date="2027-01-05" onChange={onChange} />);
  fireEvent.click(screen.getByText('시간 미정'));
  const date = open.mock.calls[0]![0];
  expect(date.value).toEqual(new Date(2027, 0, 5, 9));
  date.onValueChange({}, new Date(2027, 0, 6));
  expect(onChange).not.toHaveBeenCalled();
  const time = open.mock.calls[1]![0];
  expect(time.mode).toBe('time');
  time.onValueChange({}, new Date(2027, 0, 5, 12, 5));
  expect(onChange).toHaveBeenCalledWith('2027-01-06T12:05');
  date.onNeutralButtonPress();
  expect(onChange).toHaveBeenLastCalledWith('');
});
