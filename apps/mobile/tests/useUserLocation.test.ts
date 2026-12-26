import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useUserLocation } from '@pinvi/hooks';

it('refresh는 마지막으로 커밋된 위치 동의와 콜백만 사용한다', async () => {
  const location = {
    coord: { lon: 127, lat: 37 },
    accuracy_m: 10,
    timestamp: 1,
    source: 'gps' as const,
  };
  const adapter = { getCurrentPosition: vi.fn().mockResolvedValue(location) };
  const onSuccess = vi.fn();
  const pending = new Promise<never>(() => {});
  const { result, rerender } = renderHook(
    ({ enabled, suspend }) => {
      const state = useUserLocation(adapter, {
        enabled,
        on_success: enabled ? onSuccess : undefined,
      });
      if (suspend) throw pending;
      return state;
    },
    { initialProps: { enabled: false, suspend: false } },
  );
  const { refresh } = result.current;
  rerender({ enabled: true, suspend: true });
  await act(refresh);
  expect(adapter.getCurrentPosition).not.toHaveBeenCalled();

  rerender({ enabled: true, suspend: false });
  expect(result.current.refresh).toBe(refresh);
  await act(refresh);
  expect(onSuccess).toHaveBeenCalledWith(location);
  expect(result.current.location).toEqual(location);
});
