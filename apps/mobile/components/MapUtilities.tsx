import { Info, Minus, Plus } from 'lucide-react-native';
import { Alert, Text, View, Pressable } from 'react-native';
import { usePalette } from '../lib/theme';
import type { MapCamera } from '../lib/cameraBbox';
export function MapUtilities({
  camera,
  suggest,
  zoom,
}: {
  camera: MapCamera;
  suggest?: () => void;
  zoom: (delta: number) => void;
}) {
  const { ink } = usePalette();
  // MapLibre uses 512 logical pixels per tile at integer zoom.
  const resolution =
    (40075016.686 * Math.cos((camera.center[1] * Math.PI) / 180)) / (512 * 2 ** camera.zoom);
  const max = resolution * 140;
  const unit = 10 ** Math.floor(Math.log10(max));
  const distance = unit * (max >= 5 * unit ? 5 : max >= 2 * unit ? 2 : 1);
  return (
    <>
      <View
        style={{ top: suggest ? 112 : 188 }}
        className="absolute right-2 rounded-md border border-hairline bg-canvas shadow-sm"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="지도 확대"
          onPress={() => zoom(1)}
          className="h-11 w-11 items-center justify-center active:bg-surface-strong"
        >
          <Plus size={18} color={ink} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="지도 축소"
          onPress={() => zoom(-1)}
          className="h-11 w-11 items-center justify-center border-t border-hairline active:bg-surface-strong"
        >
          <Minus size={18} color={ink} />
        </Pressable>
      </View>
      <View className="absolute bottom-10 right-3 flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="지도 정보"
          onPress={() =>
            Alert.alert('지도 정보', '공간정보 오픈플랫폼 브이월드 | MapLibre', [
              ...(suggest ? [{ text: '장소 제안', onPress: suggest }] : []),
              { text: '닫기', style: 'cancel' },
            ])
          }
          className="h-11 w-11 items-center justify-center rounded-full border border-hairline bg-canvas shadow-sm active:bg-surface-strong"
        >
          <Info color={ink} size={20} />
        </Pressable>
        <View
          pointerEvents="none"
          className="border-x-2 border-b-2 border-ink bg-canvas px-1 opacity-80"
          style={{ width: distance / resolution }}
        >
          <Text className="text-xs text-ink">
            {distance >= 1000 ? distance / 1000 + ' km' : distance + ' m'}
          </Text>
        </View>
      </View>
    </>
  );
}
