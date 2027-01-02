'use client';

import { apiClient } from '@/lib/api';
import { featureApi } from '@pinvi/api-client';
import { heritageZoneLines, type HeritageZoneLines } from '@pinvi/domain';
import type { FeatureDetailCard } from '@pinvi/schemas';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

/** 상세가 연 구역. `lines`가 없으면 읽지 못했거나 그릴 것이 없는 것이다. */
type Shown = { owner: symbol; lines: HeritageZoneLines | null; retry: () => void };
/** 상세와 지도는 서로 다른 나무에 있다. 상세를 연 동안 그릴 선을 여기에 두고 지도가 읽는다. */
type State = {
  shown: Shown | null;
  /** 지금 떠 있는 지도의 수. 지도가 없으면 상세가 선을 말하지 않는다. */
  maps: number;
};
const NONE: State = { shown: null, maps: 0 };
let state = NONE;
const listeners = new Set<() => void>();

function update(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** 사용자가 마지막으로 지도를 움직인 때와, 지금 그린 구역의 상세를 연 때. */
const time = { moved: -Infinity, opened: -Infinity };

/** 사용자가 지도를 직접 움직였다. */
export function noteUserMapMove() {
  time.moved = performance.now();
}

/** 상세를 연 뒤 사용자가 지도를 직접 움직였는가. */
export const mapMovedSinceOpen = () => time.moved > time.opened;

const useZoneState = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => NONE,
  );

/** 상세를 연 동안 그 장소의 국가유산 구역을 지도에 그린다. */
export function useShowHeritageZones(card: FeatureDetailCard | null) {
  const featureId = card?.heritage_zones_available ? card.feature_id : null;
  const [attempt, setAttempt] = useState(0);
  const opened = useRef(0);
  useEffect(() => {
    opened.current = performance.now();
  }, [attempt]);
  useEffect(() => {
    if (featureId === null) return;
    const owner = Symbol(featureId);
    const controller = new AbortController();
    const show = (lines: HeritageZoneLines | null) => {
      if (controller.signal.aborted) return;
      time.opened = opened.current;
      update({ shown: { owner, lines, retry: () => setAttempt((count) => count + 1) } });
    };
    featureApi(apiClient)
      .heritageZones(featureId, { signal: controller.signal })
      .then((zones) => show(heritageZoneLines(zones)))
      .catch(() => show(null));
    return () => {
      controller.abort();
      if (state.shown?.owner === owner) update({ shown: null });
    };
  }, [featureId, attempt]);
}

/** 지도가 그릴 선. 부르는 동안 지도가 떠 있는 것으로 센다. */
export function useHeritageZoneLines() {
  useEffect(() => {
    update({ maps: state.maps + 1 });
    return () => update({ maps: state.maps - 1 });
  }, []);
  return useZoneState().shown?.lines ?? null;
}

/** 상세가 선에 대해 할 말. 지도가 없거나 아직 읽는 중이면 `null`이다. */
export function useHeritageZoneNote(): Omit<Shown, 'owner'> | null {
  const { shown, maps } = useZoneState();
  return maps > 0 ? shown : null;
}
