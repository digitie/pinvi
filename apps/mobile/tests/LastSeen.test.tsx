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
  Platform: { OS: 'android' },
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
    visit(path: string, params = {}) {
      renderHook(() => seen.useSeenLink(path, params)).unmount();
    },
    async leave() {
      for (const fn of device.app) fn('background');
      await vi.waitFor(() => expect(localStorage.length).toBe(1));
    },
    // 나중에 등록한 것부터 부른다.
    back: () => [...device.back].reverse().some((fn) => fn()),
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
  // 읽는 즉시 지운다.
  expect(localStorage.length).toBe(0);
  expect(app.resumedTrip(TRIP.slice(7))).toEqual(open);
  expect(app.resumedTrip('other')).toBeUndefined();
  // 한 번 쓰고 나면, 나갔다 다시 들어온 여행은 처음부터 연다.
  renderHook(() => app.useResumeDone());
  expect(app.resumedTrip(TRIP.slice(7))).toBeUndefined();

  vi.setSystemTime(Date.now() + 31 * 60_000);
  app = await launch();
  expect(await app.start()).toBe('/');
});

it('화면만 새로 만들어지면 기다리지 않고 보던 화면을 연다. 새로 누른 링크는 전에 연 것이어도 먼저다', async () => {
  const app = await launch();
  expect(app.start(LINK)).toBe(LINK);
  app.show('/trips/22222222-2222-4222-8222-222222222222');
  app.show('/map');
  // 이미 연 링크는 `withLatestLink`가 지우고 평범한 주소를 준다.
  expect(app.start()).toBe('/map');
  expect(app.resumedAt('/map')).toBe(true);
  expect(app.link(LINK)).toBe(LINK);
  for (const link of [LINK, 'pinvi://files']) expect(app.start(link)).toBe(link);
  // 브라우저에서 돌아온 값도 이어서 마치는 화면이 받는다.
  expect(app.start('pinvi://oauth?code=new')).toBe('/login');
  expect(app.start('pinvi://car?connect=new')).toBe('/settings/car?connect=new');
});

it('초대와 공유 화면은 화면이 새로 만들어져도 그대로 열고, 기기에는 적지 않는다', async () => {
  for (const path of [
    '/join/trip/secret-1',
    '/join-email/trip/secret-2',
    '/shared/trip/secret-3',
  ]) {
    const app = await launch();
    await app.start('pinvi:/' + path);
    app.show('/map');
    app.visit(path);
    expect(app.start()).toBe(path);
    // 아래에 쌓인 화면이 없으므로 뒤로 가면 홈이다.
    expect(app.back()).toBe(true);
    expect(device.replace).toHaveBeenLastCalledWith('/');
    await app.leave();
    expect(JSON.stringify(localStorage)).not.toContain('secret');
    app.visit('/map');
    expect(app.start()).toBe('/map');
    // 링크로 열었다가 뒤로 가서 앱을 나갔으면 다음에 열지 않는다.
    app.start('pinvi:/' + path);
    app.visit(path);
    expect(app.back()).toBe(false);
    expect(app.start()).toBe('/map');
  }
});

it('로그인하거나 메일을 확인하는 화면도 이어 가되, 한 번 쓰는 값은 남기지 않는다', async () => {
  const app = await launch();
  const weather = { weatherPath: '/trips/a/weather/1', date: '2027-01-02' };
  app.visit('/login', weather);
  expect(app.start()).toBe('/login?weatherPath=%2Ftrips%2Fa%2Fweather%2F1&date=2027-01-02');
  expect(app.back()).toBe(false);
  const mail = { email: 'guest@example.com', token: 'secret-value' };
  app.visit('/verify-email', mail);
  expect(app.start()).toBe('/verify-email?email=guest%40example.com');
  app.visit('/login');
  expect(await app.start()).toBe('/');
});

it('여행 위에 다른 여행을 열었다 닫아도 펼친 것이 섞이거나 사라지지 않는다', async () => {
  const app = await launch();
  const saved = () => JSON.parse(localStorage.getItem(localStorage.key(0)!)!).seen;
  const first = renderHook(() => app.useTripSeen('a', () => open));
  // 위에 연 여행이 아직 읽는 중이다.
  app.show('/trips/b');
  await app.leave();
  expect(saved()).toEqual({ path: '/trips/b' });
  renderHook(() => app.useTripSeen('b', () => ({ ...open, day: 9 }))).unmount();
  app.show('/trips/a');
  await app.leave();
  await vi.waitFor(() => expect(saved()).toEqual({ path: '/trips/a', trip: open }));
  first.unmount();
});

it('되살린 화면에서 뒤로 가면 홈이고, 링크로 연 화면에서는 앱을 나간다', async () => {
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
  app.keepMapView({ camera: '보던 곳' });
  await app.start();
  expect(app.resumedMapView()).toEqual({ camera: '보던 곳' });
  await app.leave();
  act(() => app.forgetSeen());
  // 로그아웃하면서 내려가는 지도도 적지 않는다.
  app.keepMapView({ camera: '보던 곳' });
  app.show('/map');
  await app.start();
  expect(app.resumedMapView()).toBeUndefined();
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
