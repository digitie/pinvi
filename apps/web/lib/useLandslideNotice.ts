'use client';

import { isAbortError } from '@/lib/abort';
import { apiClient } from '@/lib/api';
import { ApiError, featureApi } from '@pinvi/api-client';
import type { LandslideNoticeResponse } from '@pinvi/schemas';
import { useEffect, useState } from 'react';

const REFRESH_MS = 5 * 60_000;
/** 확인하지 못했을 때 다시 묻는 간격. */
const RETRY_MS = 60_000;

/** 다시 묻다 실패했다. 보이던 발령은 남기고, 없다고 하던 것은 모르는 것으로 바꾼다. */
function afterFailure(last: LandslideNoticeResponse | null): LandslideNoticeResponse {
  if (last && last.notices.length > 0) return { ...last, status: 'stale' };
  return { status: 'unknown', as_of: last?.as_of ?? null, notices: [] };
}

/**
 * 장소의 산사태 예보. 상세 카드가 먼저 보이고 이것은 따로 온다. `featureId`가 null이면 부르지 않는다.
 *
 * null은 불러오는 중이거나 기능이 꺼진 것이다. 확인하지 못한 것은 `unknown`으로 온다. 상세를 열어 둔 동안 5분마다 다시 묻고, 화면이
 * 가려져 있으면 다시 보일 때 묻는다.
 */
export function useLandslideNotice(featureId: string | null): LandslideNoticeResponse | null {
  const [result, setResult] = useState<{ id: string; data: LandslideNoticeResponse | null }>();
  useEffect(() => {
    if (featureId === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let last: LandslideNoticeResponse | null = null;

    const ask = async () => {
      try {
        last = await featureApi(apiClient).landslideNotice(featureId, { signal });
      } catch (err) {
        if (isAbortError(err) || signal.aborted) return;
        if (err instanceof ApiError && err.status === 404) {
          setResult({ id: featureId, data: null });
          return;
        }
        last = afterFailure(last);
      }
      if (signal.aborted) return;
      setResult({ id: featureId, data: last });
      timer = setTimeout(askWhenSeen, last.status === 'ok' ? REFRESH_MS : RETRY_MS);
    };
    const askWhenSeen = () => {
      if (!document.hidden) return void ask();
      document.addEventListener('visibilitychange', askWhenSeen, { once: true, signal });
    };
    void ask();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [featureId]);
  return result && result.id === featureId ? result.data : null;
}
