'use client';

import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { apiClient } from '@/lib/api';
import { mockVariant } from '@/lib/mockVariant';
import { ApiError, tripApi } from '@pinvi/api-client';
import { formatDistanceMeters, paletteHex, paletteLabelColor } from '@pinvi/domain';
import type { TripDayOptimizeResponse, TripViewPoi } from '@pinvi/schemas';
import { ArrowDown, ArrowRight, ArrowUp, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

/** 시안 — 최적화 전후 순서를 나란히 보이고, "이 순서로 바꾸기"를 눌러야 저장한다. */
export function TripDayOptimizeDialog({
  tripId,
  dayIndex,
  dayLabel,
  pois,
  onClose,
  onApplied,
}: {
  tripId: string;
  dayIndex: number;
  dayLabel: string;
  pois: TripViewPoi[];
  onClose: () => void;
  onApplied: () => void | Promise<unknown>;
}) {
  const orderKey = pois.map((poi) => poi.poi_id).join('|');
  const [result, setResult] = useState<{ key: string; data: TripDayOptimizeResponse } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  const calculate = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      try {
        const data = await tripApi(apiClient).optimizeDay(tripId, dayIndex, {
          strategy: 'two_opt',
          persist: false,
        });
        if (isCurrent()) setResult({ key: orderKey, data });
      } catch (err) {
        if (isCurrent())
          setError(err instanceof ApiError ? err.message : '동선을 계산하지 못했어요.');
      }
    },
    [tripId, dayIndex, orderKey],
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
    setApplying(true);
    setError(null);
    try {
      await tripApi(apiClient).optimizeDay(tripId, dayIndex, {
        strategy: 'two_opt',
        persist: true,
      });
      await onApplied();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '순서를 바꾸지 못했어요.');
      setApplying(false);
    }
  };

  const data = result?.data ?? null;
  const stale = result != null && result.key !== orderKey && !applying;
  const before = data?.previous_distance_meters ?? null;
  const after = data?.distance_meters ?? null;
  const next = data?.ordered_poi_ids.flatMap((id) => pois.find((poi) => poi.poi_id === id) ?? []);
  const sameOrder = data != null && data.ordered_poi_ids.join('|') === result?.key;
  // 계산이 지금보다 길거나 같은 순서를 줄 수 있다 — 짧아질 때만 바꾸기를 권한다.
  const best = data != null && (sameOrder || (before != null && after != null && after >= before));
  const timed = pois.filter((poi) => poi.planned_arrival_at || poi.planned_departure_at).length;
  const canApply = data != null && !best && !stale;

  return (
    <Dialog
      open
      onClose={onClose}
      title="동선 최적화"
      description={dayLabel}
      busy={applying}
      testId="trip-optimize-dialog"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={applying}>
            {canApply ? '취소' : '닫기'}
          </Button>
          {(error || stale) && <Button onClick={recalculate}>다시 계산</Button>}
          {canApply && !error && (
            <Button onClick={() => void apply()} disabled={applying}>
              {applying ? '바꾸는 중…' : '이 순서로 바꾸기'}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        {error && (
          <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text">
            {error} 순서는 바뀌지 않았어요.
          </p>
        )}
        {!data && !error && (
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
        {best && !stale && (
          <div data-testid="trip-optimize-best">
            <p className="text-lg font-bold text-ink">더 짧은 순서를 찾지 못했어요</p>
            <p className="mt-1 text-sm text-muted">
              지금 순서를 그대로 두면 돼요.{before != null && ` 직선거리로 ${formatDistanceMeters(before)}`}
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
        )}
        {canApply && next && (
          <>
            {before != null && after != null && (
              <p className="text-lg font-bold text-ink" data-testid="trip-optimize-distance">
                {formatDistanceMeters(before)} → {formatDistanceMeters(after)}
                <span className="ml-2 text-sm font-normal text-muted">
                  직선거리 · {formatDistanceMeters(before - after)} 짧아져요
                </span>
              </p>
            )}
            {mockVariant('opt') === 'a' ? (
              <SideBySide before={pois} after={next} />
            ) : (
              <NewOrder before={pois} after={next} />
            )}
            {(data?.warnings.length ?? 0) > 0 && (
              <p className="text-sm text-ink">위치를 모르는 장소는 맨 뒤에 두었어요.</p>
            )}
            {timed > 0 && (
              <p className="text-sm text-ink">
                시각을 정한 장소가 {timed}곳 있어요. 순서만 바뀌고 시각은 그대로예요.
              </p>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}

function Stop({ poi, number, faded = false }: { poi: TripViewPoi; number: number; faded?: boolean }) {
  const color = poi.display_marker_color ?? poi.marker_color;
  return (
    <span
      className="flex size-6 shrink-0 items-center justify-center rounded-full text-sm font-bold"
      style={
        faded
          ? { border: '1px solid currentColor' }
          : { backgroundColor: paletteHex(color), color: paletteLabelColor(color) }
      }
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

/** ㉮ 전과 후를 좌우로. */
function SideBySide({ before, after }: { before: TripViewPoi[]; after: TripViewPoi[] }) {
  return (
    <table className="w-full table-fixed border-collapse text-left" data-testid="trip-optimize-a">
      <thead>
        <tr className="border-b border-hairline text-sm text-muted">
          <th className="pb-1.5 font-semibold">지금</th>
          <th className="pb-1.5 pl-3 font-semibold">바꾼 뒤</th>
        </tr>
      </thead>
      <tbody>
        {after.map((poi, index) => {
          const old = before[index]!;
          const from = before.findIndex((item) => item.poi_id === poi.poi_id);
          const moved = from !== index;
          return (
            <tr key={poi.poi_id} className="border-b border-hairline align-top last:border-0">
              <td className="py-2 pr-2">
                <span className="flex items-start gap-1.5 text-muted">
                  <Stop poi={old} number={index + 1} faded />
                  <span className="min-w-0 flex-1 break-keep text-sm leading-6 [overflow-wrap:anywhere]">
                    {old.title}
                  </span>
                </span>
              </td>
              <td className={`py-2 pl-3 pr-1 ${moved ? 'bg-surface-soft' : ''}`}>
                <span className="flex items-start gap-1.5">
                  <Stop poi={poi} number={index + 1} />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block break-keep text-sm leading-6 text-ink [overflow-wrap:anywhere] ${moved ? 'font-bold' : ''}`}
                    >
                      {poi.title}
                    </span>
                    {moved && (
                      <span className="flex items-center gap-1 text-sm text-ink">
                        {from + 1}
                        <ArrowRight className="size-3.5" aria-label="에서" />
                        {index + 1}
                      </span>
                    )}
                  </span>
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** ㉯ 새 순서 한 줄에 전 자리를 붙인다. */
function NewOrder({ before, after }: { before: TripViewPoi[]; after: TripViewPoi[] }) {
  return (
    <div data-testid="trip-optimize-b">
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
