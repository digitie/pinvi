import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { AppState } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addSkyDays, SKY_COLORS, skyClockAt, skyDay, turnTo } from '@pinvi/domain';
import SkyPage from '../app/(app)/sky';
import { setHeadingOn, useHeading } from '../lib/heading';
import { skyHref } from '../lib/sky';
import { closeApp, history, openApp, pressBack, settleDialogs, shown, tap } from './backHarness';
import { dragMap, leaveAndReturn, mapView, turnMap } from './fakeMap';

const device = vi.hoisted(() => ({
  consents: vi.fn(),
  put: vi.fn(),
  permission: { granted: true },
  me: null as { lat: number; lon: number } | null,
  ask: vi.fn(),
  pickDay: vi.fn(),
  watch: vi.fn(),
  remove: vi.fn(),
  send: (_: object) => undefined as void,
}));
vi.mock('expo-router', async () => (await import('./backHarness')).expoRouter);
vi.mock('../components/VWorldMap', async () => import('./fakeMap'));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: localStorage }));
vi.mock('expo-location', () => ({
  watchHeadingAsync: device.watch,
  getForegroundPermissionsAsync: async () => device.permission,
  requestForegroundPermissionsAsync: device.ask,
}));
vi.mock('../lib/pickDay', () => ({ pickDay: device.pickDay }));
vi.mock('../lib/location', () => ({
  expoLocationAdapter: {
    getPermissionState: async () => 'granted',
    getCachedPosition: async () => device.me && { coord: device.me },
    getCurrentPosition: async () => {
      throw new Error('위치 없음');
    },
  },
}));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ status: 'authenticated', user: { user_id: 'me' } }),
}));
vi.mock('../lib/api', () => ({
  api: { user: { getConsents: device.consents, putConsents: device.put } },
  apiClient: {
    request: async () => ({ api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 }),
  },
}));
const granted = ['lbs_tos', 'location_collection'].map((kind) => ({
  consent_type: kind,
  withdrawn_at: null,
}));
const place = { lat: 37.6904, lon: 129.0337, name: '정동진' };
const pages = { index: () => <p>홈</p>, sky: SkyPage };
const open = async (more: object = {}) => {
  openApp(pages, ['/', skyHref({ ...place, date: '2027-01-16', ...more })]);
  await waitFor(() => expect(shown('해 방향')).toBe(true));
  // 지도 키를 받은 뒤에 지도와 그림이 나온다.
  await screen.findByTestId('sky-ring');
};
const clock = () => screen.getByTestId('sky-clock').textContent;
const turn = () => screen.queryByTestId('sky-turn')?.textContent ?? null;
const compass = () => screen.getByRole('switch', { name: '보는 방향' });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useHeading.setState({ on: false });
  device.me = null;
  device.permission = { granted: true };
  device.consents.mockResolvedValue(granted);
  device.ask.mockResolvedValue({ granted: true });
  device.watch.mockImplementation(async (callback: typeof device.send) => {
    device.send = callback;
    return { remove: device.remove };
  });
});
afterEach(closeApp);

it('서버와 같은 분으로 일출·일몰을 보이고, 도착 예정 시각부터 연다', async () => {
  await open({ arrival: '2027-01-15T22:20:00Z' });
  expect(clock()).toBe('07:20');
  expect(shown('일출 07:38')).toBe(true);
  expect(shown('일몰 17:29')).toBe(true);
  await tap('일출 07:38');
  expect(clock()).toBe('07:38');
  expect(shown('아침 황금 시간')).toBe(true);
  await tap(/^도착 예정 07:20, 일출 18분 전에 도착/);
  expect(clock()).toBe('07:20');
  expect(shown(/해 뜨기 18분 전/)).toBe(true);
});

it('도착 예정이 없으면 해 뜨는 때를 열고, 날짜를 옮기거나 지금으로 간다', async () => {
  await open();
  expect(clock()).toBe('07:38');
  expect(shown(/^도착 예정/)).toBe(false);
  await tap('다음 날');
  expect(shown(/1월 17일 \(일\)/)).toBe(true);
  await tap('전날');
  await tap('전날');
  expect(shown(/1월 15일 \(금\)/)).toBe(true);
  await tap('지금 시각으로');
  expect(clock()).toMatch(/^\d\d:\d\d$/);
});

it('한 해 범위는 꺼진 채 시작하고, 시간대는 펼쳐서 고른다', async () => {
  await open();
  expect(shown(/노란 띠/)).toBe(false);
  await tap('한 해 범위');
  expect(shown(/노란 띠/)).toBe(true);
  await tap('시간대 모두 보기');
  await tap(/^남중, /);
  expect(shown('낮')).toBe(true);
  await tap('시간대 접기');
  expect(screen.queryByTestId('sky-parts')).toBeNull();
  await tap('한 해 범위');
  expect(shown(/노란 띠/)).toBe(false);
});

it('달은 모양과 거리, 다음 보름을 보이고 뜨지 않는 날은 없음이라고 한다', async () => {
  await open();
  await tap('달');
  expect(shown('달 방향')).toBe(true);
  const facts = screen.getByTestId('moon-facts').textContent;
  expect(facts).toMatch(/밝은 면\d+%/);
  expect(facts).toMatch(/거리3\d\d,\d\d\dkm|거리40\d,\d\d\dkm/);
  expect(facts).toContain('다음 보름1월 22일');
  expect(shown('한 해 범위')).toBe(false);
  let missing = false;
  for (let i = 0; i < 31 && !missing; i += 1) {
    await tap('다음 날');
    missing = shown(/^(월출|월몰) 없음$/);
  }
  expect(missing).toBe(true);
  expect(shown(/이날은 달이 (뜨지|지지) 않습니다/)).toBe(true);
}, 30_000);

it('보는 방향을 켜면 해까지 돌릴 각도를 알리고, 뒤로 가면 센서를 끈다', async () => {
  await open();
  await waitFor(() => expect(screen.getByTestId('map')).toBeTruthy());
  await dragMap([place.lon, place.lat], 14);
  expect(device.watch).not.toHaveBeenCalled();
  await tap('보는 방향');
  await waitFor(() => expect(device.watch).toHaveBeenCalledTimes(1));
  // 뜨는 쪽은 방위 116°쯤이다.
  await act(async () => device.send({ trueHeading: 84, magHeading: 92, accuracy: 3 }));
  expect(turn()).toMatch(/^해까지 오른쪽으로 3\d°이 장소에 섰을 때 기준입니다\.$/);
  await act(async () => device.send({ trueHeading: 116, magHeading: 124, accuracy: 3 }));
  expect(turn()).toMatch(/^해가 정면입니다/);
  // 위치를 몰라 자북만 오면 편각(서쪽 9°쯤)을 더한다.
  await act(async () => device.send({ trueHeading: -1, magHeading: 100, accuracy: 3 }));
  expect(useHeading.getState().angle).toBe(91);
  await pressBack();
  expect(history()).toEqual(['/']);
  expect(device.remove).toHaveBeenCalledTimes(1);
});

it('내 위치가 그림 안에 보이면 그 점에 그리고, 멀어지면 장소 기준이라고 적는다', async () => {
  device.me = { lat: place.lat, lon: place.lon + 0.002 };
  await open();
  await dragMap([place.lon, place.lat], 14);
  await tap('보는 방향');
  await waitFor(() => expect(device.watch).toHaveBeenCalled());
  await act(async () => device.send({ trueHeading: 84, magHeading: 92, accuracy: 3 }));
  const fan = () =>
    screen.getByTestId('sky-ring').querySelectorAll(`[fill="${SKY_COLORS.heading}"]`).length;
  await waitFor(() => expect(turn()).toMatch(/^해까지 오른쪽으로 3\d°$/));
  // 부채꼴과 내 위치 점
  expect(fan()).toBe(2);
  // 확대하면 점이 동그라미 밖으로 나간다.
  await dragMap([place.lon, place.lat], 18);
  expect(turn()).toMatch(/이 장소에 섰을 때 기준입니다\.$/);
  expect(fan()).toBe(1);
});

it('2°보다 적은 떨림에는 그대로 있고, 천천히 돌아도 0°를 넘어 따라간다', async () => {
  await open();
  await tap('보는 방향');
  await waitFor(() => expect(device.watch).toHaveBeenCalled());
  const around = (heading: number) => (heading + 720) % 360;
  const send = (heading: number) =>
    device.send({ trueHeading: around(heading), magHeading: 0, accuracy: 3 });
  const angle = () => useHeading.getState().angle!;
  await act(async () => {
    send(0);
    for (const heading of [1.4, -1.6, 0.9, -1.9]) {
      send(heading);
      expect(angle()).toBe(0);
    }
    const seen = new Set<number>();
    for (const way of [1, -1])
      for (let i = 0; i <= 3700; i += 1) {
        const heading = way * i * 0.1;
        send(heading);
        seen.add(angle());
        expect(Math.abs(turnTo(angle(), around(heading)))).toBeLessThan(2);
      }
    expect(seen.size).toBeGreaterThan(150);
  });
});

it('앱이 뒤로 가면 센서를 끄고 돌아오면 다시 켠다', async () => {
  const states: ((state: string) => void)[] = [];
  vi.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, run: never) => {
    states.push(run);
    return { remove: () => undefined };
  }) as never);
  await open();
  await dragMap([place.lon, place.lat], 14);
  await tap('보는 방향');
  await waitFor(() => expect(device.watch).toHaveBeenCalledTimes(1));
  await act(async () => states.forEach((run) => run('background')));
  expect(device.remove).toHaveBeenCalledTimes(1);
  await act(async () => states.forEach((run) => run('active')));
  await waitFor(() => expect(device.watch).toHaveBeenCalledTimes(2));
});

it('나침반에 위치 권한이 드는 기기에서 권한이 없으면 켜지 않고 까닭을 알린다', async () => {
  device.consents.mockResolvedValue([]);
  device.permission = { granted: false };
  device.ask.mockResolvedValue({ granted: false });
  await open();
  await dragMap([place.lon, place.lat], 14);
  await tap('보는 방향');
  await waitFor(() => expect(shown(/위치 권한이 있어야 나침반/)).toBe(true));
  expect(shown('위치정보 이용 동의')).toBe(false);
  expect(device.put).not.toHaveBeenCalled();
  expect(compass().getAttribute('aria-checked')).toBe('false');
  expect(device.watch).not.toHaveBeenCalled();
});

it('켜 둔 값으로 들어와도 권한이 없으면 묻지 않는다', async () => {
  act(() => setHeadingOn(true));
  device.permission = { granted: false };
  await open();
  await dragMap([place.lon, place.lat], 14);
  expect(device.ask).not.toHaveBeenCalled();
  expect(compass().getAttribute('aria-checked')).toBe('false');
});

it('센서 값이 오지 않으면 까닭을 알리고, 값이 오면 지운다', async () => {
  await open();
  await dragMap([place.lon, place.lat], 14);
  await tap('보는 방향');
  await waitFor(() => expect(device.watch).toHaveBeenCalled());
  await waitFor(() => expect(turn()).toMatch(/방향 센서가 없는 기기/), { timeout: 4_000 });
  // 지도 위와 아래 창에 두 번 적지 않는다.
  expect(screen.getAllByText(/방향 센서가 없는 기기/)).toHaveLength(1);
  await act(async () => device.send({ trueHeading: 10, magHeading: 18, accuracy: 1 }));
  expect(turn()).toMatch(/8자로/);
  await act(async () => device.send({ trueHeading: 10, magHeading: 18, accuracy: 3 }));
  expect(turn()).not.toMatch(/센서|8자/);
}, 10_000);

it('지도를 돌리면 그림도 돌리고, 옮긴 지도는 장소로 되돌린다', async () => {
  await open();
  await dragMap([place.lon, place.lat], 14);
  const rise = () => {
    const pill = screen
      .getByTestId('sky-ring')
      .querySelector<HTMLElement>('[style*="border-color"]');
    return pill ? parseFloat(pill.style.left) : 0;
  };
  const before = rise();
  await turnMap(180);
  expect(rise()).toBeLessThan(before);
  await dragMap([place.lon + 0.1, place.lat], 14);
  await tap('장소로 돌아가기');
  expect(mapView().center).toEqual([place.lon, place.lat]);
  expect(shown('장소로 돌아가기')).toBe(false);
});

it('시각 막대로 고르면 막대만 읽고, 단추로 고르면 바뀐 시각을 읽는다', async () => {
  await open();
  const live = () => screen.getByTestId('sky-clock').parentElement!.getAttribute('aria-live');
  expect(live()).toBe('polite');
  const bar = screen.getByTestId('sky-time');
  vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue({ width: 1440, left: 0 } as DOMRect);
  fireEvent.mouseDown(bar, { clientX: 10, clientY: 0, pageX: 10 });
  fireEvent.mouseUp(bar);
  expect(clock()).not.toBe('07:38');
  expect(live()).not.toBe('polite');
  await tap('남중 12:33');
  expect(live()).toBe('polite');
});

it('그날 지지 않는 달은 다음 날 지는 쪽을 그림에 적는다', async () => {
  let date = '2027-01-01';
  while (!skyDay('moon', date, place.lat, place.lon).nextDaySet) date = addSkyDays(date, 1);
  await open({ date });
  await tap('달');
  const at = skyClockAt(skyDay('moon', date, place.lat, place.lon).nextDaySet!.at);
  expect(screen.getByTestId('sky-ring').textContent).toContain('월몰 다음 날 ' + at);
  expect(shown(new RegExp(`이날 뜬 달은 다음 날 ${at}에 집니다`))).toBe(true);
});

it('날짜는 2099년까지 고른다', async () => {
  await open({ date: '2099-12-31' });
  const next = screen.getByRole('button', { name: '다음 날' });
  expect(next.getAttribute('aria-disabled')).toBe('true');
  device.pickDay.mockResolvedValueOnce('2100-01-01');
  await tap(/^날짜 고르기/);
  expect(shown('2000년부터 2099년까지 고를 수 있습니다.')).toBe(true);
  expect(shown(/2099년 12월 31일/)).toBe(true);
});

it('위치를 알 수 없는 주소는 안내하고 돌아간다', async () => {
  openApp(pages, ['/', '/sky?lat=x&lon=1']);
  expect(shown(/장소의 위치를 알 수 없어/)).toBe(true);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '뒤로' })));
  expect(history()).toEqual(['/']);
});

it('지도 정보와 지도 종류는 뒤로 가기로 먼저 닫고, X는 펼친 채로도 화면을 나간다', async () => {
  await open();
  await dragMap([place.lon, place.lat], 14);
  await tap('지도 종류');
  expect(shown('지도 종류 닫기')).toBe(true);
  await pressBack();
  expect(shown('지도 종류 닫기')).toBe(false);
  await tap(/지도 정보/);
  expect(shown(/공간정보 오픈플랫폼/)).toBe(true);
  await pressBack();
  expect(shown(/공간정보 오픈플랫폼/)).toBe(false);
  expect(history()).toHaveLength(2);
  await tap(/지도 정보/);
  await tap('해·달 방향 닫기');
  expect(history()).toEqual(['/']);
});

it('달, 한 해 범위, 시간대, 돌린 지도에서도 뒤로 가기 한 번에 나간다', async () => {
  await open();
  await tap('한 해 범위');
  await tap('시간대 모두 보기');
  await dragMap([place.lon + 0.1, place.lat], 12);
  await turnMap(90);
  await tap('장소로 돌아가기');
  await tap('달');
  await tap('다음 날');
  await leaveAndReturn();
  expect(shown('달 방향')).toBe(true);
  expect(shown('1월 17일 (일)')).toBe(true);
  await pressBack();
  expect(history()).toEqual(['/']);
});

it('날짜 창을 고르지 않고 닫으면 날짜가 그대로이고, 고르면 바뀐다', async () => {
  await open();
  device.pickDay.mockResolvedValueOnce(null);
  await tap(/^날짜 고르기/);
  expect(shown('1월 16일 (토)')).toBe(true);
  device.pickDay.mockResolvedValueOnce('2027-06-21');
  await tap(/^날짜 고르기/);
  expect(shown('6월 21일 (월)')).toBe(true);
  device.pickDay.mockRejectedValueOnce(new Error('창 없음'));
  await tap(/^날짜 고르기/);
  expect(shown(/날짜 선택을 열지 못했습니다/)).toBe(true);
  await pressBack();
  expect(history()).toEqual(['/']);
});

it('권한 안내는 뒤로 가기로 그 창만 닫는다', async () => {
  device.permission = { granted: false };
  device.ask.mockResolvedValue({ granted: false });
  await open();
  await tap('보는 방향');
  await waitFor(() => expect(shown(/위치 권한이 있어야/)).toBe(true));
  settleDialogs();
  await pressBack();
  expect(shown(/위치 권한이 있어야/)).toBe(false);
  expect(history()).toHaveLength(2);
  await pressBack();
  expect(history()).toEqual(['/']);
});

it('앞 화면 없이 열었으면 X는 지도 탭으로 간다', async () => {
  openApp({ ...pages, map: () => <p>지도 탭</p> }, [skyHref(place)]);
  await tap('해·달 방향 닫기');
  expect(history()).toEqual(['/map']);
});

it('손잡이와 머리글을 아래로 밀면 나가고, 조금 밀면 남는다', async () => {
  await open();
  const swipe = async (by: number) => {
    const target = screen.getByText('해 방향');
    const at = (y: number) => {
      const touch = { identifier: 0, target, pageX: 50, pageY: y, clientX: 50, clientY: y };
      return { touches: [touch], changedTouches: [touch], targetTouches: [touch] };
    };
    await act(async () => {
      fireEvent.touchStart(target, at(300));
      for (let i = 1; i <= 4; i += 1) {
        // 빠르기가 아니라 거리로 본다.
        await new Promise((resolve) => setTimeout(resolve, 60));
        fireEvent.touchMove(target, at(300 + (by * i) / 4));
      }
      await new Promise((resolve) => setTimeout(resolve, 60));
      fireEvent.touchEnd(target, { ...at(300 + by), touches: [], targetTouches: [] });
    });
  };
  await swipe(30);
  expect(history()).toHaveLength(2);
  await swipe(140);
  expect(history()).toEqual(['/']);
});
