import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import { type StoreApi, useStore } from 'zustand';
import { SKY_COLORS } from '@pinvi/domain';
import { useHeading } from '../lib/heading';
import { headingFan } from '../lib/headingFan';

const NAME = 'pinvi-heading';
const paint = {
  'fill-color': SKY_COLORS.heading,
  'fill-opacity': ['get', 'opacity'],
} as never;

/**
 * 내 위치 점에서 휴대폰이 향한 쪽으로 펼치는 부채꼴. 지도에 붙은 면이라 지도를 돌리는 동안에도 맞고,
 * 아래 표시를 누르는 데 걸리지 않는다. 방향이나 배율이 바뀌면 이 면만 다시 그린다.
 * 그림 아이콘(symbol)은 Android 에뮬레이터의 지도에 나타나지 않아 면으로 그린다.
 */
export function HeadingLayer({
  coordinate,
  zoom: zoomStore,
}: {
  coordinate: [number, number];
  zoom: StoreApi<number>;
}) {
  const angle = useHeading((state) => state.angle);
  const zoom = useStore(zoomStore);
  const [lon, lat] = coordinate;
  const data = useMemo(
    () => (angle === null ? null : headingFan([lon, lat], angle, zoom)),
    [lon, lat, angle, zoom],
  );
  if (!data) return null;
  return (
    <GeoJSONSource id={NAME + '-source'} data={data}>
      <Layer id={NAME} type="fill" paint={paint} />
    </GeoJSONSource>
  );
}
