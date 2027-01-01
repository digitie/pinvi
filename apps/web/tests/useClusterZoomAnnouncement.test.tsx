import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { shiftedCenter } from '@/lib/mapDestination';
import { useClusterZoomAnnouncement } from '@/lib/useClusterZoomAnnouncement';

function setup(bottom = 0) {
  vi.useFakeTimers();
  const root = document.createElement('div');
  document.body.append(root);
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  root.append(canvas);
  root.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
  if (bottom) {
    root.dataset.mapFitBoundary = '';
    const panel = document.createElement('div');
    panel.dataset.mapFitBottom = '';
    panel.getBoundingClientRect = () => new DOMRect(0, 100 - bottom, 100, bottom);
    root.append(panel);
  }
  const events = new EventTarget();
  const map = {
    getCanvas: () => canvas,
    getContainer: () => root,
    getBearing: () => 0,
    getCenter: () => {
      const [lng, lat] = shiftedCenter([127, 37], 12, [0, -bottom / 2], 0);
      return { lng, lat };
    },
    getZoom: () => 12,
    getBounds: () => ({
      getWest: () => 126,
      getSouth: () => 36,
      getEast: () => 128,
      getNorth: () => 38,
    }),
    stop: vi.fn(),
    isMoving: () => false,
    once: (name: string, fn: EventListener) => events.addEventListener(name, fn, { once: true }),
    on: events.addEventListener.bind(events),
    off: events.removeEventListener.bind(events),
  } as unknown as MapLibreMap;
  const { result, unmount } = renderHook(() => useClusterZoomAnnouncement());
  const live = render(result.current.announcement);
  return {
    canvas,
    unmount,
    marker(kind: string, x = 1) {
      const el = document.createElement('div');
      el.setAttribute('role', 'button');
      el.className = 'maplibregl-marker ' + kind;
      if (kind === 'client') el.dataset.isCluster = 'true';
      el.getBoundingClientRect = () => new DOMRect(x, 1, 20, 20);
      root.append(el);
    },
    begin(local = false, zoom = 12) {
      act(() => result.current.beginZoom(map, [127, 37], zoom, local));
      const token = result.current.requestToken(map)!;
      return {
        success: () => act(() => result.current.settle(token)),
        fail: () => act(() => result.current.cancel(token)),
      };
    },
    move: (name = 'moveend') =>
      act(() => {
        events.dispatchEvent(new Event(name));
      }),
    status() {
      act(() => {
        vi.advanceTimersByTime(80);
      });
      live.rerender(result.current.announcement);
      return screen.getByRole('status');
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  document.querySelector('canvas')?.parentElement?.remove();
});

describe('useClusterZoomAnnouncement', () => {
  it('초점은 캔버스로 옮기고 캐시와 이동이 모두 끝난 뒤 보이는 표식만 센다', () => {
    const view = setup();
    view.marker('pin');
    view.marker('client');
    view.marker('pinvi-server-cluster-bubble');
    view.marker('offscreen', 100);
    view.begin().success();
    expect(document.activeElement).toBe(view.canvas);
    expect(view.status().textContent).toBe('');
    view.move();
    expect(view.status().textContent).toContain('지점 1개와 묶음 2개');
    expect(view.status().getAttribute('aria-atomic')).toBe('true');
  });

  it('아래 시트를 비켜 이동한 카메라의 도착도 안내한다', () => {
    const view = setup(40);
    view.marker('pin');
    view.begin().success();
    view.move();
    expect(view.status().textContent).toContain('지점 1개');
  });

  it('새 확대 전의 응답과 실패는 무시하고 같은 문구도 다시 알린다', () => {
    const view = setup();
    const old = view.begin();
    const next = view.begin();
    view.move();
    old.success();
    old.fail();
    expect(view.status().textContent).toBe('');
    next.success();
    const first = view.status().firstChild;
    expect(first?.textContent).toMatch(/없습니다/);
    view.begin(true);
    view.move();
    expect(view.status().firstChild).not.toBe(first);
    expect(view.status().textContent).toContain('없습니다');
  });

  it.each(['fail', 'pan', 'interrupted'])('%s 뒤에 도착한 결과는 읽지 않는다', (reason) => {
    const view = setup();
    const req = view.begin(false, reason === 'interrupted' ? 11 : 12);
    view.move();
    if (reason === 'fail') req.fail();
    if (reason === 'pan') view.move('movestart');
    req.success();
    expect(view.status().textContent).toBe('');
  });
});

describe('shiftedCenter', () => {
  it('오른쪽으로 비키면 지도 가운데는 그만큼 서쪽이다', () => {
    const [lng, lat] = shiftedCenter([127, 37], 12, [200, 0], 0);
    expect(lng).toBeCloseTo(127 - (200 * 360) / (512 * 2 ** 12), 9);
    expect(lat).toBeCloseTo(37, 9);
  });

  it('동쪽이 위인 지도에서 오른쪽으로 비키면 가운데는 북쪽이다', () => {
    const [lng, lat] = shiftedCenter([127, 37], 12, [200, 0], 90);
    expect(lng).toBeCloseTo(127, 9);
    expect(lat).toBeGreaterThan(37.01);
  });
});
