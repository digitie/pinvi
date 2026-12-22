'use client';

import { useEffect, useEffectEvent, type RefObject } from 'react';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { centerBesideDetail, revealFromDetail } from '@/lib/mapFitPadding';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';

/**
 * 창 폭이 바뀌어 상세가 왼쪽 패널에서 아래 시트로(또는 반대로) 옮겨 가면 고른 곳을 보이는 지도의 가운데에 다시 둔다.
 * 지도 크기가 새 배치에 맞춰진 뒤에 옮긴다.
 */
export function useCenterOnRelayout(
  mapRef: RefObject<MapLibreMap | null>,
  lngLat: [number, number] | null | undefined,
) {
  const mobile = useMobileWebLayout();
  const center = useEffectEvent(() => {
    if (mapRef.current && lngLat) centerBesideDetail(mapRef.current, lngLat);
  });
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const onResize = () => center();
    map.once('resize', onResize);
    return () => {
      map.off('resize', onResize);
    };
  }, [mapRef, mobile]);
}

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
  useCenterOnRelayout(mapRef, key == null ? null : lngLat);
}
