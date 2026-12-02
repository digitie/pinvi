'use client';

import { ParkingPattern } from '@/components/map/ParkingPattern';
import { withOccurrenceKeys } from '@/lib/occurrenceKeys';
import {
  COMPARISON_LABEL,
  kstClock,
  lotOccupancyPercent,
  occupancyTone,
  typicalNowSummary,
} from '@/lib/airportInsights';
import type {
  AirportParkingLot,
  AirportParkingResponse,
  AirportParkingTypicalNow,
  ParkingComparison,
} from '@pinvi/schemas';

const NUMBER = new Intl.NumberFormat('ko-KR');

const TONE_BAR: Record<ReturnType<typeof occupancyTone>, string> = {
  high: 'bg-error-text',
  mid: 'bg-warning-text',
  low: 'bg-success-text',
  none: 'bg-border-strong',
};

const COMPARISON_CHIP: Record<Exclude<ParkingComparison, 'insufficient'>, string> = {
  busier: 'border-warning-text bg-warning-bg text-warning-text',
  usual: 'border-hairline bg-surface-soft text-body',
  quieter: 'border-success-text bg-success-bg text-success-text',
};

/** 점유율 막대(장식) — 같은 내용은 곁의 문장("점유 98%")이 준다. */
function OccupancyBar({ percent }: { percent: number | null }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-strong" aria-hidden="true">
      <div
        className={`h-full rounded-full ${TONE_BAR[occupancyTone(percent)]}`}
        style={{ width: `${percent ?? 0}%` }}
      />
    </div>
  );
}

/** "지금 평소보다 붐빔" — 공항 단위 평소 대비(같은 요일·시, 지난 28일). 비교할 주차장이 없으면 그리지 않는다. */
function TypicalNow({ typical, testId }: { typical: AirportParkingTypicalNow; testId: string }) {
  const summary = typicalNowSummary(typical);
  if (!summary) return null;
  return (
    <div
      className={`rounded-sm border px-3 py-2 text-sm ${COMPARISON_CHIP[summary.comparison]}`}
      data-testid={`${testId}-typical-now`}
      data-comparison={summary.comparison}
    >
      <p className="font-semibold">지금 {summary.label}</p>
      {summary.detail && <p className="text-xs">{summary.detail}</p>}
      <p className="text-xs">같은 요일·시간대 최근 {typical.history_days}일 평균과 비교</p>
    </div>
  );
}

function LotRow({ lot, testId }: { lot: AirportParkingLot; testId: string }) {
  const percent = lotOccupancyPercent(lot);
  const place = [lot.terminal, lot.category].filter(Boolean).join(' · ');
  return (
    <li className="space-y-1 py-2" data-testid={`${testId}-lot`} data-fresh={lot.fresh}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-semibold text-ink" title={lot.parking_lot_name}>
          {lot.parking_lot_name}
        </p>
        {lot.comparison !== 'insufficient' && (
          <span
            className={`shrink-0 rounded-sm border px-1.5 text-xs font-semibold ${COMPARISON_CHIP[lot.comparison]}`}
            data-testid={`${testId}-lot-comparison`}
          >
            {COMPARISON_LABEL[lot.comparison]}
          </span>
        )}
      </div>
      <p className="text-sm text-body" data-testid={`${testId}-lot-spaces`}>
        여유{' '}
        <span className="font-semibold tabular-nums text-ink">
          {NUMBER.format(lot.available_spaces)}
        </span>
        {' / '}전체 {NUMBER.format(lot.total_spaces)}면
        {percent !== null && <span className="text-muted"> · 점유 {Math.round(percent)}%</span>}
      </p>
      <OccupancyBar percent={percent} />
      <p className="text-xs text-muted">
        {place ? `${place} · ` : ''}
        {kstClock(lot.observed_at)} 관측
        {!lot.fresh && (
          <span className="font-semibold text-warning-text"> · 30분 넘게 지난 관측</span>
        )}
      </p>
    </li>
  );
}

/**
 * 주차장 현황 + 통계 — 합계(신선한 주차장만), 공항 단위 "평소 대비", 주차장별 여유/전체 면·점유 막대·관측 시각, 요일·
 * 시간대 패턴(사전집계가 없으면 칸만 숨긴다). 막대·패턴 색은 장식이고 문장이 같은 내용을 준다.
 */
export function AirportParking({
  data,
  nowMs,
  testId,
}: {
  data: AirportParkingResponse;
  nowMs: number;
  testId: string;
}) {
  const { totals } = data;
  return (
    <div className="space-y-3">
      {totals.available_spaces != null && totals.total_spaces != null && (
        <p className="text-sm text-body" data-testid={`${testId}-totals`}>
          주차장 {totals.lot_count}곳 여유{' '}
          <span className="font-semibold tabular-nums text-ink">
            {NUMBER.format(totals.available_spaces)}
          </span>
          {' / '}전체 {NUMBER.format(totals.total_spaces)}면
          {totals.observed_at ? ` · ${kstClock(totals.observed_at)} 기준` : ''}
        </p>
      )}
      {data.stale && (
        <p className="text-xs font-semibold text-warning-text" data-testid={`${testId}-stale`}>
          수집이 늦어지고 있습니다 — 관측 시각을 확인해 주세요.
        </p>
      )}
      <TypicalNow typical={data.typical_now} testId={testId} />
      {data.lots.length > 0 && (
        <ul
          className="divide-y divide-hairline"
          aria-label="주차장별 현황"
          data-testid={`${testId}-lots`}
        >
          {withOccurrenceKeys(data.lots, (lot) =>
            [lot.terminal ?? '', lot.category ?? '', lot.parking_lot_name].join('|'),
          ).map(({ item: lot, key }) => (
            <LotRow key={key} lot={lot} testId={testId} />
          ))}
        </ul>
      )}
      {data.weekday_hour_available && data.weekday_hour && (
        <ParkingPattern
          rows={data.weekday_hour.rows}
          historyDays={data.weekday_hour.history_days}
          nowMs={nowMs}
          testId={`${testId}-pattern`}
        />
      )}
      <p className="text-xs text-muted">출처: 한국공항공사·인천국제공항공사 주차 정보</p>
    </div>
  );
}
