import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { HERITAGE_ZONE_LINES, zoneLabel, type ZoneKind, type ZoneLines } from '@pinvi/domain';
import { Marker } from 'vworld-map-rn';
import { useStore, type StoreApi } from 'zustand';
import { useHeritageZones } from '../lib/heritageZones';
import { ZoneLabel } from './ZoneLabel';

const line = (name: string, color: string, width: number, dash?: readonly number[]) => ({
  name,
  props: {
    paint: {
      'line-color': color,
      'line-width': width,
      ...(dash ? { 'line-dasharray': dash } : {}),
    },
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  } as never as { paint: never; layout: never },
});

const { casing, designated, buffer } = HERITAGE_ZONE_LINES;
const STYLES = {
  buffer: [
    line('casing', casing.color, buffer.width + casing.extra),
    line('line', buffer.color, buffer.width, buffer.dash),
  ],
  designated: [
    line('casing', casing.color, designated.width + casing.extra),
    line('line', designated.color, designated.width),
  ],
};

function Zone({ zone, data, zoom }: { zone: ZoneKind; data: ZoneLines; zoom: StoreApi<number> }) {
  const id = 'pinvi-heritage-' + zone;
  const { at, anchor, minZoom } = zoneLabel(zone, data);
  const named = useStore(zoom, (value) => value >= minZoom);
  return (
    <>
      <GeoJSONSource id={id + '-source'} data={data}>
        {STYLES[zone].map((style) => (
          <Layer key={style.name} id={`${id}-${style.name}`} type="line" {...style.props} />
        ))}
      </GeoJSONSource>
      {named ? (
        <Marker id={id + '-label'} lngLat={at} anchor={anchor} zIndex={0}>
          <ZoneLabel zone={zone} />
        </Marker>
      ) : null}
    </>
  );
}

/** 국가유산 지정구역(빨간 선)과 보호구역(검은 점선). 상세를 연 동안만 있다. */
export function HeritageZoneLayer({ zoom }: { zoom: StoreApi<number> }) {
  const lines = useHeritageZones((state) => state.shown?.lines);
  return (
    <>
      {lines?.buffer ? <Zone zone="buffer" data={lines.buffer} zoom={zoom} /> : null}
      {lines?.designated ? <Zone zone="designated" data={lines.designated} zoom={zoom} /> : null}
    </>
  );
}
