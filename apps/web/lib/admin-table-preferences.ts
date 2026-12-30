'use client';

import { useSyncExternalStore } from 'react';

const key = 'pinvi.admin.tableView';
const changed = 'pinvi:admin-table-view';

function subscribe(refresh: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) refresh();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(changed, refresh);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(changed, refresh);
  };
}

function read() {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 계정 정보와 무관한 이 브라우저의 관리자 화면 표시 옵션만 저장한다. */
export function useAdminTablePreferences() {
  const value = useSyncExternalStore(subscribe, read, () => null);
  return {
    large: value === 'large' || value === 'both',
    lines: value === 'lines' || value === 'both',
  };
}

export function saveAdminTablePreferences({ large, lines }: { large: boolean; lines: boolean }) {
  try {
    if (large && lines) window.localStorage.setItem(key, 'both');
    else if (large || lines) window.localStorage.setItem(key, large ? 'large' : 'lines');
    else window.localStorage.removeItem(key);
  } catch {
    return false;
  }
  // storage 이벤트는 변경한 탭에는 전달되지 않는다.
  window.dispatchEvent(new Event(changed));
  return true;
}
