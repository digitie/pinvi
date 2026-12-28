import { hasLocationConsent } from '@pinvi/domain';
import { LocateFixed } from 'lucide-react-native';
import { type RefObject, useState } from 'react';
import { Alert, Pressable, ActivityIndicator } from 'react-native';
import type { MapCamera } from '../lib/cameraBbox';
import { usePalette } from '../lib/theme';
import type { VWorldMapHandle } from './VWorldMap';
import { MapUtilities } from './MapUtilities';

export function TripMapButtons({
  enabled,
  hidden,
  camera,
  mapRef,
}: {
  enabled: boolean;
  hidden: boolean;
  camera: MapCamera | null;
  mapRef: RefObject<VWorldMapHandle | null>;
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
      if (mapRef.current === map) map.flyTo({ center: [coord.lon, coord.lat], zoom: 15 });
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
      <MapUtilities
        camera={camera}
        zoom={(delta) =>
          mapRef.current?.flyTo({
            center: camera.center,
            zoom: Math.max(1, Math.min(20, camera.zoom + delta)),
          })
        }
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="현재 위치로"
        disabled={busy}
        accessibilityState={{ busy, disabled: busy }}
        onPress={locate}
        className="absolute bottom-10 left-3 size-11 items-center justify-center rounded-full border border-hairline bg-canvas shadow-sm active:bg-surface-strong"
      >
        {busy ? <ActivityIndicator color={ink} /> : <LocateFixed size={21} color={ink} />}
      </Pressable>
    </>
  );
}
