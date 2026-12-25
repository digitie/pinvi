'use client';

import { publicErrorText } from '@/lib/errorText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { apiClient } from '@/lib/api';
import { ApiError, tripApi } from '@pinvi/api-client';
import { formatDistanceMeters, paletteHex, paletteLabelColor } from '@pinvi/domain';
import type { TripDayOptimizeResponse, TripViewPoi } from '@pinvi/schemas';
import { ArrowDown, ArrowUp, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

interface OptimizeProps {
  tripId: string;
  dayIndex: number;
  dayLabel: string;
  pois: TripViewPoi[];
  onClose: () => void;
  /** 여행을 다시 받는다. 받지 못하면 null이고 보던 화면은 그대로다. */
  onRefresh: () => Promise<unknown>;
}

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
function useDayOptimize({
  tripId,
  dayIndex,
  pois,
  onClose,
  onRefresh,
}: Omit<OptimizeProps, 'dayLabel'>) {
  const orderKey = pois.map((poi) => poi.poi_id).join('|');
  const startPoiId = pois[0]?.poi_id;
  const [result, setResult] = useState<{ key: string; data: TripDayOptimizeResponse } | null>(null);
  const [error, setError] = useState<OptimizeError | null>(null);
  const [applying, setApplying] = useState(false);

  const calculate = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      try {
        const data = await tripApi(apiClient).optimizeDay(tripId, dayIndex, {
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
    [tripId, dayIndex, orderKey, startPoiId],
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
      await tripApi(apiClient).optimizeDay(tripId, dayIndex, {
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

/**
 * 새 순서와 지금 자리를 함께 보이고, "이 순서로 바꾸기"를 눌러야 저장한다.
 * 저장할 때 미리 본 순서를 함께 보내 그사이 일정이 바뀌었으면 서버가 409로 막는다.
 */
export function TripDayOptimizeDialog({ dayLabel, ...props }: OptimizeProps) {
  const { pois, onClose } = props;
  const { data, error, applying, saved, stale, view, canRecalculate, recalculate, apply } =
    useDayOptimize(props);
  return (
    <Dialog
      open
      onClose={onClose}
      title="동선 최적화"
      description={dayLabel}
      busy={applying}
      testId="trip-optimize-dialog"
      footer={
        <DialogButtons
          applying={applying}
          applyLabel={view !== 'compare' ? null : error ? '다시 시도' : '이 순서로 바꾸기'}
          onApply={() => void apply()}
          onRecalculate={canRecalculate ? recalculate : null}
          onClose={onClose}
        />
      }
    >
      <div className="space-y-3">
        {saved && (
          <p role="status" className="py-4 text-base font-bold text-ink">
            순서를 바꿨어요.
          </p>
        )}
        <CalculationStatus error={error?.message ?? null} loading={!data && !error} stale={stale} />
        {data && view === 'best' && <AlreadyBest data={data} pois={pois} />}
        {data && view === 'compare' && <Comparison data={data} pois={pois} />}
      </div>
    </Dialog>
  );
}

function DialogButtons({
  applying,
  applyLabel,
  onApply,
  onRecalculate,
  onClose,
}: {
  applying: boolean;
  applyLabel: string | null;
  onApply: () => void;
  onRecalculate: (() => void) | null;
  onClose: () => void;
}) {
  return (
    <>
      <Button variant="secondary" onClick={onClose} disabled={applying}>
        {applyLabel ? '취소' : '닫기'}
      </Button>
      {onRecalculate && <Button onClick={onRecalculate}>다시 계산</Button>}
      {applyLabel && (
        <Button onClick={onApply} loading={applying}>
          {applying ? '바꾸는 중…' : applyLabel}
        </Button>
      )}
    </>
  );
}

function CalculationStatus({
  error,
  loading,
  stale,
}: {
  error: string | null;
  loading: boolean;
  stale: boolean;
}) {
  return (
    <>
      {error && (
        <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text">
          {error}
        </p>
      )}
      {loading && (
        <p role="status" className="flex items-center gap-2 py-8 text-base text-ink">
          <Loader2 className="size-5 motion-safe:animate-spin" aria-hidden="true" />
          짧은 순서를 찾는 중…
        </p>
      )}
      {stale && (
        <p role="status" className="rounded-sm bg-surface-soft px-3 py-2 text-sm text-ink">
          그사이 일정이 바뀌었어요. 다시 계산해 주세요.
        </p>
      )}
    </>
  );
}

function AlreadyBest({ data, pois }: { data: TripDayOptimizeResponse; pois: TripViewPoi[] }) {
  const before = data.previous_distance_meters;
  return (
    <div data-testid="trip-optimize-best">
      <p className="text-lg font-bold text-ink">더 짧은 순서를 찾지 못했어요</p>
      <p className="mt-1 text-sm text-muted">
        지금 순서를 그대로 두면 돼요.
        {before != null && ` 직선거리로 ${formatDistanceMeters(before)}`}
      </p>
      <ol className="mt-3 space-y-2">
        {pois.map((poi, index) => (
          <li key={poi.poi_id} className="flex items-start gap-2.5">
            <Stop poi={poi} number={index + 1} />
            <Name poi={poi} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function Comparison({ data, pois }: { data: TripDayOptimizeResponse; pois: TripViewPoi[] }) {
  const { previous_distance_meters: before, distance_meters: after } = data;
  const next = data.ordered_poi_ids.flatMap((id) => pois.find((poi) => poi.poi_id === id) ?? []);
  const timed = pois.filter((poi) => poi.planned_arrival_at || poi.planned_departure_at).length;
  return (
    <>
      {before != null && after != null && (
        <p className="text-lg font-bold text-ink" data-testid="trip-optimize-distance">
          {formatDistanceMeters(before)} → {formatDistanceMeters(after)}
          <span className="ml-2 text-sm font-normal text-muted">
            직선거리 · {formatDistanceMeters(before - after)} 짧아져요
          </span>
        </p>
      )}
      <NewOrder before={pois} after={next} />
      {data.warnings.length > 0 && (
        <p className="text-sm text-ink">위치를 모르는 장소는 거리 계산에서 뺐어요.</p>
      )}
      {timed > 0 && (
        <p className="text-sm text-ink">
          시각을 정한 장소가 {timed}곳 있어요. 순서만 바뀌고 시각은 그대로예요.
        </p>
      )}
    </>
  );
}

function Stop({ poi, number }: { poi: TripViewPoi; number: number }) {
  const color = poi.display_marker_color ?? poi.marker_color;
  return (
    <span
      className="flex size-6 shrink-0 items-center justify-center rounded-full text-sm font-bold"
      style={{ backgroundColor: paletteHex(color), color: paletteLabelColor(color) }}
    >
      {number}
    </span>
  );
}

function Name({ poi, strong = false }: { poi: TripViewPoi; strong?: boolean }) {
  return (
    <span
      className={`min-w-0 flex-1 break-keep text-base leading-6 text-ink [overflow-wrap:anywhere] ${strong ? 'font-bold' : ''}`}
    >
      {poi.title ?? '장소'}
    </span>
  );
}

/** 새 순서의 줄마다 전 자리를 붙인다. */
function NewOrder({ before, after }: { before: TripViewPoi[]; after: TripViewPoi[] }) {
  return (
    <div data-testid="trip-optimize-order">
      <p className="flex justify-between border-b border-hairline pb-1.5 text-sm font-semibold text-muted">
        <span>새 순서</span>
        <span>지금 순서</span>
      </p>
      <ol>
        {after.map((poi, index) => {
          const from = before.findIndex((item) => item.poi_id === poi.poi_id);
          const moved = from !== index;
          return (
            <li
              key={poi.poi_id}
              className={`flex items-start gap-2.5 border-b border-hairline px-1 py-2.5 last:border-0 ${moved ? 'bg-surface-soft' : ''}`}
            >
              <Stop poi={poi} number={index + 1} />
              <Name poi={poi} strong={moved} />
              {moved ? (
                <span className="flex shrink-0 items-center gap-1 text-sm font-bold leading-6 text-ink">
                  {from > index ? (
                    <ArrowUp className="size-4" aria-label="위로" />
                  ) : (
                    <ArrowDown className="size-4" aria-label="아래로" />
                  )}
                  전 {from + 1}번째
                </span>
              ) : (
                <span className="shrink-0 text-sm leading-6 text-muted">그대로</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
