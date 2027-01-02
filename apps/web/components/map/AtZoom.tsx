'use client';

import type { ReactNode } from 'react';
import { useMapSelector } from 'vworld-map-web';

/** 이만큼 확대했을 때만 그린다. 지도 안에서만 쓴다. */
export function AtZoom({ min, children }: { min: number; children: ReactNode }) {
  return useMapSelector(({ zoom }) => zoom >= min) ? children : null;
}
