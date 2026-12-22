'use client';

import { useCallback, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'pinvi.tripPanelCollapsed';
const listeners = new Set<() => void>();
/** 저장소를 못 쓰는 브라우저(사생활 보호 모드 등)에서도 이 탭 안에서는 접힌다. */
let fallback = false;

function read(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return fallback;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** 데스크톱 여행 패널을 접었는지 — 다른 여행을 열거나 새로고침해도 이어진다. */
export function useTripPanelCollapsed(): [boolean, (collapsed: boolean) => void] {
  const collapsed = useSyncExternalStore(subscribe, read, () => false);
  const setCollapsed = useCallback((next: boolean) => {
    fallback = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // 저장하지 못해도 위 fallback으로 지금 화면은 바뀐다.
    }
    listeners.forEach((listener) => listener());
  }, []);
  return [collapsed, setCollapsed];
}
