import { act, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { MapZoomAnnouncement } from '@/components/map/MapMarkerKeyboard';
import {
  clusterZoomAnnouncement,
  useClusterZoomAnnouncement,
} from '@/lib/useClusterZoomAnnouncement';

// #860: 묶음 거품을 누르면 그 거품은 확대로 사라져 포커스가 body로 떨어졌다 — 지도 캔버스로 옮기고, 새 상태를 polite 알림으로.

function fakeMap() {
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  document.body.appendChild(canvas);
  const moveEnd: Array<() => void> = [];
  return {
    canvas,
    fireMoveEnd: () => moveEnd.splice(0).forEach((fn) => fn()),
    map: {
      getCanvas: () => canvas,
      once: vi.fn((event: string, fn: () => void) => {
        if (event === 'moveend') moveEnd.push(fn);
      }),
    } as unknown as MapLibreMap,
  };
}

describe('useClusterZoomAnnouncement', () => {
  it('확대를 시작하면 포커스가 지도 캔버스로 가고, 다음 새 데이터에서 한 번 알린다', () => {
    const { result } = renderHook(() => useClusterZoomAnnouncement());
    const f = fakeMap();
    act(() => result.current.beginZoom(f.map));
    expect(document.activeElement).toBe(f.canvas);
    expect(result.current.announcement.message).toBe('');
    act(() => result.current.settle(37));
    expect(result.current.announcement.message).toBe('확대됨 — 37곳 표시');
    const seq = result.current.announcement.seq;
    // 확대를 기다리지 않을 때의 새 데이터(그냥 지도 이동)는 알리지 않는다.
    act(() => result.current.settle(5));
    expect(result.current.announcement).toEqual({ message: '확대됨 — 37곳 표시', seq });
  });

  it('조회가 없는 지도(셈을 준 경우)는 카메라 이동이 끝날 때 그 셈으로 알린다', () => {
    const { result } = renderHook(() => useClusterZoomAnnouncement());
    const f = fakeMap();
    act(() => result.current.beginZoom(f.map, () => 4));
    expect(f.map.once).toHaveBeenCalledWith('moveend', expect.any(Function));
    act(() => f.fireMoveEnd());
    expect(result.current.announcement.message).toBe(clusterZoomAnnouncement(4));
  });

  it('알림 영역은 polite status다', () => {
    render(<MapZoomAnnouncement message="확대됨 — 3곳 표시" seq={1} />);
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveTextContent('확대됨 — 3곳 표시');
  });
});
