import {
  mapControlClass,
  mapControl,
  mapHeadingBottom,
  mapIconSize,
  mapLocationPosition,
} from './mapControl';
import { hasLocationConsent } from '@pinvi/domain';
import { LocateFixed } from 'lucide-react-native';
import { type RefObject, useCallback, useMemo, useState } from 'react';
import { Pressable, ActivityIndicator, View } from 'react-native';
import type { UserLocation } from '@pinvi/hooks';
import { Alert } from '../lib/alert';
import type { MapCamera } from '../lib/cameraBbox';
import type { MapView } from '../lib/useMapTrail';
import { usePalette } from '../lib/theme';
import type { VWorldMapHandle } from './VWorldMap';
import { HeadingControl } from './HeadingControl';
import { MapUtilities } from './MapUtilities';
import { useMapHeading } from '../lib/heading';
import type { Coord } from '@pinvi/schemas';

export function TripMapButtons({
  enabled,
  hidden,
  camera,
  mapRef,
  awaitLocation,
  onFit,
  location,
  onLocated,
}: {
  enabled: boolean;
  hidden: boolean;
  camera: MapCamera | null;
  mapRef: RefObject<VWorldMapHandle | null>;
  /** 위치를 찾기 시작할 때 부른다. 돌려준 함수로 도착한 자리를 넘긴다. */
  awaitLocation: () => (to: MapView) => void;
  onFit?: () => void;
  location: Coord | null;
  /** 찾은 내 위치. 지도에 점으로 남는다. */
  onLocated: (coord: Coord) => void;
}) {
  const { ink } = usePalette();
  const [busy, setBusy] = useState(false);
  const found = useCallback((next: UserLocation) => onLocated(next.coord), [onLocated]);
  const dot = useMemo(() => location && { coord: location }, [location]);
  const heading = useMapHeading(
    dot,
    () => locate('보는 방향을 내 위치에 그리려면 '),
    found,
    enabled,
  );
  if (!enabled || hidden || !camera) return null;
  /** 내 위치를 찾아 그리로 옮기고, 찾았는지 돌려준다. */
  async function locate(purpose = '') {
    const map = mapRef.current;
    if (!map || busy) return false;
    setBusy(true);
    const arrive = awaitLocation();
    try {
      const { api } = await import('../lib/api');
      const consents = await api.user.getConsents();
      if (mapRef.current !== map) return false;
      if (!hasLocationConsent(consents)) {
        Alert.alert(
          '위치정보 이용 동의',
          purpose + '지도 탭의 현재 위치 버튼에서 위치 이용에 먼저 동의해 주세요.',
        );
        return false;
      }
      const { expoLocationAdapter } = await import('../lib/location');
      if (mapRef.current !== map) return false;
      const { coord } = await expoLocationAdapter.getCurrentPosition({
        high_accuracy: true,
        max_age_ms: 30000,
      });
      if (mapRef.current !== map) return false;
      onLocated(coord);
      arrive({ center: [coord.lon, coord.lat], zoom: 15 });
      return true;
    } catch {
      if (mapRef.current === map)
        Alert.alert(
          '현재 위치를 확인하지 못했습니다',
          '위치 권한과 네트워크 상태를 확인해 주세요.',
        );
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <MapUtilities camera={camera} onFit={onFit} />
      <View
        pointerEvents="box-none"
        className="absolute right-3"
        style={{ left: mapLocationPosition.left, bottom: mapHeadingBottom }}
      >
        <HeadingControl active={heading.active} disabled={busy} onToggle={heading.toggle} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="현재 위치로"
        disabled={busy}
        accessibilityState={{ busy, disabled: busy }}
        onPress={() => locate()}
        style={{ ...mapLocationPosition, ...mapControl }}
        className={'absolute ' + mapControlClass}
      >
        {busy ? <ActivityIndicator color={ink} /> : <LocateFixed size={mapIconSize} color={ink} />}
      </Pressable>
    </>
  );
}
