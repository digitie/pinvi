import { fireEvent, render, screen } from '@testing-library/react';
import { it, vi, expect } from 'vitest';
import { Select } from '../components/settings/Select.android';

it('Android 고르기 시트는 지금 값을 표시하고 다른 항목을 누를 때만 바꾼 뒤 닫힌다', () => {
  const onChange = vi.fn();
  render(
    <Select
      label="만료"
      options={[
        { value: 'month', label: '한 달' },
        { value: 'week', label: '일주일' },
      ]}
      value="week"
      onChange={onChange}
    />,
  );
  const open = () => fireEvent.click(screen.getByRole('button', { name: '만료, 일주일' }));
  open();
  expect(screen.getByRole('radio', { name: '일주일' }).getAttribute('aria-checked')).toBe('true');
  fireEvent.click(screen.getByRole('radio', { name: '일주일' }));
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.queryByRole('radio')).toBeNull();
  open();
  fireEvent.click(screen.getByRole('radio', { name: '한 달' }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith('month');
  expect(screen.queryByRole('radio')).toBeNull();
});
