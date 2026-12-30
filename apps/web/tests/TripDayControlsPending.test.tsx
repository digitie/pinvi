import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { TripDayControls } from '@/components/trips/TripDayControls';

it.each(['일자 추가', '2일차 삭제'])(
  '인라인 %s 요청이 진행 중일 때 다른 일자 조작만 잠근다',
  async (name) => {
    const start = vi.fn();
    function Fixture() {
      const [busy, setBusy] = useState(false);
      const submit = () => {
        start();
        setBusy(true);
      };
      return (
        <TripDayControls
          selectedDay={{ day_index: 2, title: null, date: null }}
          onAdd={submit}
          onDelete={submit}
          onUpdate={vi.fn()}
          busy={busy}
        />
      );
    }
    render(<Fixture />);
    const user = userEvent.setup();
    const button = screen.getByRole('button', { name });
    await user.click(button);
    expect(button).toHaveFocus();
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: '2일차 설정' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: name === '일자 추가' ? '2일차 삭제' : '일자 추가' }),
    ).toBeDisabled();
    await user.keyboard(' {Enter}');
    await user.click(button);
    expect(start).toHaveBeenCalledTimes(1);
  },
);
