import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STALE_AFTER_MS, useStaleReload } from '@/lib/useStaleReload';

const comeBack = () => document.dispatchEvent(new Event('visibilitychange'));

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function setup(isBusy = () => false) {
  const reload = vi.fn(async () => undefined as unknown);
  const hook = renderHook(({ received }) => useStaleReload(received, reload, isBusy), {
    initialProps: { received: null as unknown },
  });
  return { reload, receive: (received: unknown) => hook.rerender({ received }) };
}

describe('useStaleReload', () => {
  it('받은 지 10분이 지나 돌아왔을 때만 다시 받는다', () => {
    const { reload, receive } = setup();
    vi.advanceTimersByTime(STALE_AFTER_MS);
    comeBack();
    expect(reload).not.toHaveBeenCalled(); // 아직 받은 것이 없다
    receive({});
    vi.advanceTimersByTime(STALE_AFTER_MS - 1);
    comeBack();
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    comeBack();
    expect(reload).toHaveBeenCalledTimes(1);
    receive({});
    comeBack();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('편집하거나 끄는 중, 입력 중, 대화상자를 연 때에는 받지 않는다', () => {
    let busy = true;
    const { reload, receive } = setup(() => busy);
    receive({});
    vi.advanceTimersByTime(STALE_AFTER_MS);
    comeBack();
    busy = false;
    document.body.innerHTML = '<textarea></textarea>';
    document.querySelector('textarea')!.focus();
    comeBack();
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>';
    comeBack();
    expect(reload).not.toHaveBeenCalled();
    document.body.innerHTML = '';
    comeBack();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('받는 중에 신호가 또 와도 한 번만 받고, 실패한 뒤에는 다시 받는다', async () => {
    const { reload, receive } = setup();
    let fail!: () => void;
    reload.mockImplementationOnce(
      () => new Promise((_, reject) => (fail = () => reject(new Error('끊김')))),
    );
    receive({});
    vi.advanceTimersByTime(STALE_AFTER_MS);
    comeBack();
    window.dispatchEvent(new Event('pageshow'));
    expect(reload).toHaveBeenCalledTimes(1);
    fail();
    await vi.waitFor(() => {
      comeBack();
      expect(reload).toHaveBeenCalledTimes(2);
    });
  });
});
