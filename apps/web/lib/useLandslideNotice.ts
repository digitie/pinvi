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
  const [turn, setTurn] = useState(0);
  const current = result?.id === featureId ? result : undefined;

  useEffect(() => {
    if (featureId === null) return;
    const controller = new AbortController();
    featureApi(apiClient)
      .landslideNotice(featureId, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ id: featureId, data });
      })
      .catch((err: unknown) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        const off = err instanceof ApiError && err.status === 404;
        setResult((last) => ({
          id: featureId,
          data: off ? null : afterFailure(last?.id === featureId ? last.data : null),
        }));
      });
    return () => controller.abort();
  }, [featureId, turn]);

  // 답을 받을 때마다 다음에 물을 때를 정한다. 꺼진 기능은 다시 묻지 않는다.
  const answer = current?.data ?? null;
  useEffect(() => {
    if (answer === null) return;
    let due = false;
    const askWhenSeen = () => {
      if (!due || document.hidden) return;
      due = false;
      setTurn((value) => value + 1);
    };
    const timer = setTimeout(
      () => {
        due = true;
        askWhenSeen();
      },
      answer.status === 'ok' ? REFRESH_MS : RETRY_MS,
    );
    document.addEventListener('visibilitychange', askWhenSeen);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', askWhenSeen);
    };
  }, [answer]);

  return answer;
}
