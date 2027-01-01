import { GeoJSONSource, Images, Layer } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import fan from '../assets/heading.png';
import { useHeading } from '../lib/heading';

const NAME = 'pinvi-heading';
const images = { [NAME]: fan };

/**
 * 내 위치 점에서 휴대폰이 향한 쪽으로 펼치는 부채꼴. 지도에 붙은 그림이라 지도를 돌리는 동안에도 맞고,
 * 아래 표시를 누르는 데 걸리지 않는다. 방향이 바뀌면 이 그림만 다시 그린다.
 */
export function HeadingLayer({ coordinate }: { coordinate: [number, number] }) {
  const angle = useHeading((state) => state.angle);
  const [lon, lat] = coordinate;
  const data = useMemo(
    () => ({
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'Point' as const, coordinates: [lon, lat] },
    }),
    [lon, lat],
  );
  if (angle === null) return null;
  return (
    <>
      <Images images={images} />
      <GeoJSONSource id={NAME + '-source'} data={data}>
        <Layer
          id={NAME}
          type="symbol"
          layout={{
            'icon-image': NAME,
            // 그림은 96dp 상자를 두 배로 그린 것이다.
            'icon-size': 0.5,
            'icon-rotate': angle,
            'icon-rotation-alignment': 'map',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          }}
        />
      </GeoJSONSource>
    </>
  );
}
