import {
  MAP_ANIMATION_MS,
  mapControlClass,
  mapControl,
  mapIconSize,
  mapLocationPosition,
} from './mapControl';
import { hasLocationConsent } from '@pinvi/domain';
import { LocateFixed } from 'lucide-react-native';
import { type RefObject, useState } from 'react';
import { Pressable, ActivityIndicator } from 'react-native';
import { Alert } from '../lib/alert';
import type { MapCamera } from '../lib/cameraBbox';
import type { MapView } from '../lib/useMapTrail';
import { usePalette } from '../lib/theme';
import type { VWorldMapHandle } from './VWorldMap';
import { MapUtilities } from './MapUtilities';

export function TripMapButtons({
  enabled,
  hidden,
  camera,
  mapRef,
  onMove,
  onFit,
}: {
  enabled: boolean;
  hidden: boolean;
  camera: MapCamera | null;
  mapRef: RefObject<VWorldMapHandle | null>;
  /** 지도를 옮기기 직전에 부른다. */
  onMove: (to: MapView) => void;
  onFit?: () => void;
}) {
  const { ink } = usePalette();
  const [busy, setBusy] = useState(false);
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
