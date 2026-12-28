import { MapStyleButton } from './MapStyleMenu';
import { Info } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert, Text, View, Pressable, useWindowDimensions } from 'react-native';
import { usePalette } from '../lib/theme';
import type { MapCamera } from '../lib/cameraBbox';
export function MapUtilities({ camera, suggest }: { camera: MapCamera; suggest?: () => void }) {
  const { ink } = usePalette();
  return (
    <View className="absolute bottom-10 right-3 flex-row items-center gap-2">
      <MapStyleButton />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="지도 정보"
        onPress={() =>
          Alert.alert('지도 정보', '공간정보 오픈플랫폼 브이월드 | MapLibre', [
            ...(suggest ? [{ text: '장소 제안', onPress: suggest }] : []),
            { text: '닫기', style: 'cancel' },
          ])
        }
        style={{ width: 48, height: 48 }}
        className="items-center justify-center rounded-full border border-hairline bg-canvas shadow-sm active:bg-surface-strong"
      >
        <Info color={ink} size={20} />
      </Pressable>
      <MapScale camera={camera} />
    </View>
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
