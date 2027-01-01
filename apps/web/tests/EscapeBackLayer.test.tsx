import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { EscapeBackLayer } from '@/lib/EscapeBackLayer';

/** Radix 창은 그린 뒤 한 박자 늦게 Escape를 받기 시작한다. */
async function escape(target: Element = document.body) {
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve))));
  let handled = false;
  await act(async () => {
    handled = !fireEvent.keyDown(target, { key: 'Escape' });
  });
  return handled;
}

describe('EscapeBackLayer', () => {
  it('마지막에 연 것 하나만 닫고, 열린 것이 없으면 Escape를 건드리지 않는다', async () => {
    const lower = vi.fn();
    const upper = vi.fn();
    const layers = (low: boolean, up: boolean) => (
      <>
        <EscapeBackLayer open={low} onDismiss={lower} />
        <EscapeBackLayer open={up} onDismiss={upper} />
      </>
    );
    const { rerender } = render(layers(true, false));
    rerender(layers(true, true));
    expect(await escape()).toBe(true);
    expect(upper).toHaveBeenCalledTimes(1);
    expect(lower).not.toHaveBeenCalled();
    rerender(layers(true, false));
    await escape();
    expect(lower).toHaveBeenCalledTimes(1);
    rerender(layers(false, false));
    expect(await escape()).toBe(false);
    expect(lower).toHaveBeenCalledTimes(1);
  });

  it('입력칸과 글자 조합 중의 Escape는 건드리지 않는다', async () => {
    const close = vi.fn();
    render(
      <>
        <EscapeBackLayer open onDismiss={close} />
        <input aria-label="검색" />
      </>,
    );
    expect(await escape(screen.getByLabelText('검색'))).toBe(false);
    fireEvent.keyDown(document.body, { key: 'Escape', isComposing: true });
    expect(close).not.toHaveBeenCalled();
  });

  it.each([
    [
      '확인 창',
      (busy: boolean, onCancel: () => void) => (
        <ConfirmDialog open title="지울까요?" busy={busy} onConfirm={vi.fn()} onCancel={onCancel} />
      ),
    ],
    [
      '입력 창',
      (busy: boolean, onClose: () => void) => (
        <Dialog open title="편집" busy={busy} onClose={onClose}>
          내용
        </Dialog>
      ),
    ],
  ])('%s이 위에 있으면 그것만 닫고, 저장 중이면 아래도 닫지 않는다', async (_name, dialog) => {
    const below = vi.fn();
    const close = vi.fn();
    const screenWith = (top: React.ReactNode) => (
      <>
        <EscapeBackLayer open onDismiss={below} />
        {top}
      </>
    );
    const { rerender } = render(screenWith(null));
    rerender(screenWith(dialog(true, close)));
    await escape();
    await escape();
    expect(close).not.toHaveBeenCalled();
    rerender(screenWith(dialog(false, close)));
    await escape();
    expect(close).toHaveBeenCalledTimes(1);
    expect(below).not.toHaveBeenCalled();
  });
});
