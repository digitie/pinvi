'use client';

import { kstWeekdayHour, patternCells, type PatternCell } from '@/lib/airportInsights';
import { VirtualTable } from '@kor-travel/ui/virtual-table';
import type { AirportParkingWeekdayRow } from '@pinvi/schemas';
import { useState } from 'react';

/** 단계(0 여유 ~ 4 붐빔) → 칸 색. 회색 농도만 쓴다(색으로만 뜻을 전하지 않는다 — 숫자 표가 같은 내용을 준다). */
const LEVEL_CLASS = [
  'bg-surface-strong',
  'bg-hairline',
  'bg-border-strong',
  'bg-muted-soft',
  'bg-muted',
] as const;

const HOUR_TICKS = [0, 6, 12, 18];

function PatternStrip({
  cells,
  currentHour,
  testId,
}: {
  cells: PatternCell[];
  currentHour: number | null;
  testId: string;
}) {
  return (
    <div aria-hidden="true" data-testid={`${testId}-strip`}>
      <div className="grid grid-cols-[repeat(24,minmax(0,1fr))] gap-px">
        {cells.map((cell) => (
          <div
            key={cell.hour}
            data-level={cell.level ?? 'none'}
            className={`h-6 ${
              cell.level === null
                ? 'border border-dashed border-hairline bg-canvas'
                : LEVEL_CLASS[cell.level]
            } ${cell.hour === currentHour ? 'outline outline-2 outline-ink' : ''}`}
          />
        ))}
      </div>
      <div className="mt-1 grid grid-cols-4 text-xs text-muted">
        {HOUR_TICKS.map((hour) => (
          <span key={hour}>{hour}시</span>
        ))}
      </div>
    </div>
  );
}

function WeekdayPicker({
  rows,
  value,
  today,
  onChange,
  testId,
}: {
  rows: readonly AirportParkingWeekdayRow[];
  value: number;
  today: number;
  onChange: (weekday: number) => void;
  testId: string;
}) {
  return (
    <div
      role="group"
      aria-label="요일"
      className="flex flex-wrap gap-1"
      data-testid={`${testId}-weekdays`}
    >
      {rows.map((row) => (
        <button
          key={row.weekday}
          type="button"
          aria-pressed={row.weekday === value}
          onClick={() => onChange(row.weekday)}
          className={
            row.weekday === value
              ? 'focus-ring min-h-11 min-w-11 rounded-sm border border-ink bg-ink px-2 text-sm font-semibold text-on-primary'
              : 'focus-ring min-h-11 min-w-11 rounded-sm border border-hairline px-2 text-sm text-ink hover:bg-surface-soft'
          }
        >
          {row.weekday_name}
          {row.weekday === today && <span className="sr-only">(오늘)</span>}
        </button>
      ))}
    </div>
  );
}

function PatternTable({ cells, dayName }: { cells: PatternCell[]; dayName: string }) {
  return (
    <VirtualTable
      ariaLabel={`${dayName}요일 시간대별 주차장당 평균 여유 면`}
      data={cells}
      getRowId={(cell) => String(cell.hour)}
      virtualized={false}
      columns={[
        {
          id: 'hour',
          header: '시각',
          enableSorting: false,
          cell: ({ row: { original: cell } }) => <>{cell.hour}시</>,
        },
        {
          id: 'value',
          header: '평균 여유(주차장당)',
          enableSorting: false,
          meta: { align: 'right' },
          cell: ({ row: { original: cell } }) => (
            <>{cell.value === null ? '관측 없음' : `${Math.round(cell.value)}면`}</>
          ),
        },
      ]}
    />
  );
}

/**
 * 주차 통계 — 요일·시간대별 평균 여유(최근 N일 사전집계). 기본은 오늘 요일이고 지금 시각 칸에 테두리를 두른다(오늘
 * 행의 지금 이후 칸 = 오늘 남은 시간 전망). 값은 **주차장 관측 하나당** 평균이라 공항 합계가 아니다 — 같은 공항
 * 안에서 어느 때가 여유로운지 비교하는 데 쓴다. 숫자 표는 접어 둔다.
 */
export function ParkingPattern({
  rows,
  historyDays,
  nowMs,
  testId,
}: {
  rows: readonly AirportParkingWeekdayRow[];
  historyDays: number;
  /** 호출부의 분 단위 시계 — 시가 바뀌면 테두리 칸도 따라간다. */
  nowMs: number;
  testId: string;
}) {
  const now = kstWeekdayHour(nowMs);
  const initial = rows.some((row) => row.weekday === now.weekday)
    ? now.weekday
    : (rows[0]?.weekday ?? 0);
  const [weekday, setWeekday] = useState(initial);
  const row = rows.find((candidate) => candidate.weekday === weekday);
  if (!row) return null;
  const cells = patternCells(row, rows);
  return (
    <div className="space-y-2 border-t border-hairline pt-3" data-testid={testId}>
      <h4 className="text-sm font-semibold text-ink">주차 통계 — 요일·시간대별 여유</h4>
      <WeekdayPicker
        rows={rows}
        value={weekday}
        today={now.weekday}
        onChange={setWeekday}
        testId={testId}
      />
      <PatternStrip
        cells={cells}
        currentHour={weekday === now.weekday ? now.hour : null}
        testId={testId}
      />
      <p className="text-xs text-muted">
        진할수록 붐빕니다(최근 {historyDays}일, 주차장 관측 하나당 평균 여유 면)
        {weekday === now.weekday ? ' · 테두리 칸이 지금' : ''}
      </p>
      <details data-testid={`${testId}-table`}>
        <summary className="focus-ring min-h-11 cursor-pointer py-2 text-sm font-semibold text-ink">
          {row.weekday_name}요일 시간대별 숫자 보기
        </summary>
        <PatternTable cells={cells} dayName={row.weekday_name} />
      </details>
    </div>
  );
}
