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

describe('보는 방향 켜고 끄기', () => {
  it('처음에는 꺼져 있고, 켠 값을 기기에 남기고, 듣는 곳이 없으면 센서를 쓰지 않는다', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const count = (spy: typeof add | typeof remove) =>
      spy.mock.calls.filter(([name]) => String(name).startsWith('deviceorientation')).length;
    const { turnOffHeading, turnOnHeading, watchHeading } = await load();
    const heard: number[] = [];
    const stop = watchHeading((heading) => heard.push(Math.round(heading)));
    expect(count(add)).toBe(0);
    expect(await turnOnHeading()).toBe(true);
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
    turnOffHeading();
    expect(window.localStorage.getItem(KEY)).toBe('off');
  });

  it('iOS에서는 누를 때 권한을 묻고, 거절하면 까닭을 알린다', async () => {
    const requestPermission = vi.fn().mockResolvedValue('denied');
    vi.stubGlobal('DeviceOrientationEvent', { requestPermission });
    const { HEADING_PROBLEM, turnOnHeading, useHeadingState, watchHeading } = await load();
    function Shown() {
      const { on, problem } = useHeadingState();
      return <p>{`${on} ${problem ? HEADING_PROBLEM[problem] : '없음'}`}</p>;
    }
    render(<Shown />);
    await act(async () => void (await turnOnHeading()));
    expect(screen.getByText(/^false 방향 센서 권한이/)).toBeTruthy();

    requestPermission.mockResolvedValue('granted');
    const stop = watchHeading(() => {});
    await act(async () => void (await turnOnHeading()));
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

  it('새로 연 페이지는 이미 허락한 브라우저에서만 켠 값을 잇고, iOS는 누를 때 다시 묻는다', async () => {
    for (const allowed of [true, false]) {
      vi.resetModules();
      window.localStorage.setItem(KEY, 'on');
      // iOS는 누르지 않고 물으면 거절한다.
      const requestPermission = allowed
        ? vi.fn().mockResolvedValue('granted')
        : vi.fn().mockRejectedValueOnce(new Error('NotAllowedError')).mockResolvedValue('granted');
      vi.stubGlobal('DeviceOrientationEvent', { requestPermission });
      const { turnOnHeading, useHeadingState } = await load();
      function Shown() {
        const { on, problem } = useHeadingState();
        return <p>{`${on} ${problem}`}</p>;
      }
      const { unmount } = render(<Shown />);
      await act(async () => {});
      expect(screen.getByText(`${allowed} null`)).toBeTruthy();
      expect(requestPermission).toHaveBeenCalledTimes(1);
      await act(async () => void (await turnOnHeading()));
      expect(screen.getByText('true null')).toBeTruthy();
      expect(requestPermission).toHaveBeenCalledTimes(allowed ? 1 : 2);
      unmount();
    }
  });

  it('걷는 동안 자리가 바뀌어도 센서를 껐다 켜지 않고 편각만 바꾼다', async () => {
    window.localStorage.setItem(KEY, 'on');
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const { useTrueHeading } = await import('@/components/sky/Heading');
    const { magneticDeclination } = await import('@pinvi/domain');
    const heard: (number | null)[] = [];
    function Here({ lat, lon }: { lat: number; lon: number }) {
      useTrueHeading(true, lat, lon, (heading) => heard.push(heading));
      return null;
    }
    const { rerender } = render(<Here lat={37.69} lon={129.03} />);
    const sensors = (spy: typeof add | typeof remove) =>
      spy.mock.calls.filter(([name]) => String(name).startsWith('deviceorientation')).length;
    expect(sensors(add)).toBe(2);
    for (let i = 1; i <= 20; i++) rerender(<Here lat={37.69 - i / 10} lon={129.03 - i / 10} />);
    expect([sensors(add), sensors(remove)]).toEqual([2, 0]);
    expect(heard).not.toContain(null);
    turn('deviceorientationabsolute', { absolute: true, alpha: 270, beta: 0, gamma: 0 });
    await waitFor(() => expect(heard).toHaveLength(1));
    expect(heard[0]).toBeCloseTo(90 + magneticDeclination(35.69, 127.03, new Date()), 1);
  });
});
