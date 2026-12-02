'use client';

import { InsightSection } from '@/components/map/TransportInsightSection';
import { kstClock } from '@/lib/airportInsights';
import { withOccurrenceKeys } from '@/lib/occurrenceKeys';
import { groupTitle, lineTitle, timetableLines, timetableNotice } from '@/lib/stationTimetable';
import { useStationTimetable } from '@/lib/useTransportPlaceInsights';
import { VirtualTable } from '@kor-travel/ui/virtual-table';
import type {
  RailDeparture,
  RailDestinationGroup,
  RailStationLineRef,
  RailStationTimetableResponse,
} from '@pinvi/schemas';
import { useState } from 'react';

function DepartureTable({ rows, label }: { rows: RailDeparture[]; label: string }) {
  return (
    <VirtualTable
      ariaLabel={label}
      data={rows}
      getRowId={(_row, index) => String(index)}
      virtualized={false}
      columns={[
        {
          id: 'time',
          header: '출발',
          enableSorting: false,
          cell: ({ row: { original } }) => (
            <>{original.departure_time ?? original.arrival_time ?? '-'}</>
          ),
        },
        {
          id: 'destination',
          header: '행선',
          enableSorting: false,
          cell: ({ row: { original } }) => <>{original.destination_name ?? '-'}</>,
        },
        {
          id: 'train',
          header: '열차',
          enableSorting: false,
          cell: ({ row: { original } }) => <>{original.train_number ?? '-'}</>,
        },
      ]}
    />
  );
}

/** 접어 둔 전체 시간표 — 연 뒤에만 표를 그린다(하루 수백 행). */
function FullTimetable({ group, testId }: { group: RailDestinationGroup; testId: string }) {
  const [open, setOpen] = useState(false);
  const title = groupTitle(group);
  return (
    <details data-testid={`${testId}-full`} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="focus-ring min-h-11 cursor-pointer py-2 text-sm font-semibold text-ink">
        전체 시간표 {group.departures.length}회
      </summary>
      {open && <DepartureTable rows={group.departures} label={`${title} 오늘 전체 시간표`} />}
    </details>
  );
}

function NextDepartures({ group, available }: { group: RailDestinationGroup; available: boolean }) {
  const times = group.next_departures
    .map((row) => row.departure_time ?? row.arrival_time)
    .filter((time): time is string => Boolean(time));
  if (!available || times.length === 0) {
    return (
      <p className="text-sm text-muted">
        다음 열차를 계산하지 못했습니다 — 전체 시간표를 참고해 주세요.
      </p>
    );
  }
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="다음 열차">
      {withOccurrenceKeys(times, (time) => time).map(({ item: time, key }, index) => (
        <li
          key={key}
          className={
            index === 0
              ? 'rounded-sm border border-ink px-2 py-1 text-sm font-semibold tabular-nums text-ink'
              : 'rounded-sm border border-hairline px-2 py-1 text-sm tabular-nums text-body'
          }
        >
          {time}
        </li>
      ))}
    </ul>
  );
}

function DestinationGroup({
  group,
  nextAvailable,
  testId,
}: {
  group: RailDestinationGroup;
  nextAvailable: boolean;
  testId: string;
}) {
  const bounds = [
    group.first_time ? `첫차 ${group.first_time}` : null,
    group.last_time ? `막차 ${group.last_time}` : null,
  ].filter(Boolean);
  return (
    <li className="space-y-1.5 py-2" data-testid={`${testId}-group`}>
      <h5 className="text-sm font-semibold text-ink">{groupTitle(group)}</h5>
      {!group.arrival_only && <NextDepartures group={group} available={nextAvailable} />}
      {bounds.length > 0 && <p className="text-xs text-muted">{bounds.join(' · ')}</p>}
      <FullTimetable group={group} testId={testId} />
    </li>
  );
}

function TimetableBody({ data, testId }: { data: RailStationTimetableResponse; testId: string }) {
  const notice = timetableNotice(data);
  return (
    <div className="space-y-1">
      {notice ? (
        <p
          className="text-sm text-muted"
          data-testid={`${testId}-notice`}
          data-status={data.status}
        >
          {notice}
        </p>
      ) : (
        <ul className="divide-y divide-hairline" aria-label="행선지별 열차">
          {withOccurrenceKeys(data.groups, (group) =>
            [group.destination_name ?? '', String(group.arrival_only)].join('|'),
          ).map(({ item: group, key }) => (
            <DestinationGroup
              key={key}
              group={group}
              nextAvailable={data.next_departures_available}
              testId={testId}
            />
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">
        {data.stale ? '24시간 넘게 지난 시간표 · ' : ''}
        {data.collected_at ? `${kstClock(data.collected_at)} 수집 · ` : ''}
        출처: {data.source_name ?? '한국철도기술연구원'}
      </p>
    </div>
  );
}

function LineTimetable({ line, testId }: { line: RailStationLineRef; testId: string }) {
  const { timetable, retry } = useStationTimetable(line.identity_key);
  return (
    <InsightSection
      title={lineTitle(line)}
      state={timetable}
      loadingText="시간표 불러오는 중…"
      errorText="시간표를 잠시 불러올 수 없습니다."
      onRetry={retry}
      testId={testId}
    >
      {(data) => <TimetableBody data={data} testId={testId} />}
    </InsightSection>
  );
}

/**
 * 지하철역 장소 상세(ADR-086) — 노선마다 행선지별 다음 열차 3개·첫차·막차, 접은 전체 시간표. 일반철도·KTX 노선은
 * transport에 역 하나의 시간표 원천이 없어 그리지도 부르지도 않는다(서버가 `timetable_supported=false`로 준다).
 * 예정 시간표이며 실시간 도착 정보가 아니다.
 */
export function StationTimetables({
  lines,
  testId,
}: {
  lines: readonly RailStationLineRef[];
  testId: string;
}) {
  const shown = timetableLines(lines);
  if (shown.length === 0) return null;
  return (
    <div className="space-y-0" data-testid={testId}>
      {shown.map((line) => (
        <div key={line.identity_key} data-identity-key={line.identity_key}>
          <LineTimetable line={line} testId={`${testId}-line`} />
        </div>
      ))}
      <p className="pt-1 text-xs text-muted">예정 시간표이며 실시간 도착 정보가 아닙니다.</p>
    </div>
  );
}
