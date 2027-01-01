import {
  mapControl,
  mapControlClass,
  mapIconSize,
  mapLocationPosition,
  mapStylePosition,
} from './mapControl';
import { MapStyleButton } from './MapStyleMenu';
import { Info, Maximize } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useState } from 'react';
import { Text, View, Pressable, useWindowDimensions } from 'react-native';
import { usePalette } from '../lib/theme';
import { useCardBack } from '../lib/useBack';
import type { MapCamera } from '../lib/cameraBbox';
export function MapUtilities({
  camera,
  suggest,
  onFit,
}: {
  camera: MapCamera;
  suggest?: () => void;
  /** 있으면 모든 장소가 보이게 맞추는 단추를 더한다. */
  onFit?: () => void;
}) {
  const slots = onFit ? 3 : 2;
  const fitLeft = mapStylePosition.left + mapControl.width + 8;
  const { ink } = usePalette();
  const [open, setOpen] = useState(false);
  useCardBack(open, () => setOpen(false));
  return (
    <>
      {/* 내 위치, 지도 종류, 전체 보기를 묶는 떠 있는 막대의 바탕. */}
      <View
        pointerEvents="none"
        style={{
          left: mapLocationPosition.left - 4,
          bottom: mapLocationPosition.bottom - 4,
          height: mapControl.height + 8,
          width: slots * (mapControl.width + 8),
        }}
        className="absolute rounded-full bg-pv-raised shadow-md"
      />
      <View style={mapStylePosition} className="absolute">
        <MapStyleButton />
      </View>
      {onFit && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="전체 보기"
          onPress={onFit}
          style={{ bottom: mapLocationPosition.bottom, left: fitLeft, ...mapControl }}
          className={'absolute ' + mapControlClass}
        >
          <Maximize size={mapIconSize} color={ink} />
        </Pressable>
      )}
      <View
        pointerEvents="box-none"
        style={{
          bottom: 0,
          right: 0,
          left: mapLocationPosition.left + slots * (mapControl.width + 8),
        }}
        className="absolute flex-row justify-end items-end gap-1"
      >
        {open ? (
          <View className="mb-1 min-w-0 flex-1 rounded-pv-map-control bg-canvas px-3 py-2 shadow-sm">
            <Text className="text-xs text-ink">공간정보 오픈플랫폼 브이월드 | MapLibre</Text>
            {suggest && (
              <Pressable
                accessibilityRole="button"
                className="min-h-[48px] justify-center"
                onPress={() => {
                  setOpen(false);
                  suggest();
                }}
              >
                <Text className="font-pinvi-semibold text-ink underline">장소 제안</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View pointerEvents="none" className="mb-2 items-end gap-1">
            <MapScale camera={camera} slots={slots} />
            <Text className="rounded-sm bg-canvas px-1 text-right text-xs text-ink opacity-80">
              브이월드 | MapLibre
            </Text>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="지도 정보"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((value) => !value)}
          style={mapControl}
          className="items-center justify-center rounded-full bg-canvas shadow-sm active:bg-surface-strong"
        >
          {/* MapLibre의 기본 표시 위치에 맞추고 바깥 터치 영역은 48dp로 유지한다. */}
          <View className="size-7 items-center justify-center rounded-full bg-canvas shadow-sm">
            <Info color={ink} size={18} />
          </View>
        </Pressable>
      </View>
    </>
  );
}

function MapScale({ camera, slots }: { camera: MapCamera; slots: number }) {
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  // 좌우 여백, 떠 있는 막대·정보 버튼과 각 간격을 먼저 확보한다.
  const available = width - left - right - 2 * 12 - (slots + 1) * (48 + 8);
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
