'use client';

import { useCallback, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener('popstate', onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('popstate', onChange);
  };
}

/**
 * 목록의 구분·필터를 주소의 검색값에 둔다. 목록에서 연 화면에서 뒤로 가면 보던 구분 그대로다. 고를 때마다 지금 자리를 고쳐
 * 쓰므로 방문 기록은 늘지 않는다.
 */
export function useQueryChoice(key: string, fallback: string) {
  const value = useSyncExternalStore(
    subscribe,
    () => new URLSearchParams(window.location.search).get(key) ?? fallback,
    () => fallback,
  );
  const choose = useCallback(
    (next: string) => {
      const url = new URL(window.location.href);
      if (next === fallback) url.searchParams.delete(key);
      else url.searchParams.set(key, next);
      window.history.replaceState(null, '', url);
      for (const listener of listeners) listener();
    },
    [fallback, key],
  );
  return [value, choose] as const;
}

/** 주소에 모르는 값이 있으면 `fallback`이다. */
export function knownChoice<T extends string>(
  value: string,
  choices: readonly { value: T }[],
  fallback: T,
): T {
  return choices.find((choice) => choice.value === value)?.value ?? fallback;
}
