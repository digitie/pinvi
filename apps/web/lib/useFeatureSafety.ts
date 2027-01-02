'use client';

import { isAbortError } from '@/lib/abort';
import { apiClient } from '@/lib/api';
import { ApiError, featureApi } from '@pinvi/api-client';
import type { FeatureSafety } from '@pinvi/schemas';
import { useEffect, useState } from 'react';

/**
 * 장소의 "출발 전 확인". 상세 카드가 먼저 보이고 이것은 따로 온다. `featureId`가 null이면 부르지 않는다.
 *
 * `failed`는 읽지 못한 것이다. 없는 것으로 보이지 않게 화면이 그렇다고 적는다. 다시 읽는 동안과 다시 읽지 못했을 때는 앞서 읽은 것을 그대로 준다.
 */
export function useFeatureSafety(featureId: string | null): {
  safety: FeatureSafety | null;
  failed: boolean;
  loading: boolean;
  retry: () => void;
} {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    id: string;
    attempt: number;
    safety: FeatureSafety | null;
    failed: boolean;
  }>();
  useEffect(() => {
    if (featureId === null) return;
    const controller = new AbortController();
    const done = (found: FeatureSafety | null, failed: boolean) => {
      if (controller.signal.aborted) return;
      setResult((last) => ({
        id: featureId,
        attempt,
        safety: failed && last?.id === featureId ? last.safety : found,
        failed,
      }));
    };
    featureApi(apiClient)
      .safety(featureId, { signal: controller.signal })
      .then((safety) => done(safety, false))
      .catch((err: unknown) => {
        // 404는 꺼진 기능이거나 없는 장소다.
        if (!isAbortError(err)) done(null, !(err instanceof ApiError && err.status === 404));
      });
    return () => controller.abort();
  }, [featureId, attempt]);
  const current = featureId !== null && result?.id === featureId ? result : null;
  return {
    safety: current?.safety ?? null,
    failed: current?.failed ?? false,
    loading: featureId !== null && current?.attempt !== attempt,
    retry: () => setAttempt((count) => count + 1),
  };
}
