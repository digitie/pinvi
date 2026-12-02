'use client';

import { useEffect, useState } from 'react';

/**
 * 화면용 "지금"(ms) — `intervalMs`마다, 그리고 탭이 다시 보일 때 갱신한다. 탭이 숨어 있는 동안은 갱신하지 않는다
 * (그 값으로 다시 부르는 요청이 백그라운드에서 돌지 않게). `useTransportLayers`의 `NOW_TICK_MS` 방식과 같다.
 */
export function useNowTick(intervalMs: number): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setNowMs(Date.now());
    };
    const id = setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [intervalMs]);
  return nowMs;
}
