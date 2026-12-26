import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTripPanelCollapsed } from '@/lib/useTripPanelCollapsed';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('useTripPanelCollapsed', () => {
  it('처음에는 펼쳐 있고, 접은 상태는 다시 열어도 이어진다', () => {
    const first = renderHook(() => useTripPanelCollapsed());
    expect(first.result.current[0]).toBe(false);
    act(() => first.result.current[1](true));
    expect(first.result.current[0]).toBe(true);
    first.unmount();
    const again = renderHook(() => useTripPanelCollapsed());
    expect(again.result.current[0]).toBe(true);
    act(() => again.result.current[1](false));
    expect(again.result.current[0]).toBe(false);
  });

  it('저장소를 쓸 수 없어도 지금 화면에서는 접힌다', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    const { result } = renderHook(() => useTripPanelCollapsed());
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
  });
});
