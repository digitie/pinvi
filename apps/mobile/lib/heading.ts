import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { hasLocationConsent, magneticDeclination, turnTo } from '@pinvi/domain';
import type { UserLocation } from '@pinvi/hooks';
import type { Coord } from '@pinvi/schemas';
import type { Facing } from './facingSensor';

type Heading = {
  /** 사람이 켰는가. 기기에 남는다. 처음에는 꺼져 있다. */
  on: boolean;
  /** 화면 위쪽이 향한 방위(진북 0°, 시계 방향). 아직 모르면 null. */
  angle: number | null;
  /** 나침반이 정확하지 않다고 알렸는가. */
  low: boolean;
  /** 켠 뒤 한동안 센서 값이 오지 않았는가. */
  silent: boolean;
};
const KEY = 'pinvi.map.heading.v1';
const QUIET_MS = 3_000;
/** 센서를 막 켠 때의 정확도 값은 아직 재지 않은 값이라 보지 않는다. */
const SETTLE_MS = 1_500;
/** 이보다 적게 돌면 떨림으로 보고 그림을 그대로 둔다. */
const STEADY = 2;
const NONE = { angle: null, low: false, silent: false };

export const useHeading = create<Heading>(() => ({ on: false, ...NONE }));

let loaded: Promise<void> | undefined;
let changed = false;
function load() {
  loaded ??= (async () => {
    try {
      const { asyncStorageAdapter } = await import('./storage');
      const saved = await asyncStorageAdapter.getItem(KEY);
      if (!changed) useHeading.setState({ on: saved === 'on' });
    } catch {
      /* 저장소를 읽을 수 없으면 꺼진 채로 둔다. */
    }
  })();
}

export function setHeadingOn(on: boolean) {
  changed = true;
  useHeading.setState({ on });
  void (async () => {
    try {
      const { asyncStorageAdapter } = await import('./storage');
      await asyncStorageAdapter.setItem(KEY, on ? 'on' : 'off');
    } catch {
      console.warn('보는 방향 설정을 기기에 저장하지 못했습니다.');
    }
  })();
}

/** 저장해 둔 값을 읽어 온 뒤의 켜짐 여부. */
export function useHeadingOn() {
  useEffect(load, []);
  return useHeading((state) => state.on);
}

// 여러 화면이 켜도 센서는 여기서 한 번만 켠다.
let users = 0;
let place: Coord = { lon: 127.8, lat: 36.5 };
let stop: (() => void) | null = null;
let appState: { remove: () => void } | null = null;

function start() {
  let ended = false;
  let subscription: { remove: () => void } | undefined;
  const startedAt = Date.now();
  const silent = () => {
    if (!ended) useHeading.setState({ silent: true });
  };
  const quiet = setTimeout(silent, QUIET_MS);
  const read = ({ north, magnetic, accuracy }: Facing) => {
    if (ended) return;
    clearTimeout(quiet);
    // 자북 값만 오면 그 자리의 편각을 더해 진북으로 바꾼다.
    const heading = north ?? magnetic + magneticDeclination(place.lat, place.lon, new Date());
    // 마지막으로 보인 값과 견주므로 천천히 돌아도 뒤처지지 않는다.
    const { angle: shown } = useHeading.getState();
    const steady = shown !== null && Math.abs(turnTo(shown, heading)) < STEADY;
    useHeading.setState({
      angle: steady ? shown : (Math.round(heading) + 360) % 360,
      low: accuracy <= 1 && Date.now() - startedAt > SETTLE_MS,
      silent: false,
    });
  };
  import('./facingSensor')
    .then(({ watchFacing }) => (ended ? undefined : watchFacing(read)))
    .then((next) => {
      if (ended) next?.remove();
      else subscription = next;
    })
    .catch(silent);
  return () => {
    ended = true;
    clearTimeout(quiet);
    subscription?.remove();
    useHeading.setState(NONE);
  };
}

/** 쓰는 화면이 있고 앱이 앞에 있을 때만 센서를 켠다. */
function sync(state = AppState.currentState) {
  const wanted = users > 0 && state !== 'background' && state !== 'inactive';
  if (wanted) stop ??= start();
  else {
    stop?.();
    stop = null;
  }
}

/** `active`인 동안 나침반을 읽는다. 화면이 사라지거나 앱이 뒤로 가면 끈다. */
export function useHeadingWatch(active: boolean, at: Coord | null) {
  useEffect(() => {
    if (at) place = at;
  }, [at]);
  useEffect(() => {
    if (!active) return;
    users += 1;
    appState ??= AppState.addEventListener('change', (next) => sync(next));
    sync();
    return () => {
      users -= 1;
      if (users === 0) {
        appState?.remove();
        appState = null;
      }
      sync();
    };
  }, [active]);
}

/** 지도에 보는 방향을 그릴 자리. 꺼져 있거나 내 위치를 모르면 null. */
export function useHeadingAt(location: Coord | null): [number, number] | null {
  const on = useHeadingOn();
  return on && location ? [location.lon, location.lat] : null;
}

/** 켜 둔 채 지도에 다시 왔을 때의 내 위치. 동의와 권한이 이미 있을 때만 읽고 아무것도 묻지 않는다. */
export async function quietLocation(): Promise<UserLocation | null> {
  const { api } = await import('./api');
  const consents = await api.user.getConsents();
  if (!hasLocationConsent(consents)) return null;
  const { expoLocationAdapter: adapter } = await import('./location');
  if ((await adapter.getPermissionState?.()) !== 'granted') return null;
  return (
    (await adapter.getCachedPosition?.(300_000)) ??
    (await adapter.getCurrentPosition({ high_accuracy: false }))
  );
}

/**
 * 지도의 보는 방향. 내 위치 점이 있어야 그리므로, 점이 없을 때 켜면 `locate`로 위치부터 찾는다.
 * `locate`는 "현재 위치로" 단추와 같은 동의·권한 순서를 따르고 위치를 찾았는지 돌려준다. 못 찾으면 켠 값을 남기지 않는다.
 */
export function useMapHeading(
  dot: { coord: Coord } | null,
  locate: () => Promise<boolean>,
  onFound: (location: UserLocation) => void,
  enabled = true,
) {
  const location = dot?.coord ?? null;
  const on = useHeadingOn() && enabled;
  const active = on && !!location;
  useHeadingWatch(active, location);
  const missing = on && !location;
  useEffect(() => {
    if (!missing) return;
    let ended = false;
    quietLocation()
      .then((found) => {
        if (found && !ended) onFound(found);
      })
      .catch(() => undefined);
    return () => {
      ended = true;
    };
  }, [missing, onFound]);
  async function toggle() {
    if (active) setHeadingOn(false);
    else if (location || (await locate())) setHeadingOn(true);
  }
  return { active, toggle, at: useHeadingAt(location) };
}
