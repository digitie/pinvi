import { useEffect, useRef, useState } from 'react';
import { friendlyErrorText, hasLocationConsent, locationConsentItems } from '@pinvi/domain';
import { Alert } from './alert';
import { quietLocation, useHeadingOn, useHeadingWatch, setHeadingOn } from './heading';
import type { Coord } from '@pinvi/schemas';

const ready = async () => {
  const [{ api }, Location] = await Promise.all([import('./api'), import('expo-location')]);
  const [consents, permission] = await Promise.all([
    api.user.getConsents(),
    Location.getForegroundPermissionsAsync(),
  ]);
  return { consent: hasLocationConsent(consents), permission: permission.granted };
};

/** 지도 탭의 "현재 위치로"와 같은 물음이다. */
const askConsent = () =>
  new Promise<boolean>((resolve) =>
    Alert.alert(
      '위치정보 이용 동의',
      '보는 방향을 읽으려면 위치기반서비스 이용약관과 개인위치정보 수집·이용(모두 필수)에 동의해야 합니다.',
      [
        { text: '취소', style: 'cancel', onPress: () => resolve(false) },
        { text: '동의하고 사용', onPress: () => resolve(true) },
      ],
      { onDismiss: () => resolve(false) },
    ),
  );

/**
 * 해·달 화면의 보는 방향. Android는 위치 권한이 있어야 나침반 값을 준다.
 * 켜 둔 값으로 들어왔을 때에는 아무것도 묻지 않고, 사람이 켤 때에만 동의와 권한을 묻는다.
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
    const restore = async () => {
      const state = await ready().catch(() => null);
      // 확인하지 못하면 꺼진 것으로 보인다. 누르면 다시 확인하고 까닭을 알린다.
      const ok = !!state?.consent && state.permission;
      if (ended) return;
      setAllowed(ok);
    };
    void restore();
    return () => {
      ended = true;
    };
  }, [on, allowed]);

  async function allow() {
    const [state, { api }] = await Promise.all([ready(), import('./api')]);
    if (!state.consent) {
      if (!mounted.current || !(await askConsent())) return false;
      await api.user.putConsents(locationConsentItems());
    }
    if (state.permission) return true;
    const Location = await import('expo-location');
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted && mounted.current)
      Alert.alert(
        '보는 방향을 켜지 못했습니다',
        '위치 권한이 있어야 방향을 읽을 수 있습니다. 휴대폰 설정에서 허용해 주세요.',
      );
    return granted;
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
