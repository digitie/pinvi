'use client';

import type { HeritageZoneLines } from '@pinvi/domain';
import { useEffect, useEffectEvent } from 'react';
import { useMap } from 'vworld-map-web';
import { mapMovedSinceOpen } from '@/lib/heritageZones';
import { fitZones } from '@/lib/zoneFit';

/** 구역을 그리면 그 구역이 모두 보이게 지도를 한 번 옮긴다. 지도 안에서만 쓴다. */
export function HeritageZoneFit({
  lines,
  onMove,
}: {
  lines: HeritageZoneLines;
  /** 옮기기 직전. 내 위치 따라가기와 자동 맞춤을 멈춘다. */
  onMove: () => void;
}) {
  const map = useMap();
  const beforeMove = useEffectEvent(onMove);
  useEffect(() => {
    // 구역을 읽는 사이 사용자가 지도를 움직였으면 그 자리를 둔다.
    if (map && !mapMovedSinceOpen()) fitZones(map, lines, () => beforeMove());
  }, [map, lines]);
  return null;
}
