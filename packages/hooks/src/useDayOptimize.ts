import { ApiError, type tripApi } from '@pinvi/api-client';
import type { TripDayOptimizeResponse, TripViewPoi } from '@pinvi/schemas';
import { useCallback, useEffect, useState } from 'react';
interface OptimizeError {
  message: string;
  /** 저장됐는지 모른다. 같은 순서로 다시 저장해 볼 수 있다. */
  retry: boolean;
}

/** 응답을 못 받았으면 서버가 이미 바꿨을 수도 있다. */
const UNKNOWN: OptimizeError = {
  message: '바뀌었는지 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
  retry: true,
};

function applyError(err: unknown): OptimizeError {
  if (!(err instanceof ApiError) || err.status < 400 || err.status >= 500) return UNKNOWN;
  const reason = err.code === 'TRIP_OPTIMIZE_CONFLICT' ? '그사이 일정이 바뀌었어요.' : err.message;
  return { message: `${reason} 순서는 바꾸지 않았어요.`, retry: false };
}

/** 받은 계산과 지금 일정, 오류에서 창에 보일 것을 정한다. `view`가 null이면 비교를 보이지 않는다. */
function describeResult({
  result,
  orderKey,
  error,
  applying,
}: {
  result: { key: string; data: TripDayOptimizeResponse } | null;
  orderKey: string;
  error: OptimizeError | null;
  applying: boolean;
}): {
  data: TripDayOptimizeResponse | null;
  error: OptimizeError | null;
  saved: boolean;
  stale: boolean;
  view: 'best' | 'compare' | null;
  canRecalculate: boolean;
} {
  const refused = error != null && !error.retry;
  if (!result) {
    return { data: null, error, saved: false, stale: false, view: null, canRecalculate: refused };
  }
  const { key, data } = result;
  if (key === orderKey || applying) {
    const view = refused ? null : isBest(data, key) ? 'best' : 'compare';
    return { data, error, saved: false, stale: false, view, canRecalculate: refused };
  }
  // 응답은 못 받았지만 다시 받아 보니 이미 새 순서다.
  if (error && data.ordered_poi_ids.join('|') === orderKey)
    return { data, error: null, saved: true, stale: false, view: null, canRecalculate: false };
  if (refused) return { data, error, saved: false, stale: false, view: null, canRecalculate: true };
  return { data, error: null, saved: false, stale: true, view: null, canRecalculate: true };
}

/** 계산과 저장. 첫 장소(출발지)는 그대로 둔다. */
export function useDayOptimize({
  optimizeDay,
  publicErrorText,
  tripId,
  dayIndex,
  pois,
  onClose,
  onRefresh,
}: {
  tripId: string;
  dayIndex: number;
  pois: TripViewPoi[];
  onClose: () => void;
  onRefresh: () => Promise<unknown>;
  optimizeDay: ReturnType<typeof tripApi>['optimizeDay'];
  publicErrorText: (err: unknown, message: string) => string;
}) {
  const orderKey = pois.map((poi) => poi.poi_id).join('|');
  const startPoiId = pois[0]?.poi_id;
  const [result, setResult] = useState<{ key: string; data: TripDayOptimizeResponse } | null>(null);
  const [error, setError] = useState<OptimizeError | null>(null);
  const [applying, setApplying] = useState(false);

  const calculate = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      try {
        const data = await optimizeDay(tripId, dayIndex, {
          strategy: 'two_opt',
          start_poi_id: startPoiId,
          persist: false,
        });
        if (isCurrent()) setResult({ key: orderKey, data });
      } catch (err) {
        if (isCurrent())
          setError({
            message: publicErrorText(err, '동선을 계산하지 못했어요.'),
            retry: false,
          });
      }
    },
    [tripId, dayIndex, orderKey, startPoiId, optimizeDay, publicErrorText],
  );
  useEffect(() => {
    let live = true;
    void (async () => {
      await calculate(() => live);
    })();
    return () => {
      live = false;
    };
    // 열 때 한 번만 계산한다. 그사이 일정이 바뀌면 안내하고 사용자가 다시 계산한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const recalculate = () => {
    setError(null);
    setResult(null);
    void calculate();
  };
  const apply = async () => {
    if (!result) return;
    const base = result.key.split('|');
    setApplying(true);
    setError(null);
    try {
      await optimizeDay(tripId, dayIndex, {
        strategy: 'two_opt',
        start_poi_id: base[0],
        persist: true,
        base_poi_ids: base,
        expected_poi_ids: result.data.ordered_poi_ids,
      });
      if (await onRefresh()) return onClose();
      setError(UNKNOWN);
    } catch (err) {
      await onRefresh();
      setError(applyError(err));
    }
    setApplying(false);
  };

  return {
    ...describeResult({ result, orderKey, error, applying }),
    applying,
    recalculate,
    apply,
  };
}

/** 계산이 지금보다 길거나 같은 순서를 줄 수 있다 — 짧아질 때만 바꾸기를 권한다. */
function isBest(data: TripDayOptimizeResponse, orderKey: string): boolean {
  const { previous_distance_meters: before, distance_meters: after } = data;
  return (
    data.ordered_poi_ids.join('|') === orderKey ||
    (before != null && after != null && after >= before)
  );
}
