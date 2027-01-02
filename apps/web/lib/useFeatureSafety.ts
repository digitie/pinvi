'use client';

import { isAbortError } from '@/lib/abort';
import { apiClient } from '@/lib/api';
import { ApiError, featureApi } from '@pinvi/api-client';
import type { FeatureSafety } from '@pinvi/schemas';
import { useEffect, useState } from 'react';

/**
 * 장소의 "출발 전 확인". 상세 카드가 먼저 보이고 이것은 따로 온다. `featureId`가 null이면 부르지 않는다.
 *
 * `failed`는 읽지 못한 것이다. 없는 것으로 보이지 않게 화면이 그렇다고 적는다.
 */
export function useFeatureSafety(featureId: string | null): {
  safety: FeatureSafety | null;
  failed: boolean;
} {
  const [result, setResult] = useState<{
    id: string;
    safety: FeatureSafety | null;
    failed: boolean;
  }>();
  useEffect(() => {
    if (featureId === null) return;
    const controller = new AbortController();
    featureApi(apiClient)
      .safety(featureId, { signal: controller.signal })
      .then((safety) => {
        if (!controller.signal.aborted) setResult({ id: featureId, safety, failed: false });
      })
      .catch((err: unknown) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        // 404는 꺼진 기능이거나 없는 장소다.
        const off = err instanceof ApiError && err.status === 404;
        setResult({ id: featureId, safety: null, failed: !off });
      });
    return () => controller.abort();
  }, [featureId]);
  return featureId !== null && result?.id === featureId
    ? { safety: result.safety, failed: result.failed }
    : { safety: null, failed: false };
}
