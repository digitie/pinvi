'use client';

import { useSyncExternalStore } from 'react';
import { useMediaQuery } from '@kor-travel/ui/use-media-query';
import { parseMapStyle, resolveMapStyle, type MapStyleChoice } from '@pinvi/domain';
import type { VWorldLayerType } from 'vworld-map-web';

const key = 'pinvi.map.style.v1';
const listeners = new Set<() => void>();
let temporary: MapStyleChoice | undefined;

function snapshot(): MapStyleChoice {
  if (temporary) return temporary;
  try {
    return parseMapStyle(window.localStorage.getItem(key));
  } catch {
    return 'auto';
  }
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  function storage(event: StorageEvent) {
    if (event.key === key || event.key === null) {
      temporary = undefined;
      notify();
    }
  }
  window.addEventListener('storage', storage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener('storage', storage);
  };
}

export function setMapStyle(choice: MapStyleChoice) {
  try {
    window.localStorage.setItem(key, choice);
    temporary = undefined;
  } catch {
    // 저장소를 막은 브라우저에서도 현재 탭의 선택은 유지한다.
    temporary = choice;
  }
  listeners.forEach((notify) => notify());
}

export function useMapStyleChoice() {
  return useSyncExternalStore(subscribe, snapshot, () => 'auto' as const);
}

const layers = {
  base: 'Base',
  midnight: 'midnight',
  satellite: 'Satellite',
  hybrid: 'Hybrid',
  gray: 'gray',
} satisfies Record<ReturnType<typeof resolveMapStyle>, VWorldLayerType>;

export function useTravelerLayer() {
  const choice = useMapStyleChoice();
  const dark = useMediaQuery('(prefers-color-scheme: dark)');
  return layers[resolveMapStyle(choice, dark)];
}
