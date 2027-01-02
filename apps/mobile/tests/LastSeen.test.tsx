import { act, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TripSeen } from '../lib/lastSeen';

/** Android가 화면이나 앱을 정리했다가 다시 만들 때 보던 자리에서 여는가. */
const device = vi.hoisted(() => ({
  app: [] as ((state: string) => void)[],
  back: [] as (() => boolean)[],
  replace: vi.fn(),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: localStorage }));
vi.mock('expo-router', () => ({ router: { replace: device.replace } }));
vi.mock('react-native', () => ({
  AppState: { addEventListener: (_: string, fn: (state: string) => void) => device.app.push(fn) },
  BackHandler: { addEventListener: (_: string, fn: () => boolean) => device.back.push(fn) },
}));

const HOME = 'pinvi:///';
const TRIP = '/trips/11111111-1111-4111-8111-111111111111';
const LINK = 'pinvi://trips/22222222-2222-4222-8222-222222222222?invite=secret-value';
const open: TripSeen = { tab: '일정', day: 2, map: false, poi: 'poi-a', y: 320 };

/** 새 프로세스. 기기에 적은 것만 남는다. */
async function launch() {
  vi.resetModules();
  device.app.length = device.back.length = 0;
  const seen = await import('../lib/lastSeen');
  const { redirectSystemPath } = await import('../app/+native-intent');
  return {
    ...seen,
    start: (path = HOME) => redirectSystemPath({ path, initial: true }),
    link: (path: string) => redirectSystemPath({ path, initial: false }),
    show(path: string, signedIn = true) {
      renderHook(() => seen.useSeenPath(path, signedIn)).unmount();
    },
    async leave() {
      for (const fn of device.app) fn('background');
      await vi.waitFor(() => expect(localStorage.length).toBe(1));
    },
    back: () => device.back.some((fn) => fn()),
  };
}
beforeEach(() => {
  localStorage.clear();
  device.replace.mockReset();
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => vi.useRealTimers());

it('처음 켜면 홈이고, 꺼졌다 30분 안에 다시 켜지면 보던 여행과 펼친 장소를 연다', async () => {
  let app = await launch();
  expect(await app.start()).toBe('/');
  app.show('/');
  const trip = renderHook(() => app.useTripSeen(TRIP.slice(7), () => open));
  app.show(TRIP);
  await app.leave();
  trip.unmount();

  app = await launch();
  expect(await app.start()).toBe(TRIP);
  expect(app.resumedTrip(TRIP.slice(7))).toEqual(open);
  expect(app.resumedTrip('other')).toBeUndefined();
  // 한 번 쓰고 나면, 나갔다 다시 들어온 여행은 처음부터 연다.
  renderHook(() => app.useResumeDone());
  expect(app.resumedTrip(TRIP.slice(7))).toBeUndefined();

  vi.setSystemTime(Date.now() + 31 * 60_000);
  app = await launch();
  expect(await app.start()).toBe('/');
});

it('화면만 새로 만들어지면 기다리지 않고 보던 화면을 연다. 지난 링크가 또 와도 같다', async () => {
  const app = await launch();
  expect(app.start(LINK)).toBe(LINK);
  app.show('/trips/22222222-2222-4222-8222-222222222222');
  app.show('/map');
  expect(app.start(LINK)).toBe('/map');
  expect(app.resumedAt('/map')).toBe(true);
  expect(app.start()).toBe('/map');
  // 쓰는 중에 받은 링크도 지난 링크다. 새 링크는 먼저 연다.
  expect(app.link(LINK)).toBe(LINK);
  expect(app.start(LINK)).toBe('/map');
  expect(app.start('pinvi://files')).toBe('pinvi://files');
});

it('되살린 화면에서 뒤로 가면 홈이고, 앱을 나갔다가 같은 링크를 누르면 다시 연다', async () => {
  let app = await launch();
  await app.start(LINK);
  app.show('/map');
  await app.leave();
  app = await launch();
  await app.start();
  app.show('/map');
  expect(app.back()).toBe(true);
  expect(device.replace).toHaveBeenCalledWith('/');
  app.show('/');
  expect(app.back()).toBe(false);

  app.link(LINK);
  app.show('/map');
  expect(app.back()).toBe(false);
  expect(app.start(LINK)).toBe(LINK);
});

it('주소의 매개변수, 입력하던 화면, 로그인하지 않은 화면은 적지 않는다', async () => {
  const app = await launch();
  await app.start(LINK);
  app.show('/map', false);
  for (const fn of device.app) fn('background');
  app.show(TRIP);
  for (const path of ['/trips/new', '/trips/trash', TRIP + '/edit', '/login', '/settings/car'])
    app.show(path);
  await app.leave();
  const [text] = Object.values(localStorage) as string[];
  expect(JSON.parse(text!).seen).toEqual({ path: TRIP });
  expect(text).not.toContain('secret-value');
});

it('로그아웃하면 기기와 메모리에서 지우고, 깨진 값은 읽지 않는다', async () => {
  let app = await launch();
  app.show('/map');
  await app.leave();
  act(() => app.forgetSeen());
  await vi.waitFor(() => expect(localStorage.length).toBe(0));
  expect(await app.start()).toBe('/');

  app.show('/map');
  await app.leave();
  const key = localStorage.key(0)!;
  for (const bad of [
    '{',
    JSON.stringify({ at: Date.now(), seen: { path: '/login' } }),
    JSON.stringify({ at: Date.now() + 60_000, seen: { path: '/map' } }),
  ]) {
    localStorage.setItem(key, bad);
    app = await launch();
    expect(await app.start()).toBe('/');
  }
});

it('여행 화면이 내려가면 그때 펼친 것이 남는다', async () => {
  const app = await launch();
  app.show(TRIP);
  let now = open;
  function Trip() {
    app.useTripSeen(TRIP.slice(7), () => now);
    return null;
  }
  const view = render(<Trip />);
  now = { ...open, poi: null, map: true };
  view.rerender(<Trip />);
  view.unmount();
  expect(app.start()).toBe(TRIP);
  expect(app.resumedTrip(TRIP.slice(7))).toEqual(now);
});
