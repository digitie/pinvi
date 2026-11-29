'use client';

import { apiClient } from '@/lib/api';
import { useAbortableLoad } from '@/lib/useAbortableLoad';
import { featureApi } from '@pinvi/api-client';
import type { FeatureWeatherCard } from '@pinvi/schemas';
import { useState } from 'react';

/**
 * 지도 팝업 한 줄 날씨용 `GET /features/{id}/weather`. id가 바뀌면 직전 요청을 취소하고 카드를 비운다.
 * 실패는 조용히 null(팝업은 날씨 줄 없이 degrade)이다 — 탐색 지도 팝업과 같은 규칙.
 */
export function useFeatureWeather(featureId: string | null): FeatureWeatherCard | null {
  const [weather, setWeather] = useState<FeatureWeatherCard | null>(null);
  // id가 바뀐 순간 렌더 중에 비운다(react-hooks/set-state-in-effect — effect 안 동기 setState 금지).
  const [prevFeatureId, setPrevFeatureId] = useState(featureId);
  if (featureId !== prevFeatureId) {
    setPrevFeatureId(featureId);
    setWeather(null);
  }
  useAbortableLoad(
    featureId,
    (id, signal) => featureApi(apiClient).weather(id, {}, { signal }),
    setWeather,
  );
  return weather;
}
