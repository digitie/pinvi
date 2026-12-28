import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Button, Field, ChipGroup } from '../components/ui';
import { SegmentedChoice } from '../components/SegmentedChoice';

it('저장 중과 비활성 상태에서 재제출을 막고 동작 이름을 유지한다', () => {
  const press = vi.fn();
  const { rerender } = render(<Button label="저장" onPress={press} loading />);
  const button = screen.getByRole('button', { name: '저장' });
  expect(button.getAttribute('aria-busy')).toBe('true');
  fireEvent.click(button);
  rerender(<Button label="저장" onPress={press} disabled />);
  fireEvent.click(button);
  expect(press).not.toHaveBeenCalled();
  rerender(<Button label="저장" onPress={press} />);
  fireEvent.click(button);
  expect(press).toHaveBeenCalledOnce();
});

it('오류 표시와 포커스 변경 뒤에도 입력값과 호출자 이벤트를 유지한다', () => {
  const focus = vi.fn(),
    blur = vi.fn();
  const props = { label: '이메일', defaultValue: '여행자@', onFocus: focus, onBlur: blur };
  const { rerender } = render(<Field {...props} />);
  const input = screen.getByLabelText('이메일');
  fireEvent.focus(input);
  rerender(<Field {...props} error="주소를 확인해 주세요." />);
  expect(screen.getByText('주소를 확인해 주세요.')).toBeTruthy();
  fireEvent.blur(input);
  expect(focus).toHaveBeenCalledOnce();
  expect(blur).toHaveBeenCalledOnce();
  expect(screen.getByDisplayValue('여행자@')).toBe(input);
});

it('라디오와 세그먼트는 선택 중인 항목을 다시 눌러도 변경하지 않는다', () => {
  const onChange = vi.fn();
  const props = {
    options: [
      { label: '보기', value: 'view' },
      { label: '편집', value: 'edit' },
    ],
    value: 'view',
    onChange,
  };
  const { rerender } = render(<ChipGroup {...props} />);
  fireEvent.click(screen.getByRole('button', { name: '보기', pressed: true }));
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '편집', pressed: false }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith('edit');
  onChange.mockClear();
  rerender(<SegmentedChoice {...props} />);
  fireEvent.click(screen.getByRole('button', { name: '보기' }));
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith('edit');
});
