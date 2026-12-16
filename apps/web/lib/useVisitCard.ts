'use client';

import { apiClient } from '@/lib/api';
import { featureApi } from '@pinvi/api-client';
import type { FeatureDetailCard } from '@pinvi/schemas';
import { useCallback, useSyncExternalStore } from 'react';

// 일정 행 사이에서만 기본 카드를 공유한다. 마지막 행이 사라지면 대기·진행 요청과 응답을 모두 버린다.
interface VisitRequest {
  listeners: Set<() => void>;
  card: FeatureDetailCard | null;
  controller?: AbortController;
}

const requests = new Map<string, VisitRequest>();
const MAX_ACTIVE = 2;
let active = 0;

function pump() {
  for (const [id, entry] of requests) {
    if (active >= MAX_ACTIVE) break;
    if (entry.controller) continue;
    entry.controller = new AbortController();
    active++;
    void featureApi(apiClient)
      .detailCard(id, {}, { signal: entry.controller.signal })
      .then(
        (card) => {
          if (requests.get(id) !== entry) return;
          entry.card = card;
          entry.listeners.forEach((notify) => notify());
        },
        () => {
          // 선택 정보다. 실패해도 메모와 사용자가 지정한 링크는 그대로 보인다.
        },
      )
      .finally(() => {
        active--;
        pump();
      });
  }
}

export function useVisitCard(id: string | null) {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!id) return () => {};
      const entry: VisitRequest = requests.get(id) ?? { listeners: new Set(), card: null };
      entry.listeners.add(notify);
      requests.set(id, entry);
      pump();
      return () => {
        entry.listeners.delete(notify);
        if (!entry.listeners.size) {
          requests.delete(id);
          entry.controller?.abort();
        }
      };
    },
    [id],
  );
  return useSyncExternalStore(
    subscribe,
    () => (id ? (requests.get(id)?.card ?? null) : null),
    () => null,
  );
}
