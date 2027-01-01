'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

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

/** 입력이 멈추거나 입력칸을 떠날 때 주소에 쓴다. 글자마다 쓰면 주소 변경 횟수를 제한하는 브라우저에서 막힌다. */
const TYPING_MS = 400;

/** 주소에 두는 검색어. 화면에는 쓰는 대로 바로 보인다. */
export function useQueryText(key: string) {
  const [saved, save] = useQueryChoice(key, '');
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => {
    if (draft == null || draft === saved) return undefined;
    const { pathname } = window.location;
    const write = () => {
      stop();
      // 이미 다른 화면으로 옮겨 갔으면 그 화면의 주소를 덮지 않는다.
      if (window.location.pathname === pathname) save(draft);
    };
    const timer = setTimeout(write, TYPING_MS);
    // 링크나 단추를 누르면 입력칸이 먼저 초점을 잃는다. 그때 써야 떠나는 화면의 주소에 남는다.
    window.addEventListener('focusout', write);
    window.addEventListener('beforeunload', write);
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener('focusout', write);
      window.removeEventListener('beforeunload', write);
    };
    return stop;
  }, [draft, save, saved]);
  return [draft ?? saved, setDraft] as const;
}

/** 주소에 모르는 값이 있으면 `fallback`이다. */
export function knownChoice<T extends string>(
  value: string,
  choices: readonly { value: T }[],
  fallback: T,
): T {
  return choices.find((choice) => choice.value === value)?.value ?? fallback;
}
