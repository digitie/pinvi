import { useEffect, useRef, useState } from 'react';
import { friendlyErrorText } from '@pinvi/domain';
import { Alert } from './alert';
import { quietLocation, useHeadingOn, useHeadingWatch, setHeadingOn } from './heading';
import type { Coord } from '@pinvi/schemas';

/**
 * 해·달 화면의 보는 방향. 방향은 장소에 그리므로 위치정보 동의를 묻지 않는다. 내 위치를 이미 읽어도 되면 그 점에 그린다.
 * 나침반에 권한이 드는 기기에서도 켜 둔 값으로 들어왔을 때에는 묻지 않고, 사람이 켤 때에만 묻는다.
 */
export function useSkyHeading(
  focused: boolean,
  place: Coord,
  onLocation: (location: Coord | null) => void,
) {
  const on = useHeadingOn();
  const [allowed, setAllowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  const active = on && allowed;
  useHeadingWatch(active && focused, place);
  // 장소 가까이 있으면 내 위치에 그린다. 이미 허락한 위치만 읽고 새로 묻지 않는다.
  useEffect(() => {
    if (!active || !focused) return;
    let ended = false;
    quietLocation()
      .then((found) => {
        if (!ended) onLocation(found?.coord ?? null);
      })
      .catch(() => undefined);
    return () => {
      ended = true;
      onLocation(null);
    };
  }, [active, focused, onLocation]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!on || allowed) return;
    let ended = false;
    import('./facingSensor')
      .then(({ canWatchFacing }) => canWatchFacing(false))
      .then((can) => {
        if (!ended) setAllowed(can);
      })
      .catch(() => {
        // 확인하지 못하면 꺼진 것으로 보인다. 누르면 다시 확인하고 까닭을 알린다.
        if (!ended) setAllowed(false);
      });
    return () => {
      ended = true;
    };
  }, [on, allowed]);

  async function allow() {
    const { canWatchFacing } = await import('./facingSensor');
    const can = await canWatchFacing(true);
    if (!can && mounted.current)
      Alert.alert(
        '보는 방향을 켜지 못했습니다',
        '이 기기는 위치 권한이 있어야 나침반 값을 줍니다. 휴대폰 설정에서 허용해 주세요.',
      );
    return can;
  }
  async function toggle() {
    if (busy) return;
    if (active) {
      setHeadingOn(false);
      return;
    }
    setBusy(true);
    try {
      if (!(await allow()) || !mounted.current) return;
      setAllowed(true);
      setHeadingOn(true);
    } catch (error) {
      if (mounted.current) Alert.alert('보는 방향을 켜지 못했습니다', friendlyErrorText(error));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return { active, busy, toggle };
}
