'use client';

import {
  FLIGHT_DIRECTION_LABEL,
  FLIGHT_PAGE_SIZE,
  flightBoard,
  flightChanged,
  flightCounterpart,
  kstClock,
  kstDate,
  kstDayOffset,
  type FlightDirection,
} from '@/lib/airportInsights';
import { withOccurrenceKeys } from '@/lib/occurrenceKeys';
import type { AirportFlight, AirportFlightsResponse } from '@pinvi/schemas';
import { useState } from 'react';

const DIRECTIONS: FlightDirection[] = ['departure', 'arrival'];

/** 출발·도착 전환 — 두 버튼(`aria-pressed`). 한 응답 안에서 고르므로 요청은 늘지 않는다. 숫자는 남은 편 수다. */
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
            {FLIGHT_DIRECTION_LABEL[direction]} · 남은 {counts[direction]}편
          </button>
        );
      })}
    </div>
  );
}

/** 오늘(목록 날짜)이 아닌 날로 넘어간 시각에 붙이는 "+1일" 표시. */
function DayMark({ offset }: { offset: number }) {
  if (offset === 0) return null;
  return (
    <span className="ml-0.5 text-xs font-semibold text-warning-text" aria-hidden="true">
      {offset > 0 ? `+${offset}일` : `${offset}일`}
    </span>
  );
}

function daySpeech(offset: number): string {
  if (offset === 0) return '';
  return offset > 0 ? `${offset}일 뒤 ` : `${-offset}일 전 `;
}

function FlightTime({ flight, localDate }: { flight: AirportFlight; localDate: string }) {
  const scheduled = kstClock(flight.scheduled_at);
  const scheduledOffset = kstDayOffset(flight.scheduled_at, localDate);
  if (!flightChanged(flight) || !flight.estimated_at) {
    return (
      <span className="font-semibold tabular-nums text-ink">
        {scheduled}
        <DayMark offset={scheduledOffset} />
        {scheduledOffset !== 0 && <span className="sr-only"> ({daySpeech(scheduledOffset)})</span>}
      </span>
    );
  }
  const estimated = kstClock(flight.estimated_at);
  const estimatedOffset = kstDayOffset(flight.estimated_at, localDate);
  // 보이는 두 시각은 aria-hidden이고 화면 읽기에는 문장 하나만 준다(두 번 읽히지 않게).
  return (
    <span className="flex flex-col leading-tight">
      <span className="text-xs tabular-nums text-muted line-through" aria-hidden="true">
        {scheduled}
        <DayMark offset={scheduledOffset} />
      </span>
      <span className="font-semibold tabular-nums text-ink" aria-hidden="true">
        {estimated}
        <DayMark offset={estimatedOffset} />
      </span>
      <span className="sr-only">
        예정 {daySpeech(scheduledOffset)}
        {scheduled}, 변경 {daySpeech(estimatedOffset)}
        {estimated}
      </span>
    </span>
  );
}

function FlightRow({
  flight,
  localDate,
  testId,
}: {
  flight: AirportFlight;
  localDate: string;
  testId: string;
}) {
  const cancelled = flight.status?.includes('결항') ?? false;
  return (
    <li
      className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-2 py-2 text-sm"
      data-testid={`${testId}-flight`}
      data-flight-number={flight.flight_number}
    >
      <FlightTime flight={flight} localDate={localDate} />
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

function FlightList({
  flights,
  label,
  localDate,
  testId,
  listTestId,
}: {
  flights: AirportFlight[];
  label: string;
  localDate: string;
  testId: string;
  listTestId: string;
}) {
  return (
    <ul className="divide-y divide-hairline" aria-label={label} data-testid={listTestId}>
      {withOccurrenceKeys(flights, (flight) =>
        [flight.direction, flight.flight_number, flight.scheduled_at].join('|'),
      ).map(({ item: flight, key }) => (
        <FlightRow key={key} flight={flight} localDate={localDate} testId={testId} />
      ))}
    </ul>
  );
}

const SECONDARY_BUTTON =
  'focus-ring min-h-11 w-full rounded-sm border border-hairline px-3 text-sm font-semibold text-ink hover:bg-surface-soft';

/**
 * 오늘 운항(출발·도착) — 지난 편은 접고("지난 편 보기"로 펼침) 앞으로의 편 10개, "더 보기"로 10개씩. `nowMs`는 호출부의
 * 분 단위 시계라 시간이 지나면 지난 편이 저절로 접힌다. 시각은 한국 시각이고 목록 날짜가 아닌 날이면 "+1일"을 붙인다.
 * 변경 시각이 있으면 예정 시각에 줄을 긋고 변경 시각을 보인다. 상태 문구는 제공기관 원문이다.
 */
export function AirportFlights({
  data,
  nowMs,
  testId,
}: {
  data: AirportFlightsResponse;
  nowMs: number;
  testId: string;
}) {
  const [direction, setDirection] = useState<FlightDirection>('departure');
  const [limit, setLimit] = useState(FLIGHT_PAGE_SIZE);
  const [showPast, setShowPast] = useState(false);
  const board = flightBoard(data.items, direction, nowMs);
  const counts = {
    departure: flightBoard(data.items, 'departure', nowMs).upcoming.length,
    arrival: flightBoard(data.items, 'arrival', nowMs).upcoming.length,
  };
  const shown = board.upcoming.slice(0, limit);
  const rest = board.upcoming.length - shown.length;
  const label = FLIGHT_DIRECTION_LABEL[direction];
  const notToday = data.local_date !== kstDate(nowMs);
  return (
    <div className="space-y-2">
      <DirectionToggle
        value={direction}
        counts={counts}
        onChange={(next) => {
          setDirection(next);
          setLimit(FLIGHT_PAGE_SIZE);
          setShowPast(false);
        }}
        testId={testId}
      />
      {board.past.length > 0 && (
        <button
          type="button"
          aria-expanded={showPast}
          onClick={() => setShowPast((value) => !value)}
          data-testid={`${testId}-past-toggle`}
          className={SECONDARY_BUTTON}
        >
          {showPast ? `지난 ${label}편 숨기기` : `지난 ${label} ${board.past.length}편 보기`}
        </button>
      )}
      {showPast && board.past.length > 0 && (
        <FlightList
          flights={board.past}
          label={`오늘 지난 ${label}편`}
          localDate={data.local_date}
          testId={testId}
          listTestId={`${testId}-past-list`}
        />
      )}
      {shown.length === 0 ? (
        <p className="text-sm text-muted" data-testid={`${testId}-empty`}>
          오늘 남은 {label}편이 없습니다.
        </p>
      ) : (
        <FlightList
          flights={shown}
          label={`오늘 남은 ${label}편`}
          localDate={data.local_date}
          testId={testId}
          listTestId={`${testId}-list`}
        />
      )}
      {rest > 0 && (
        <button
          type="button"
          onClick={() => setLimit((value) => value + FLIGHT_PAGE_SIZE)}
          data-testid={`${testId}-more`}
          className={SECONDARY_BUTTON}
        >
          더 보기 ({rest}편 남음)
        </button>
      )}
      <p className="text-xs text-muted" data-testid={`${testId}-meta`}>
        {notToday ? `${data.local_date} 운항 목록 · ` : ''}
        {data.collected_at ? `${kstClock(data.collected_at)} 기준` : ''}
        {data.sample ? ' · 시험용 예시 목록' : ''} · 출처: 한국공항공사·인천국제공항공사
      </p>
    </div>
  );
}
