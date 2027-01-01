import {
  MAP_ANIMATION_MS,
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
  onMove,
  onFit,
  location,
  onLocated,
}: {
  enabled: boolean;
  hidden: boolean;
  camera: MapCamera | null;
  mapRef: RefObject<VWorldMapHandle | null>;
  /** 지도를 옮기기 직전에 부른다. */
  onMove: (to: MapView) => void;
  onFit?: () => void;
  location: Coord | null;
  /** 찾은 내 위치. 지도에 점으로 남는다. */
  onLocated: (coord: Coord) => void;
}) {
  const { ink } = usePalette();
  const [busy, setBusy] = useState(false);
  const found = useCallback((next: UserLocation) => onLocated(next.coord), [onLocated]);
  const dot = useMemo(() => location && { coord: location }, [location]);
  const heading = useMapHeading(dot, () => void locate(), found, enabled);
  if (!enabled || hidden || !camera) return null;
  async function locate() {
    const map = mapRef.current;
    if (!map || busy) return;
    setBusy(true);
    try {
      const { api } = await import('../lib/api');
      const consents = await api.user.getConsents();
      if (mapRef.current !== map) return;
      if (!hasLocationConsent(consents)) {
        Alert.alert(
          '위치정보 이용 동의',
          '지도 탭의 현재 위치 버튼에서 위치 이용에 먼저 동의해 주세요.',
        );
        return;
      }
      const { expoLocationAdapter } = await import('../lib/location');
      if (mapRef.current !== map) return;
      const { coord } = await expoLocationAdapter.getCurrentPosition({
        high_accuracy: true,
        max_age_ms: 30000,
      });
      if (mapRef.current !== map) return;
      const to = { center: [coord.lon, coord.lat] as [number, number], zoom: 15 };
      onLocated(coord);
      onMove(to);
      map.flyTo({ ...to, durationMs: MAP_ANIMATION_MS });
    } catch {
      if (mapRef.current === map)
        Alert.alert(
          '현재 위치를 확인하지 못했습니다',
          '위치 권한과 네트워크 상태를 확인해 주세요.',
        );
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
        onPress={locate}
        style={{ ...mapLocationPosition, ...mapControl }}
        className={'absolute ' + mapControlClass}
      >
        {busy ? <ActivityIndicator color={ink} /> : <LocateFixed size={mapIconSize} color={ink} />}
      </Pressable>
    </>
  );
}
