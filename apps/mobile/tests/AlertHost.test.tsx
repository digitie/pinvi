import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AlertHost } from '../components/AlertHost';
import { Alert } from '../lib/alert';
import { confirmDestructive } from '../lib/confirm';

it('삭제 확인은 누른 뒤에만 실행하고 바깥을 누르면 취소한다', () => {
  render(<AlertHost />);
  const onConfirm = vi.fn();
  const ask = () =>
    act(() =>
      confirmDestructive({
        title: '장소를 지울까요?',
        message: '되돌릴 수 없습니다.',
        confirmLabel: '삭제',
        onConfirm,
      }),
    );
  ask();
  expect(screen.getByRole('alertdialog', { name: '장소를 지울까요?' })).toBeTruthy();
  fireEvent.click(screen.getByTestId('alert-scrim'));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(onConfirm).not.toHaveBeenCalled();
  ask();
  fireEvent.click(screen.getByRole('button', { name: '삭제' }));
  expect(onConfirm).toHaveBeenCalledOnce();
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it('잇달아 온 안내를 차례로 보여 주고, 취소 없는 고르기는 바깥을 눌러 닫지 않는다', () => {
  render(<AlertHost />);
  const yes = vi.fn();
  act(() => {
    Alert.alert('첫 안내');
    Alert.alert('고르기', '하나를 고르세요.', [{ text: '예', onPress: yes }, { text: '아니요' }]);
  });
  expect(screen.queryByText('고르기')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '확인' }));
  fireEvent.click(screen.getByTestId('alert-scrim'));
  expect(screen.getByText('고르기')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '예' }));
  expect(yes).toHaveBeenCalledOnce();
  expect(screen.queryByRole('alertdialog')).toBeNull();
});
