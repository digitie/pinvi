'use client';

import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { useEffect, useEffectEvent } from 'react';

/**
 * 지도를 손으로 끌기 시작하면(`dragstart` — 사용자 입력만, 코드의 panBy/flyTo는 아니다) 팝업을 닫는다. 모바일
 * 지도 팝업은 다른 곳 탭(`closeOnClick`)이나 지도 드래그로 닫힌다(소유자 결정 2026-11-30). popup 비키기의
 * 자동 `panBy`는 drag가 아니라 닫지 않는다.
 */
export function useCloseOnMapDrag(
  getMap: () => MapLibreMap | null,
  active: boolean,
  onClose: () => void,
): void {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (!active) return;
    const map = getMap();
    if (!map) return;
    const handle = () => close();
    map.on('dragstart', handle);
    return () => {
      map.off('dragstart', handle);
    };
  }, [active, getMap]);
}
