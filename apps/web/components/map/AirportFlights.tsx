'use client';

import {
  FLIGHT_DIRECTION_LABEL,
  FLIGHT_PAGE_SIZE,
  flightBoard,
  flightChanged,
  flightCounterpart,
  kstClock,
  type FlightDirection,
} from '@/lib/airportInsights';
import type { AirportFlight, AirportFlightsResponse } from '@pinvi/schemas';
import { useState } from 'react';

const DIRECTIONS: FlightDirection[] = ['departure', 'arrival'];

/** 출발·도착 전환 — 두 버튼(`aria-pressed`). 한 응답 안에서 고르므로 요청은 늘지 않는다. */
function DirectionToggle({
  value,
  counts,
  onChange,
  testId,
}: {
  value: FlightDirection;
  counts: Record<FlightDirection, number>;
  onChange: (direction: FlightDirection) => void;
  testId: string;
}) {
  return (
    <div
      role="group"
      aria-label="운항 방향"
      className="flex gap-2"
      data-testid={`${testId}-direction`}
    >
      {DIRECTIONS.map((direction) => {
        const active = direction === value;
        return (
          <button
            key={direction}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(direction)}
            data-testid={`${testId}-direction-${direction}`}
            className={
              active
                ? 'focus-ring min-h-11 flex-1 rounded-sm border border-ink bg-ink px-3 text-sm font-semibold text-on-primary'
                : 'focus-ring min-h-11 flex-1 rounded-sm border border-hairline bg-canvas px-3 text-sm font-semibold text-ink hover:bg-surface-soft'
            }
          >
            {FLIGHT_DIRECTION_LABEL[direction]} {counts[direction]}편
          </button>
        );
      })}
    </div>
  );
}

function FlightTime({ flight }: { flight: AirportFlight }) {
  const scheduled = kstClock(flight.scheduled_at);
  if (!flightChanged(flight) || !flight.estimated_at) {
    return <span className="font-semibold tabular-nums text-ink">{scheduled}</span>;
  }
  return (
    <span className="flex flex-col leading-tight">
      <span className="text-xs tabular-nums text-muted line-through" aria-hidden="true">
        {scheduled}
      </span>
      <span className="font-semibold tabular-nums text-ink">{kstClock(flight.estimated_at)}</span>
      <span className="sr-only">
        예정 {scheduled}, 변경 {kstClock(flight.estimated_at)}
      </span>
    </span>
  );
}

function FlightRow({ flight, testId }: { flight: AirportFlight; testId: string }) {
  const cancelled = flight.status?.includes('결항') ?? false;
  return (
    <li
      className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-2 py-2 text-sm"
      data-testid={`${testId}-flight`}
      data-flight-number={flight.flight_number}
    >
      <FlightTime flight={flight} />
      <span className="min-w-0">
        <span className="block truncate text-ink">{flightCounterpart(flight)}</span>
        <span className="block truncate text-xs text-muted">
          {flight.flight_number}
          {flight.airline ? ` · ${flight.airline}` : ''}
        </span>
      </span>
      <span
        className={
          cancelled ? 'text-xs font-semibold text-error-text' : 'text-xs font-semibold text-body'
        }
        data-testid={`${testId}-flight-status`}
      >
        {flight.status ?? '정보 없음'}
      </span>
    </li>
  );
}

/**
 * 오늘 운항(출발·도착) — 지난 편은 접고 앞으로의 편 10개, "더 보기"로 10개씩. 시각은 한국 시각, 변경 시각이 있으면
 * 예정 시각을 지우고 변경 시각을 보인다. 상태 문구는 제공기관 원문이다.
 */
export function AirportFlights({ data, testId }: { data: AirportFlightsResponse; testId: string }) {
  const [direction, setDirection] = useState<FlightDirection>('departure');
  const [limit, setLimit] = useState(FLIGHT_PAGE_SIZE);
  // 처음 연 시각을 기준으로 지난 편을 접는다(렌더마다 시계를 읽지 않는다).
  const [nowMs] = useState(() => Date.now());
  const board = flightBoard(data.items, direction, nowMs);
  const counts = {
    departure: data.items.filter((f) => f.direction === 'departure').length,
    arrival: data.items.filter((f) => f.direction === 'arrival').length,
  };
  const shown = board.upcoming.slice(0, limit);
  const rest = board.upcoming.length - shown.length;
  const label = FLIGHT_DIRECTION_LABEL[direction];
  return (
    <div className="space-y-2">
      <DirectionToggle
        value={direction}
        counts={counts}
        onChange={(next) => {
          setDirection(next);
          setLimit(FLIGHT_PAGE_SIZE);
        }}
        testId={testId}
      />
      {shown.length === 0 ? (
        <p className="text-sm text-muted" data-testid={`${testId}-empty`}>
          오늘 남은 {label}편이 없습니다.
        </p>
      ) : (
        <ul
          className="divide-y divide-hairline"
          aria-label={`오늘 ${label}편`}
          data-testid={`${testId}-list`}
        >
          {shown.map((flight) => (
            <FlightRow
              key={`${flight.flight_number}-${flight.scheduled_at}`}
              flight={flight}
              testId={testId}
            />
          ))}
        </ul>
      )}
      {rest > 0 && (
        <button
          type="button"
          onClick={() => setLimit((value) => value + FLIGHT_PAGE_SIZE)}
          data-testid={`${testId}-more`}
          className="focus-ring min-h-11 w-full rounded-sm border border-hairline px-3 text-sm font-semibold text-ink hover:bg-surface-soft"
        >
          더 보기 ({rest}편 남음)
        </button>
      )}
      <p className="text-xs text-muted" data-testid={`${testId}-meta`}>
        {board.pastCount > 0 ? `지난 ${label} ${board.pastCount}편은 접었습니다. ` : ''}
        {data.collected_at ? `${kstClock(data.collected_at)} 기준` : ''}
        {data.sample ? ' · 시험용 예시 목록' : ''} · 출처: 한국공항공사·인천국제공항공사
      </p>
    </div>
  );
}
