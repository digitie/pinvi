import { router } from 'expo-router';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { AppState, BackHandler, Platform } from 'react-native';

/**
 * 보던 화면 — Android가 뒤에 있는 앱이나 화면을 정리했다가 다시 만들 때 그 자리에서 연다.
 * 기기에는 화면 주소와 여행에서 펼친 것만 적는다. 주소의 매개변수와 지도 좌표는 적지 않는다
 * (`docs/architecture/user-location.md` §7). 로그아웃하거나 로그인이 끝나면 지운다.
 */
export type TripSeen = {
  tab: string;
  day: number | null;
  map: boolean;
  poi: string | null;
  /** 일정 목록을 내린 길이. */
  y: number;
};
type Seen = { path: string; trip?: TripSeen };

// 모양을 바꾸면 번호를 올린다. 앱을 업데이트한 직후에 옛 모양을 읽지 않는다.
const KEY = 'pinvi.last_seen.v1';
const LIFE_MS = 30 * 60_000;
/** 기기 저장소가 늦어도 시작 화면에서 기다리는 최대 시간. */
const READ_MS = 1_000;
/** 따로 열 수 있는 화면만 적는다. 입력하던 화면은 그 앞 화면으로 돌아온다. */
const PAGE = /^\/(?:map|files|sky|notice-plans|settings|trips(?:\/(?!new$|trash$)[^/]+)?)?$/;
const PLAIN = /^(?:pinvi:)?\/*$/i;

const storage = async () => (await import('@react-native-async-storage/async-storage')).default;

let seen: Seen | null = null;
/** 열려 있는 여행이 저마다 펼친 것을 알려 준다. 여행 위에 다른 여행을 열 수 있다. */
const openTrips = new Map<string, () => TripSeen>();
/** 이번에 되살린 것. 그 화면이 한 번 쓰고 나면 비운다. */
let resumed: Seen | null = null;
/** 지도에서 보던 것. 좌표가 있으므로 메모리에만 둔다. */
let mapView: unknown;
/** 되살린 화면 아래에는 쌓인 화면이 없다. 거기서 뒤로 가면 홈으로 간다. */
let bottom = false;
/** 이미 연 링크. 화면만 새로 만들어지면 Android가 앱을 켠 링크를 또 준다. */
const taken = new Set<string>();

// 가장 먼저 등록해 가장 나중에 불린다. 아무도 뒤로 가기를 받지 않아 앱을 나갈 때다.
if (Platform.OS === 'android')
  BackHandler.addEventListener('hardwareBackPress', () => {
    if (bottom && seen && seen.path !== '/') {
      bottom = false;
      router.replace('/');
      return true;
    }
    taken.clear();
    return false;
  });

AppState.addEventListener('change', (state) => {
  if (state !== 'background' || !seen) return;
  seen.trip = openTrips.get(seen.path)?.() ?? seen.trip;
  const text = JSON.stringify({ at: Date.now(), seen });
  void storage()
    .then((store) => store.setItem(KEY, text))
    .catch(() => {});
});

async function read(): Promise<Seen | null> {
  try {
    const saved = JSON.parse((await (await storage()).getItem(KEY)) ?? 'null') as {
      at: number;
      seen: Seen;
    } | null;
    const age = Date.now() - (saved?.at ?? NaN);
    return saved && age >= 0 && age < LIFE_MS && PAGE.test(saved.seen.path) ? saved.seen : null;
  } catch {
    return null;
  }
}

function resume(last: Seen | null): string {
  if (!last) return '/';
  seen = resumed = last;
  bottom = last.path !== '/';
  return last.path;
}

/** 앱이나 화면이 새로 시작할 때 열 주소. 링크로 열었으면 `null`이고 링크가 먼저다. */
export function resumePath(link: string): string | Promise<string> | null {
  const plain = PLAIN.test(link);
  if (!plain && (!taken.has(link) || !seen)) {
    taken.add(link);
    bottom = false;
    return null;
  }
  if (seen) return resume(seen);
  return Promise.race([
    read(),
    new Promise<null>((done) => {
      setTimeout(() => done(null), READ_MS);
    }),
  ]).then(resume);
}

/** 쓰는 중에 받은 링크를 기억한다. */
export function takeLink(link: string) {
  taken.add(link);
}

/** 로그아웃하거나 로그인이 끝나면 앞 사람이 보던 자리를 지운다. */
export function forgetSeen() {
  seen = resumed = null;
  openTrips.clear();
  mapView = undefined;
  bottom = false;
  void storage()
    .then((store) => store.removeItem(KEY))
    .catch(() => {});
}

/** 로그인한 화면이 바뀔 때마다 적는다. */
export function useSeenPath(path: string, signedIn: boolean) {
  useEffect(() => {
    if (!signedIn || !PAGE.test(path) || seen?.path === path) return;
    seen = { path };
    resumed = null;
  }, [path, signedIn]);
}

/** `path`를 이번에 되살렸는가. 그리는 중에 읽고, 다시 들어올 때는 거짓이 되게 화면이 뜬 뒤 비운다. */
export const resumedAt = (path: string) => resumed?.path === path;
export function useResumeDone() {
  useEffect(() => {
    resumed = null;
  }, []);
}

/** 로그아웃하면서 내려가는 지도는 적지 않는다. */
export function keepMapView(view: unknown) {
  if (seen) mapView = view;
}
export const resumedMapView = <T>() => (resumedAt('/map') ? (mapView as T | undefined) : undefined);

export const tripPath = (tripId: string) => `/trips/${tripId}`;
export const resumedTrip = (tripId: string) =>
  resumedAt(tripPath(tripId)) ? resumed?.trip : undefined;

/** 여행에서 펼친 것을 뒤로 가거나 화면이 내려갈 때 적는다. */
export function useTripSeen(tripId: string, value: () => TripSeen) {
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
  });
  useEffect(() => {
    const path = tripPath(tripId);
    const current = () => latest.current();
    openTrips.set(path, current);
    return () => {
      if (openTrips.get(path) !== current) return;
      openTrips.delete(path);
      if (seen?.path === path) seen.trip = current();
    };
  }, [tripId]);
}
