import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useDetailSteps } from '@/lib/useDetailSteps';
import type { MouseEvent } from 'react';

it('날씨 버튼을 두 번 눌러도 뒤로 가면 처음 높이로 돌아온다', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { result } = renderHook(() => useDetailSteps('place'));
  act(() => result.current.openWeather());
  act(() => result.current.openWeather());
  expect(result.current).toMatchObject({ expanded: true, atWeather: true });
  act(() => result.current.closeWeather());
  expect(result.current).toMatchObject({ expanded: false, atWeather: false });
  vi.unstubAllGlobals();
});

it('PC에서 옮겨 간 것이 없으면 닫기 한 번이 날씨를 지나 상세를 닫는다', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const { result } = renderHook(() => useDetailSteps('place'));
  act(() => result.current.openWeather());
  expect(result.current).toMatchObject({ expanded: false, atWeather: true });
  const preventDefault = vi.fn();
  act(() => result.current.onCloseClick({ preventDefault } as unknown as MouseEvent));
  expect(preventDefault).not.toHaveBeenCalled();
  const close = vi.fn();
  act(() => result.current.dismissWeather(close));
  expect(close).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});

it('휴대전화에서 연 날씨는 PC 폭으로 넓힌 뒤에도 옮겨 간 것이 없으면 한 번에 닫힌다', () => {
  let desktop = false;
  vi.stubGlobal('matchMedia', () => ({ matches: desktop }));
  const { result } = renderHook(() => useDetailSteps('place'));
  act(() => result.current.openWeather());
  desktop = true;
  const close = vi.fn();
  act(() => result.current.dismissWeather(close));
  expect(close).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});

it('이미 펼친 휴대전화 상세는 옮겨 간 것이 없으면 뒤로 가기로 요약 높이가 된다', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { result } = renderHook(() => useDetailSteps('place'));
  act(() => result.current.onExpandedChange(true));
  act(() => result.current.openWeather());
  const close = vi.fn();
  act(() => result.current.dismissWeather(close));
  expect(close).not.toHaveBeenCalled();
  expect(result.current).toMatchObject({ expanded: false, atWeather: false });
  vi.unstubAllGlobals();
});
