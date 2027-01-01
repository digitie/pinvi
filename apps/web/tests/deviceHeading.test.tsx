import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const turn = (type: string, fields: object) =>
  window.dispatchEvent(Object.assign(new Event(type), fields));
const KEY = 'pinvi.map.heading.v1';

/** 모듈이 든 상태를 시험마다 새로 만든다. */
const load = () => import('@/lib/deviceHeading');

beforeEach(() => {
  vi.resetModules();
  window.localStorage.clear();
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => setTimeout(run, 0));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.stubGlobal('DeviceOrientationEvent', class {});
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('compassHeading', () => {
  it('눕혀 들면 화면 위쪽, 세워 들면 뒷면이 향한 쪽이다', async () => {
    const { compassHeading } = await load();
    expect(compassHeading(270, 0, 0, 0)).toBeCloseTo(90);
    expect(compassHeading(270, 45, 0, 0)).toBeCloseTo(90);
    expect(compassHeading(270, 89.9, 0, 0)).toBeCloseTo(90);
    expect(compassHeading(270, 110, 0, 0)).toBeCloseTo(90);
  });

  it('가로로 돌려 든 만큼 보정한다', async () => {
    const { compassHeading } = await load();
    // 북쪽을 보며 눕혀 든 채 왼쪽으로 90° 돌리면 기기 위쪽은 서쪽, 화면 위쪽은 그대로 북쪽이다.
    expect(compassHeading(90, 0, 0, 90) % 360).toBeCloseTo(0);
    expect(compassHeading(270, 0, 0, 270) % 360).toBeCloseTo(0);
  });
});

describe('보는 방향 켜고 끄기', () => {
  it('처음에는 꺼져 있고, 켠 값을 기기에 남기고, 듣는 곳이 없으면 센서를 쓰지 않는다', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const count = (spy: typeof add | typeof remove) =>
      spy.mock.calls.filter(([name]) => String(name).startsWith('deviceorientation')).length;
    const { toggleHeading, watchHeading } = await load();
    const heard: number[] = [];
    const stop = watchHeading((heading) => heard.push(Math.round(heading)));
    expect(count(add)).toBe(0);
    expect(await toggleHeading()).toBe(true);
    expect(window.localStorage.getItem(KEY)).toBe('on');
    expect(count(add)).toBe(2);
    turn('deviceorientationabsolute', { absolute: true, alpha: 270, beta: 0, gamma: 0 });
    await waitFor(() => expect(heard).toEqual([90]));
    // 상대 방향만 주는 값은 쓰지 않는다.
    turn('deviceorientation', { absolute: false, alpha: 10, beta: 0, gamma: 0 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(heard).toEqual([90]);
    stop();
    expect(count(remove)).toBe(2);
    expect(await toggleHeading()).toBe(false);
    expect(window.localStorage.getItem(KEY)).toBe('off');
  });

  it('iOS에서는 누를 때 권한을 묻고, 거절하면 까닭을 알린다', async () => {
    const requestPermission = vi.fn().mockResolvedValue('denied');
    vi.stubGlobal('DeviceOrientationEvent', { requestPermission });
    const { HEADING_PROBLEM, toggleHeading, useHeadingState, watchHeading } = await load();
    function Shown() {
      const { on, problem } = useHeadingState();
      return <p>{`${on} ${problem ? HEADING_PROBLEM[problem] : '없음'}`}</p>;
    }
    render(<Shown />);
    await act(async () => void (await toggleHeading()));
    expect(screen.getByText(/^false 방향 센서 권한이/)).toBeTruthy();

    requestPermission.mockResolvedValue('granted');
    const stop = watchHeading(() => {});
    await act(async () => void (await toggleHeading()));
    expect(screen.getByText('true 없음')).toBeTruthy();
    act(
      () => void turn('deviceorientation', { webkitCompassHeading: 10, webkitCompassAccuracy: 50 }),
    );
    expect(screen.getByText(/방향이 정확하지 않습니다/)).toBeTruthy();
    act(
      () => void turn('deviceorientation', { webkitCompassHeading: 10, webkitCompassAccuracy: 8 }),
    );
    expect(screen.getByText('true 없음')).toBeTruthy();
    act(stop);
  });

  it('값이 오지 않으면 3초 뒤에 알린다', async () => {
    vi.useFakeTimers();
    window.localStorage.setItem(KEY, 'on');
    const { useHeadingState, watchHeading } = await load();
    function Shown() {
      return <p>{useHeadingState().problem ?? '없음'}</p>;
    }
    render(<Shown />);
    const stop = watchHeading(() => {});
    act(() => void vi.advanceTimersByTime(3100));
    expect(screen.getByText('silent')).toBeTruthy();
    act(stop);
    expect(screen.getByText('없음')).toBeTruthy();
  });
});
