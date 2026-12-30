import { fireEvent, render, screen } from '@testing-library/react';
import { Linking } from 'react-native';
import { beforeEach, expect, it, vi } from 'vitest';
import { Alert } from '../lib/alert';
import { GuideRows } from '../components/VisitGuide';

const open = vi.spyOn(Linking, 'openURL');

beforeEach(() => void open.mockReset().mockResolvedValue(undefined));

const inquiry = (line: string) => [{ key: 'inquiry', label: '문의', lines: [line] }];

it('문의의 전화번호만 누를 수 있고 나머지 글은 그대로 보인다', () => {
  render(<GuideRows rows={inquiry('안내소 063-123-4567 (평일), 매표소 063-123-4568')} />);
  expect(screen.getByTestId('place-sheet-visit-guide-inquiry').textContent).toBe(
    '문의안내소 063-123-4567 (평일), 매표소 063-123-4568',
  );
  fireEvent.click(screen.getByRole('link', { name: '063-123-4568 전화 걸기' }));
  expect(open.mock.calls).toEqual([['tel:0631234568']]);
});

it('번호가 없는 문의와 다른 줄의 번호에는 링크를 만들지 않는다', () => {
  render(
    <GuideRows
      rows={[
        ...inquiry('현장 안내소'),
        { key: 'fees', label: '요금', lines: ['단체는 063-123-4567 예약'] },
      ]}
    />,
  );
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.getByText('현장 안내소')).toBeTruthy();
});

it('전화 앱을 열 수 없으면 알린다', async () => {
  const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
  open.mockRejectedValue(new Error('no dialer'));
  render(<GuideRows rows={inquiry('063-123-4567')} />);
  fireEvent.click(screen.getByRole('link'));
  await vi.waitFor(() => expect(alert).toHaveBeenCalledWith('전화 앱을 열 수 없습니다.'));
});

it('원문의 줄마다 번호를 따로 놓는다', () => {
  render(<GuideRows rows={inquiry('안내소 063-123-4567\r\n매표소 063-123-4568')} />);
  const lines = screen.getAllByRole('link').map((link) => link.parentElement!.textContent);
  expect(lines).toEqual(['안내소 063-123-4567', '매표소 063-123-4568']);
});
