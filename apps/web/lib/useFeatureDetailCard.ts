'use client';

import { publicErrorText } from '@/lib/errorText';
import { isAbortError } from '@/lib/abort';
import { apiClient } from '@/lib/api';
import { featureApi } from '@pinvi/api-client';
import type { FeatureDetailCard } from '@pinvi/schemas';
import { createTtlCache } from '@/lib/ttlCache';
import { useEffect, useState } from 'react';

export type EnrichmentProvider = 'kakao' | 'naver';

export interface UseFeatureDetailCardResult {
  card: FeatureDetailCard | null;
  loading: boolean;
  error: string | null;
}

// 지도 팝업 전용(외부 enrichment 없는 기본 카드) 5분 캐시 — `{ cache: true }`일 때만 읽고 쓴다.
const popupCardCache = createTtlCache<FeatureDetailCard>(5 * 60_000, 50);

/** 시험 격리용. */
export function __clearFeatureDetailCardCacheForTest(): void {
  popupCardCache.clear();
}

/**
 * `GET /features/{id}/detail-card`를 로드한다(ADR-056). `providers`를 주면 옵트인 외부 enrichment를
 * 요청하며(display-only), featureId/providers가 바뀌면 직전 요청을 취소하고 재조회한다. 지도 컴포넌트가
 * TanStack Query 대신 쓰는 수동 fetch+abort 관례를 따른다(`FeatureMapView` 동일).
 */
export function useFeatureDetailCard(
  featureId: string | null,
  providers: EnrichmentProvider[] = [],
  options: { cache?: boolean } = {},
): UseFeatureDetailCardResult {
  // providers 배열은 렌더마다 새 참조가 될 수 있으므로 문자열 키로 안정화해 deps에 쓴다.
  const providersKey = providers.join(',');
  const useCache = !!options.cache && !providersKey;
  const cachedFor = (id: string | null) =>
    useCache && id ? (popupCardCache.get(id) ?? null) : null;
  const [card, setCard] = useState<FeatureDetailCard | null>(() => cachedFor(featureId));
  // id가 처음부터 있으면 첫 렌더부터 로딩이다(팝업이 "불러오는 중"을 바로 보인다 — 적대 리뷰 A4).
  const [loading, setLoading] = useState(() => !!featureId && cachedFor(featureId) == null);
  const [error, setError] = useState<string | null>(null);

  // featureId/providersKey가 바뀐 순간을 렌더 중에 잡아 card/error/loading을 그 자리에서
  // 리셋한다(react-hooks/set-state-in-effect: effect 안 동기 setState 금지 — 공식 "Adjusting
  // state when a prop changes" 패턴). 실제 fetch는 아래 effect에서 비동기로만 수행한다.
  const [prevFeatureId, setPrevFeatureId] = useState(featureId);
  const [prevProvidersKey, setPrevProvidersKey] = useState(providersKey);
  if (featureId !== prevFeatureId || providersKey !== prevProvidersKey) {
    setPrevFeatureId(featureId);
    setPrevProvidersKey(providersKey);
    const cached = cachedFor(featureId);
    setCard(cached);
    setError(null);
    setLoading(!!featureId && cached == null);
  }

  useEffect(() => {
    if (!featureId) return;
    if (useCache && popupCardCache.get(featureId)) return;
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const requested = providersKey
          ? (providersKey.split(',') as EnrichmentProvider[])
          : undefined;
        const result = await featureApi(apiClient).detailCard(
          featureId,
          { providers: requested },
          { signal: controller.signal },
        );
        if (!active) return;
        // 조회 시각의 영업 상태는 팝업 재진입 시 다시 받는다.
        if (useCache && !(result.kind === 'place' && result.hours_summary)) {
          popupCardCache.set(featureId, result);
        }
        setCard(result);
      } catch (err) {
        if (!active) return;
        if (isAbortError(err)) return;
        setError(publicErrorText(err, '상세 정보를 불러오지 못했습니다.'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [featureId, providersKey, useCache]);

  return { card, loading, error };
}
