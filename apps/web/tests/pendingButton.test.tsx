import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { pendingProps } from '@kor-travel/ui/pending';

/** 끝나지 않는 저장을 시작하는 폼. 두 번째 제출이 막히는지 센다. */
function SlowForm({ save, raw }: { save: () => void; raw: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
        setBusy(true);
      }}
    >
      <input aria-label="이름" />
      {raw ? (
        <button type="submit" {...pendingProps(busy)}>
          저장
        </button>
      ) : (
        <Button type="submit" loading={busy}>
          저장
        </Button>
      )}
    </form>
  );
}

describe.each([
  ['공용 모양의 Button', false],
  ['pendingProps를 쓴 단추', true],
])('진행 중 단추: %s', (_name, raw) => {
  it('단추를 다시 누르거나 Enter와 Space를 쳐도 한 번만 보내고 초점이 남는다', async () => {
    const save = vi.fn();
    const user = userEvent.setup();
    render(<SlowForm save={save} raw={raw} />);
    const button = screen.getByRole('button', { name: '저장' });
    await user.dblClick(button);
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(save).toHaveBeenCalledTimes(1);
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).not.toBeDisabled();
  });

  it('입력 칸에서 Enter를 두 번 쳐도 한 번만 보낸다', async () => {
    const save = vi.fn();
    const user = userEvent.setup();
    render(<SlowForm save={save} raw={raw} />);
    await user.type(screen.getByLabelText('이름'), '이름{Enter}{Enter}');
    expect(save).toHaveBeenCalledTimes(1);
  });
});

it('다른 까닭으로 막은 단추는 native disabled로 둔다', () => {
  render(<Button disabled>저장</Button>);
  expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
});

it('확인 창은 처리하는 동안 다시 확인되지 않고 취소로 닫히지 않는다', async () => {
  const confirm = vi.fn();
  const cancel = vi.fn();
  const user = userEvent.setup();
  render(
    <ConfirmDialog
      open
      busy
      title="지울까요?"
      confirmLabel="삭제"
      onConfirm={confirm}
      onCancel={cancel}
    />,
  );
  await user.click(screen.getByTestId('confirm-dialog-confirm'));
  await user.click(screen.getByTestId('confirm-dialog-cancel'));
  await user.keyboard('{Escape}');
  expect(confirm).not.toHaveBeenCalled();
  expect(cancel).not.toHaveBeenCalled();
});
