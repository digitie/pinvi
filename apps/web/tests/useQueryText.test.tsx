import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useQueryText } from '@/lib/useQueryChoice';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

it('검색어는 바로 보이지만 주소에는 입력이 멈춘 뒤 한 번만 쓴다', () => {
  vi.useFakeTimers();
  const { result } = renderHook(() => useQueryText('q'));
  const write = vi.spyOn(window.history, 'replaceState');
  for (const text of ['부', '부산', '부산 바다']) act(() => result.current[1](text));
  expect(result.current[0]).toBe('부산 바다');
  expect(write).not.toHaveBeenCalled();
  act(() => void vi.runAllTimers());
  expect(write).toHaveBeenCalledOnce();
  expect(new URLSearchParams(window.location.search).get('q')).toBe('부산 바다');
});

it('입력이 멈추기 전에 입력칸을 떠나도 마지막 글자까지 주소에 남는다', () => {
  vi.useFakeTimers();
  const { result } = renderHook(() => useQueryText('q'));
  act(() => result.current[1]('부산'));
  act(() => void window.dispatchEvent(new FocusEvent('focusout')));
  expect(new URLSearchParams(window.location.search).get('q')).toBe('부산');
});

it('이미 다른 화면으로 옮겨 갔으면 그 화면의 주소를 덮지 않는다', () => {
  vi.useFakeTimers();
  const { result, unmount } = renderHook(() => useQueryText('q'));
  act(() => result.current[1]('부산'));
  window.history.pushState(null, '', '/elsewhere');
  act(() => void vi.runAllTimers());
  unmount();
  expect(window.location.pathname + window.location.search).toBe('/elsewhere');
});
