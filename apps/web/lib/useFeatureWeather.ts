'use client';

import { apiClient } from '@/lib/api';
import { createTtlCache } from '@/lib/ttlCache';
import { useAbortableLoad } from '@/lib/useAbortableLoad';
import { featureApi } from '@pinvi/api-client';
import type { FeatureWeatherCard } from '@pinvi/schemas';
import { useState } from 'react';

// 팝업을 닫았다 다시 열어도(모바일 상세 시트를 닫고 돌아오는 등) 5분 안이면 다시 받지 않는다.
const weatherCache = createTtlCache<FeatureWeatherCard>(5 * 60_000, 50);

/** 시험 격리용. */
export function __clearFeatureWeatherCacheForTest(): void {
  weatherCache.clear();
}

/**
 * 지도 팝업 한 줄 날씨용 `GET /features/{id}/weather`. id가 바뀌면 직전 요청을 취소하고 카드를 비운다.
 * 실패는 조용히 null(팝업은 날씨 줄 없이 degrade)이다 — 탐색 지도 팝업과 같은 규칙.
 */
export function useFeatureWeather(
  id: string | null,
  coord?: { lat: number; lon: number } | null,
): FeatureWeatherCard | null {
  const featureId = id && coord ? JSON.stringify([id, coord.lat, coord.lon]) : null;
  const [weather, setWeather] = useState<FeatureWeatherCard | null>(() =>
    featureId ? (weatherCache.get(featureId) ?? null) : null,
  );
  // id가 바뀐 순간 렌더 중에 비운다(react-hooks/set-state-in-effect — effect 안 동기 setState 금지).
  const [prevFeatureId, setPrevFeatureId] = useState(featureId);
  if (featureId !== prevFeatureId) {
    setPrevFeatureId(featureId);
    setWeather(featureId ? (weatherCache.get(featureId) ?? null) : null);
  }
  useAbortableLoad(
    featureId && !weatherCache.get(featureId) ? featureId : null,
    (key, signal) =>
      featureApi(apiClient)
        .weather(id!, { coord }, { signal })
        .then((card) => {
          weatherCache.set(key, card);
          return card;
        }),
    setWeather,
  );
  return weather;
}
