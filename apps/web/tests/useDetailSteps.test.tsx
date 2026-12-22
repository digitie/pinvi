import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useDetailSteps } from '@/lib/useDetailSteps';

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
