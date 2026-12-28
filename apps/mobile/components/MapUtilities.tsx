import { mapStylePosition } from './mapControl';
import { MapStyleButton } from './MapStyleMenu';
import { Info } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useState } from 'react';
import { Text, View, Pressable, useWindowDimensions } from 'react-native';
import { usePalette } from '../lib/theme';
import type { MapCamera } from '../lib/cameraBbox';
export function MapUtilities({ camera, suggest }: { camera: MapCamera; suggest?: () => void }) {
  const { ink } = usePalette();
  const [open, setOpen] = useState(false);
  return (
    <>
      <View style={mapStylePosition} className="absolute">
        <MapStyleButton />
      </View>
      <View pointerEvents="box-none" className="absolute bottom-0 right-0 flex-row items-end">
        {open ? (
          <View className="mb-1 max-w-44 rounded-md bg-canvas px-2 py-1 shadow-sm">
            <Text className="text-xs text-ink">공간정보 오픈플랫폼 브이월드 | MapLibre</Text>
            {suggest && (
              <Pressable
                accessibilityRole="button"
                className="min-h-12 justify-center"
                onPress={() => {
                  setOpen(false);
                  suggest();
                }}
              >
                <Text className="font-pinvi-semibold text-primary">장소 제안</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View pointerEvents="none" className="mb-2">
            <MapScale camera={camera} />
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="지도 정보"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((value) => !value)}
          style={{ width: 48, height: 48, paddingRight: 4, paddingBottom: 4 }}
          className="items-end justify-end"
        >
          <View className="size-7 items-center justify-center rounded-full bg-canvas shadow-sm">
            <Info color={ink} size={18} />
          </View>
        </Pressable>
      </View>
    </>
  );
}

function MapScale({ camera }: { camera: MapCamera }) {
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  // 좌우 여백, 현위치·레이어·정보 버튼과 각 간격을 먼저 확보한다.
  const available = width - left - right - 2 * 12 - 3 * 48 - 3 * 8;
  if (available < 48) return null;
  // MapLibre uses 512 logical pixels per tile at integer zoom.
  const resolution =
    (40075016.686 * Math.cos((camera.center[1] * Math.PI) / 180)) / (512 * 2 ** camera.zoom);
  const max = resolution * Math.min(140, available);
  const unit = 10 ** Math.floor(Math.log10(max));
  const distance = unit * (max >= 5 * unit ? 5 : max >= 2 * unit ? 2 : 1);
  return (
    <View
      pointerEvents="none"
      className="border-x-2 border-b-2 border-ink bg-canvas px-1 opacity-80"
      testID="map-scale"
      style={{ width: distance / resolution }}
    >
      <Text numberOfLines={1} adjustsFontSizeToFit className="text-xs text-ink">
        {distance >= 1000 ? distance / 1000 + ' km' : distance + ' m'}
      </Text>
    </View>
  );
}
