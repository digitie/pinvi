'use client';

import { RouteLine } from '@/components/map/vworldPrimitives';
import { useHeritageZoneLines } from '@/lib/heritageZones';
import { HERITAGE_ZONE_LINES } from '@pinvi/domain';

/** 국가유산 지정구역(빨간 선)과 보호구역(검은 점선). 상세를 연 동안만 있다. */
export function HeritageZoneLayer() {
  const lines = useHeritageZoneLines();
  if (!lines) return null;
  const { casing, ...styles } = HERITAGE_ZONE_LINES;
  return (['buffer', 'designated'] as const).map((zone) => {
    const data = lines[zone];
    if (!data) return null;
    const style = styles[zone];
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
        dashArray={'dash' in style ? [...style.dash] : undefined}
      />,
    ];
  });
}
