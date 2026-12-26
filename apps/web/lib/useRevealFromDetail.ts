'use client';

import { useEffect, useEffectEvent, type RefObject } from 'react';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { revealFromDetail } from '@/lib/mapFitPadding';

/** 상세가 열리면(`key`가 바뀌면) 그 장소가 상세에 가려지지 않게 지도를 한 번 옮긴다. */
export function useRevealFromDetail(
  mapRef: RefObject<MapLibreMap | null>,
  key: string | null,
  lngLat: [number, number] | null | undefined,
) {
  const reveal = useEffectEvent(() => {
    if (mapRef.current && lngLat) revealFromDetail(mapRef.current, lngLat);
  });
  useEffect(() => {
    if (key != null) reveal();
  }, [key]);
}
