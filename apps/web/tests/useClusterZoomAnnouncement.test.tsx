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
  let moveEnd: Array<() => void> = [];
  return {
    canvas,
    /** flyTo가 끊기면 MapLibre는 앞의 once 구독도 부른다 — 남은 구독을 모두 부른다. */
    fireMoveEnd: () => {
      const handlers = moveEnd;
      moveEnd = [];
      handlers.forEach((fn) => fn());
    },
    map: {
      getCanvas: () => canvas,
      once: vi.fn((event: string, fn: () => void) => {
        if (event === 'moveend') moveEnd.push(fn);
      }),
      off: vi.fn((event: string, fn: () => void) => {
        if (event === 'moveend') moveEnd = moveEnd.filter((h) => h !== fn);
      }),
    } as unknown as MapLibreMap,
  };
}

describe('clusterZoomAnnouncement', () => {
  it('보이는 장소가 있으면 수를, 없으면(날씨 묶음 등) "확대됨"만', () => {
    expect(clusterZoomAnnouncement(37)).toBe('확대됨 — 37곳 표시');
    expect(clusterZoomAnnouncement(0)).toBe('확대됨');
  });
});

describe('useClusterZoomAnnouncement', () => {
  it('확대를 시작하면 포커스가 지도 캔버스로 가고, 확대 뒤 시작한 조회가 그리면 한 번 알린다', () => {
    const { result } = renderHook(() => useClusterZoomAnnouncement());
    const f = fakeMap();
    act(() => result.current.beginZoom(f.map));
    expect(document.activeElement).toBe(f.canvas);
    const token = result.current.requestToken();
    act(() => result.current.settle(37, token));
    expect(result.current.announcement.message).toBe('확대됨 — 37곳 표시');
    const seq = result.current.announcement.seq;
    // 확대를 기다리지 않을 때의 새 데이터(그냥 지도 이동)는 알리지 않는다.
    act(() => result.current.settle(5, result.current.requestToken()));
    expect(result.current.announcement).toEqual({ message: '확대됨 — 37곳 표시', seq });
  });

  it('누르기 전에 떠난 조회가 비행 중에 도착해도 확대 전 화면의 수를 알리지 않는다 — 확대 뒤 조회가 알린다', () => {
    const { result } = renderHook(() => useClusterZoomAnnouncement());
    const f = fakeMap();
    const before = result.current.requestToken();
    act(() => result.current.beginZoom(f.map));
    act(() => result.current.settle(999, before));
    expect(result.current.announcement.message).toBe('');
    const after = result.current.requestToken();
    act(() => result.current.settle(12, after));
    expect(result.current.announcement.message).toBe('확대됨 — 12곳 표시');
  });

  it('확대 뒤 조회가 실패하면 기다림을 지운다 — 나중의 보통 이동은 "확대됨"을 알리지 않는다', () => {
    const { result } = renderHook(() => useClusterZoomAnnouncement());
    const f = fakeMap();
    act(() => result.current.beginZoom(f.map));
    const failed = result.current.requestToken();
    act(() => result.current.cancel(failed));
    act(() => result.current.settle(8, result.current.requestToken()));
    expect(result.current.announcement.message).toBe('');
  });

  it('조회가 없는 지도(셈을 준 경우)는 이동이 끝날 때 그 셈으로, 빠른 두 번째 누름에도 한 번만 알린다', () => {
    const { result } = renderHook(() => useClusterZoomAnnouncement());
    const f = fakeMap();
    const first = vi.fn(() => 1);
    const second = vi.fn(() => 4);
    act(() => result.current.beginZoom(f.map, first));
    act(() => result.current.beginZoom(f.map, second));
    expect(f.map.off).toHaveBeenCalledWith('moveend', expect.any(Function));
    act(() => f.fireMoveEnd());
    expect(first).not.toHaveBeenCalled();
    expect(result.current.announcement).toEqual({ message: clusterZoomAnnouncement(4), seq: 1 });
  });

  it('알림 영역은 polite status다', () => {
    render(<MapZoomAnnouncement message="확대됨 — 3곳 표시" seq={1} />);
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveTextContent('확대됨 — 3곳 표시');
  });
});
