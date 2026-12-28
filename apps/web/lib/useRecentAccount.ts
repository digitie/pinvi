import { useCallback, useEffect, useRef, useState } from 'react';

// 새 Promise 자체가 기록의 소유자를 구분하므로 재확인 중에는 이전 목록이 보이지 않는다.
export function useRecentAccount(lookup: () => Promise<string>, lazy = false) {
  const [account, setAccount] = useState<Promise<string | null> | null>(null);
  const started = useRef(!lazy);
  const suspended = useRef(true);
  const refresh = useCallback(() => {
    started.current = true;
    if (document.visibilityState !== 'visible') return;
    suspended.current = false;
    setAccount(lookup().catch(() => null));
  }, [lookup]);

  useEffect(() => {
    const suspend = () => {
      suspended.current = true;
      setAccount(null);
    };
    const resume = () => {
      if (started.current && suspended.current) refresh();
    };
    const visibility = () => {
      if (document.visibilityState === 'visible') resume();
      else suspend();
    };
    resume();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', suspend);
    window.addEventListener('focus', resume);
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', resume);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', suspend);
      window.removeEventListener('focus', resume);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', resume);
    };
  }, [refresh]);

  return { account, refresh };
}
