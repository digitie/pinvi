import { useCallback, useSyncExternalStore } from 'react';

const unknown = () => false;

/** 서버가 계산한 분이 끝나면 재조회 없이 과거 상태로 표시한다. 영업시간 계산은 하지 않는다. */
export function useSnapshotMinute(start: number | undefined): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (start == null) return () => {};
      const remaining = start + 60_000 - Date.now();
      if (remaining <= 0 || remaining > 60_000) return () => {};
      const timer = setTimeout(notify, remaining);
      return () => clearTimeout(timer);
    },
    [start],
  );
  return useSyncExternalStore(
    subscribe,
    () => {
      const now = Date.now();
      return start != null && now >= start && now < start + 60_000;
    },
    unknown,
  );
}
