import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useFeatureWeather } from '@/lib/useFeatureWeather';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ apiClient: { request } }));

it('같은 장소 ID라도 좌표가 달라지면 직전 요청을 취소하고 다른 좌표의 결과를 섞지 않는다', async () => {
  request
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValue({ feature_id: 'f', metrics: [] });
  const { result, rerender } = renderHook(
    ({ lat }: { lat: number | null }) =>
      useFeatureWeather('f', lat === null ? null : { lat, lon: 127 }),
    { initialProps: { lat: null } as { lat: number | null } },
  );
  expect(request).not.toHaveBeenCalled();
  rerender({ lat: 37 });
  expect(request.mock.calls[0]?.[0]).toBe('/features/f/weather?lat=37&lon=127');
  rerender({ lat: 35 });
  expect(request.mock.calls[0]?.[1].signal.aborted).toBe(true);
  await waitFor(() => expect(result.current?.feature_id).toBe('f'));
  expect(request.mock.calls[1]?.[0]).toBe('/features/f/weather?lat=35&lon=127');
  rerender({ lat: null });
  expect(result.current).toBeNull();
});
