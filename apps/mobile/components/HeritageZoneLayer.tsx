import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { HERITAGE_ZONE_LINES, zoneLabelAt, type ZoneLines } from '@pinvi/domain';
import { Marker } from 'vworld-map-rn';
import { useHeritageZones } from '../lib/heritageZones';
import { ZoneLabel } from './ZoneLabel';

const line = (color: string, width: number, dash?: readonly number[]) =>
  ({
    paint: {
      'line-color': color,
      'line-width': width,
      ...(dash ? { 'line-dasharray': dash } : {}),
    },
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  }) as never as { paint: never; layout: never };

const { casing, designated, buffer } = HERITAGE_ZONE_LINES;
const STYLES = {
  buffer: [
    line(casing.color, buffer.width + casing.extra),
    line(buffer.color, buffer.width, buffer.dash),
  ],
  designated: [
    line(casing.color, designated.width + casing.extra),
    line(designated.color, designated.width),
  ],
};

function Zone({ zone, data }: { zone: keyof typeof STYLES; data: ZoneLines }) {
  const id = 'pinvi-heritage-' + zone;
  return (
    <>
      <GeoJSONSource id={id + '-source'} data={data}>
        {STYLES[zone].map((style, index) => (
          <Layer key={index} id={`${id}-${index}`} type="line" {...style} />
        ))}
      </GeoJSONSource>
      <Marker id={id + '-label'} lngLat={zoneLabelAt(data)} anchor="top" zIndex={0}>
        <ZoneLabel zone={zone} />
      </Marker>
    </>
  );
}

/** 국가유산 지정구역(빨간 선)과 보호구역(검은 점선). 상세를 연 동안만 있다. */
export function HeritageZoneLayer() {
  const lines = useHeritageZones((state) => state.lines);
  return (
    <>
      {lines?.buffer ? <Zone zone="buffer" data={lines.buffer} /> : null}
      {lines?.designated ? <Zone zone="designated" data={lines.designated} /> : null}
    </>
  );
}
