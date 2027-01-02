import { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * 보던 화면 — Android가 뒤에 있는 앱이나 화면을 정리했다가 다시 만들 때 그 자리에서 연다.
 * 기기에는 화면 주소와 여행에서 펼친 것만 적는다. 주소의 매개변수와 지도 좌표는 적지 않는다
 * (`docs/architecture/user-location.md` §7). 로그아웃하거나 로그인이 끝나면 지운다.
 * 초대와 공유 화면은 주소에 토큰이 있어 메모리에만 둔다.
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
/** 로그인하지 않아도 여는 화면. 기기에는 적지 않는다. */
const LINK = /^\/(?:join|join-email|shared)\/[^/]+\/[^/]+$/;

const storage = async () => (await import('@react-native-async-storage/async-storage')).default;

let seen: Seen | null = null;
/** 지금 보고 있는 초대나 공유 화면, 또는 이어서 쓸 값이 있는 로그인·인증 화면. */
let link: string | null = null;
/** 열려 있는 여행이 저마다 펼친 것을 알려 준다. 여행 위에 다른 여행을 열 수 있다. */
const openTrips = new Map<string, () => TripSeen>();
/** 이번에 되살린 것. 그 화면이 한 번 쓰고 나면 비운다. */
let resumed: Seen | null = null;
/** 지도에서 보던 것. 좌표가 있으므로 메모리에만 둔다. */
let mapView: unknown;
/** 되살린 화면 아래에는 쌓인 화면이 없다. 거기서 뒤로 가면 홈으로 간다. */
let bottom = false;

/** 뒤로 갈 화면이 없을 때 부른다. 되살린 화면이라 앱을 나가지 않고 홈으로 가야 하면 참이다. */
export function leaveSeen() {
  const home = bottom && (link !== null || (seen !== null && seen.path !== '/'));
  bottom = false;
  if (!home) link = null;
  return home;
}

/** 앱이 뒤로 갈 때 기기에 적는다. */
export function saveSeen() {
  if (!seen) return;
  seen.trip = openTrips.get(seen.path)?.() ?? seen.trip;
  const text = JSON.stringify({ at: Date.now(), seen });
  void storage()
    .then((store) => store.setItem(KEY, text))
    .catch(() => {});
}

async function read(): Promise<Seen | null> {
  try {
    const store = await storage();
    const text = await store.getItem(KEY);
    if (!text) return null;
    // 읽는 즉시 지운다. 되살린 화면이 오류로 앱을 꺼도 다음에는 홈으로 연다.
    await store.removeItem(KEY);
    const saved = JSON.parse(text) as { at: number; seen: Seen };
    const age = Date.now() - saved.at;
    return age >= 0 && age < LIFE_MS && PAGE.test(saved.seen.path) ? saved.seen : null;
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
export function resumePath(opened: string): string | Promise<string> | null {
  if (!PLAIN.test(opened)) {
    bottom = false;
    return null;
  }
  if (link) {
    bottom = LINK.test(link);
    return link;
  }
  if (seen) return resume(seen);
  return Promise.race([
    read(),
    new Promise<null>((done) => {
      setTimeout(() => done(null), READ_MS);
    }),
  ]).then(resume);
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

/** 로그인과 상관없이 모든 화면에서 부른다. 그 화면을 떠나면 잊는다. 메일 인증의 일회용 값은 남기지 않는다. */
export function useSeenLink(
  path: string,
  params: { weatherPath?: string; date?: string; email?: string; dispatched?: string },
) {
  const query = ['/login', '/verify-email'].includes(path)
    ? (['weatherPath', 'date', 'email', 'dispatched'] as const)
        .flatMap((key) => (params[key] ? [key + '=' + encodeURIComponent(params[key])] : []))
        .join('&')
    : '';
  const now = LINK.test(path) ? path : query ? path + '?' + query : null;
  useEffect(() => {
    link = now;
  }, [now]);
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
