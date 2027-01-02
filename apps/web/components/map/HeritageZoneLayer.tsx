'use client';

import { AtZoom, HeritageZoneFit, Marker, RouteLine } from '@/components/map/vworldPrimitives';
import { useHeritageZoneLines } from '@/lib/heritageZones';
import { HERITAGE_ZONE_LINES, zoneLabel } from '@pinvi/domain';

const { casing, designated, buffer } = HERITAGE_ZONE_LINES;
/** 그릴 때마다 새 배열을 주면 `RouteLine`이 선을 지우고 다시 얹는다. */
const STYLES = {
  buffer: { ...buffer, dash: [...buffer.dash] },
  designated: { ...designated, dash: undefined },
};

const LABEL_HALO = '0 0 2px #fff, 0 0 2px #fff, 0 0 3px #fff, 0 0 4px #fff';

/** 국가유산 지정구역(빨간 선)과 보호구역(검은 점선). 상세를 연 동안만 있다. `onMove`는 구역에 맞춰 지도를 옮기기 직전에 부른다. */
export function HeritageZoneLayer({ onMove }: { onMove: () => void }) {
  const lines = useHeritageZoneLines();
  if (!lines) return null;
  const drawn = (['buffer', 'designated'] as const).map((zone) => {
    const data = lines[zone];
    if (!data) return null;
    const style = STYLES[zone];
    const { at, anchor, minZoom } = zoneLabel(zone, data);
    return [
      <RouteLine
        key={`${zone}-casing`}
        id={`pinvi-heritage-${zone}-casing`}
        data={data}
        color={casing.color}
        width={style.width + casing.extra}
      />,
      <RouteLine
        key={zone}
        id={`pinvi-heritage-${zone}`}
        data={data}
        color={style.color}
        width={style.width}
        dashArray={style.dash}
      />,
      <AtZoom key={`${zone}-label`} min={minZoom}>
        <Marker lngLat={at} anchor={anchor} className="pointer-events-none">
          <span
            className="block whitespace-nowrap py-0.5 text-xs font-bold"
            style={{ color: style.color, textShadow: LABEL_HALO }}
          >
            {style.title}
          </span>
        </Marker>
      </AtZoom>,
    ];
  });
  return (
    <>
      {drawn}
      <HeritageZoneFit lines={lines} onMove={onMove} />
    </>
  );
}
