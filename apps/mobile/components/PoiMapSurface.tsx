import { lazy, Suspense, useState, type ComponentProps } from 'react';
import { Platform, View } from 'react-native';
import { Alert } from '../lib/alert';
import { CoordSchema, type Coord, type TripViewDay } from '@pinvi/schemas';
import { MapSurface } from './MapSurface';

export type TripPoiTarget = {
  userId: string;
  tripId: string;
  tripTitle: string;
  days: TripViewDay[];
  initialDay?: number;
};
export type PoiTarget = TripPoiTarget | { userId: string };

const MapPoiDialog = lazy(() => import('./MapPoiDialog'));

export function PoiMapSurface({
  target,
  ...props
}: ComponentProps<typeof MapSurface> & { target?: PoiTarget }) {
  const map = <MapSurface {...props} hasPlacePicker={!!target && !('tripId' in target)} />;
  if (Platform.OS !== 'android' || !target) return map;
  return (
    <AndroidPoiPicker
      key={JSON.stringify([target.userId, 'tripId' in target ? target.tripId : null])}
      target={target}
    >
      {map}
    </AndroidPoiPicker>
  );
}

function AndroidPoiPicker({ target, children }: { target: PoiTarget; children: React.ReactNode }) {
  const [coord, setCoord] = useState<Coord>();
  // MapLibre dispatches a bubbling onLongPress with lngLat. vworld-map-rn
  // exposes only taps, so listen on the enclosing View without claiming touches.
  const events = {
    onLongPress: ({ nativeEvent }: { nativeEvent: { lngLat?: number[] } }) => {
      if (coord || !Array.isArray(nativeEvent.lngLat)) return;
      const [lon, lat] = nativeEvent.lngLat;
      const point = CoordSchema.safeParse({ lon, lat });
      if (!point.success) {
        Alert.alert('장소 추가', '국내 지도 범위 안에서 위치를 선택해 주세요.');
        return;
      }
      setCoord(point.data);
    },
  };
  return (
    <View style={{ flex: 1 }} collapsable={false} {...events}>
      {children}
      {coord && (
        <Suspense fallback={null}>
          <MapPoiDialog target={target} coord={coord} close={() => setCoord(undefined)} />
        </Suspense>
      )}
    </View>
  );
}
