'use client';

import { apiClient } from '@/lib/api';
import { featureApi } from '@pinvi/api-client';
import { heritageZoneLines } from '@pinvi/domain';
import type { FeatureDetailCard } from '@pinvi/schemas';
import { useEffect, useSyncExternalStore } from 'react';

/** 상세와 지도는 서로 다른 나무에 있다. 상세가 연 동안 그릴 선을 여기에 두고 지도가 읽는다. */
type Shown = { owner: symbol; lines: ReturnType<typeof heritageZoneLines> } | null;
let shown: Shown = null;
const listeners = new Set<() => void>();

function show(next: Shown) {
  shown = next;
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** 상세를 연 동안 그 장소의 국가유산 구역을 지도에 그린다. 읽지 못하면 선만 없다. */
export function useShowHeritageZones(card: FeatureDetailCard | null) {
  const featureId = card?.heritage_zones_available ? card.feature_id : null;
  useEffect(() => {
    if (featureId === null) return;
    const owner = Symbol(featureId);
    const controller = new AbortController();
    featureApi(apiClient)
      .heritageZones(featureId, { signal: controller.signal })
      .then((zones) => {
        if (!controller.signal.aborted) show({ owner, lines: heritageZoneLines(zones) });
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (shown?.owner === owner) show(null);
    };
  }, [featureId]);
}

export function useHeritageZoneLines() {
  return useSyncExternalStore(
    subscribe,
    () => shown?.lines ?? null,
    () => null,
  );
}
