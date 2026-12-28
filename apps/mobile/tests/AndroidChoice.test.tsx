import { fireEvent, render, screen } from '@testing-library/react';
import { it, vi, expect } from 'vitest';
import type { ReactNode } from 'react';
import { Select } from '../components/settings/Select.android';
vi.mock('@react-native-picker/picker', () => ({
  Picker: Object.assign(
    ({
      children,
      prompt,
      selectedValue,
      onValueChange,
      mode,
    }: {
      children: ReactNode;
      prompt: string;
      selectedValue: string;
      onValueChange: (s: string) => void;
      mode: string;
    }) => (
      <select
        aria-label={prompt}
        value={selectedValue}
        data-mode={mode}
        onChange={(e) => onValueChange(e.target.value)}
      >
        {children}
      </select>
    ),
    { Item: 'option' },
  ),
}));
it('Android 선택창에서 기존 값은 유지하고 다른 항목을 선택할 때만 변경한다', () => {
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
  const picker = screen.getByLabelText('만료') as HTMLSelectElement;
  expect(picker.dataset.mode).toBe('dialog');
  expect(picker.value).toBe('week');
  fireEvent.change(picker, { target: { value: 'week' } });
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.change(picker, { target: { value: 'month' } });
  expect(onChange).toHaveBeenCalledExactlyOnceWith('month');
});
