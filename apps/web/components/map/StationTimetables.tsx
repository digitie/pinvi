'use client';

import { InsightRetry } from '@/components/map/FuelStationGrades';
import { DETAIL_ACTION_CLASS } from '@/components/map/PlaceDetailParts';
import { StationAmenities } from '@/components/map/StationAmenities';
import { StationNeighbors } from '@/components/map/StationNeighbors';
import { withOccurrenceKeys } from '@/lib/occurrenceKeys';
import { railLineStyle } from '@/lib/railLineStyle';
import {
  collectedLabel,
  groupTitle,
  hasDeparted,
  lineOption,
  lineTitle,
  minutesUntil,
  timetableNotice,
  waitLabel,
} from '@/lib/stationTimetable';
import { useNowTick } from '@/lib/useNowTick';
import type { StationTrail } from '@/lib/useStationTrail';
import { useStationLine } from '@/lib/useTransportPlaceInsights';
import { VirtualTable } from '@kor-travel/ui/virtual-table';
import type {
  RailDeparture,
  RailDestinationGroup,
  RailStationDetailResponse,
  RailStationLineRef,
  RailStationTimetableResponse,
} from '@pinvi/schemas';
import { CalendarClock } from 'lucide-react';
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';

/**
 * 열린 동안 시간표를 다시 부르는 간격 — 다음 열차는 서버가 부른 때 계산한다. 도시철도 배차가 수 분이라 1분이면
 * 떠난 열차가 오래 남지 않는다(서버 캐시도 60초다). 탭이 숨어 있으면 부르지 않는다(`useNowTick`).
 */
const TIMETABLE_REFRESH_MS = 60_000;
/** 방향 카드에 보이는 다음 열차 수. 나머지는 전체 시간표에 있다. */
const CARD_DEPARTURES = 2;

/** 표의 시각 칸 — 도착 전용 묶음은 "도착", 그 밖은 "출발"이고 서로 대신 채우지 않는다(없으면 "—"). */
function DepartureTable({
  rows,
  label,
  arrivalOnly,
}: {
  rows: RailDeparture[];
  label: string;
  arrivalOnly: boolean;
}) {
  return (
    <VirtualTable
      ariaLabel={label}
      data={rows}
      getRowId={(_row, index) => String(index)}
      virtualized={false}
      columns={[
        {
          id: 'time',
          header: arrivalOnly ? '도착' : '출발',
          enableSorting: false,
          cell: ({ row: { original } }) => (
            <>{(arrivalOnly ? original.arrival_time : original.departure_time) ?? '—'}</>
          ),
        },
        {
          id: 'destination',
          header: '행선',
          enableSorting: false,
          cell: ({ row: { original } }) => <>{original.destination_name ?? '—'}</>,
        },
        {
          id: 'train',
          header: '열차',
          enableSorting: false,
          cell: ({ row: { original } }) => <>{original.train_number ?? '—'}</>,
        },
      ]}
    />
  );
}

function NextDepartures({
  group,
  available,
  fetchedAt,
  nowMs,
}: {
  group: RailDestinationGroup;
  available: boolean;
  fetchedAt: number;
  nowMs: number;
}) {
  const answered = group.next_departures
    .map((row) => row.departure_time)
    .filter((time): time is string => Boolean(time));
  const times = answered
    .filter((time) => !hasDeparted(time, fetchedAt, nowMs))
    .slice(0, CARD_DEPARTURES);
  // 받은 열차가 모두 떠났는데 다시 부르지 못한 동안에는 운행이 끝났는지 알 수 없다.
  if (!available || (answered.length > 0 && times.length === 0))
    return <p className="text-sm text-muted">전체 시간표를 확인해 주세요.</p>;
  if (times.length === 0) return <p className="text-sm text-muted">오늘 운행이 끝났어요.</p>;
  return (
    <ul aria-label="다음 열차" className="tabular-nums">
      {withOccurrenceKeys(times, (time) => time).map(({ item: time, key }, index) => {
        const wait = waitLabel(minutesUntil(time, nowMs));
        return (
          <li
            key={key}
            className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm text-muted"
          >
            <span
              className={index === 0 ? 'whitespace-nowrap text-xl font-bold text-ink' : undefined}
            >
              {time}
            </span>
            {wait && <span>{wait}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** 행선지 하나의 카드 — 다음 열차 두 편과 첫차·막차. 이 역이 종착인 묶음은 다음 열차가 없다. */
function DirectionCard({
  group,
  nextAvailable,
  fetchedAt,
  nowMs,
  testId,
}: {
  group: RailDestinationGroup;
  nextAvailable: boolean;
  fetchedAt: number;
  nowMs: number;
  testId: string;
}) {
  const bounds = [
    group.first_time ? `첫차 ${group.first_time}` : null,
    group.last_time ? `막차 ${group.last_time}` : null,
  ].filter(Boolean);
  return (
    <li
      className="min-w-0 space-y-1 bg-canvas p-3 @min-[15rem]:last:odd:col-span-2"
      data-testid={`${testId}-group`}
    >
      <h4 className="text-sm font-semibold text-ink">{groupTitle(group)}</h4>
      {!group.arrival_only && (
        <NextDepartures
          group={group}
          available={nextAvailable}
          fetchedAt={fetchedAt}
          nowMs={nowMs}
        />
      )}
      {bounds.length > 0 && <p className="text-xs text-muted tabular-nums">{bounds.join(' · ')}</p>}
    </li>
  );
}

function directionKeys(groups: readonly RailDestinationGroup[]) {
  return withOccurrenceKeys(groups, (group) =>
    [group.destination_name ?? '', String(group.arrival_only)].join('|'),
  );
}

function DirectionCards({
  data,
  fetchedAt,
  nowMs,
  testId,
}: {
  data: RailStationTimetableResponse;
  fetchedAt: number;
  nowMs: number;
  testId: string;
}) {
  const notice = timetableNotice(data);
  return (
    <div className="@container space-y-2">
      {notice ? (
        <p
          className="text-sm text-muted"
          data-testid={`${testId}-notice`}
          data-status={data.status}
        >
          {notice}
        </p>
      ) : (
        <ul
          className="grid gap-px overflow-hidden rounded-md border border-hairline bg-hairline @min-[15rem]:grid-cols-2"
          aria-label="행선지별 열차"
        >
          {directionKeys(data.groups).map(({ item: group, key }) => (
            <DirectionCard
              key={key}
              group={group}
              nextAvailable={data.next_departures_available}
              fetchedAt={fetchedAt}
              nowMs={nowMs}
              testId={testId}
            />
          ))}
        </ul>
      )}
      <p className="text-xs text-muted" data-testid={`${testId}-meta`}>
        {[
          notice ? null : '시간표 기준 예정 시각 · 실시간 아님',
          data.stale ? '오래된 시간표' : null,
          collectedLabel(data.collected_at, nowMs),
          `출처: ${data.source_name ?? '한국철도기술연구원'}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </div>
  );
}

/** "전체 시간표" 버튼을 누른 뒤에만 그린다(하루 수백 행). 행선지마다 표 하나다. */
function FullTimetable({ groups, id }: { groups: RailDestinationGroup[]; id: string }) {
  return (
    <section id={id} aria-label="전체 시간표" className="space-y-4" data-testid="station-timetable">
      {directionKeys(groups).map(({ item: group, key }) => (
        <div key={key} className="space-y-1">
          <h4 className="text-sm font-semibold text-ink">
            {groupTitle(group)} {group.departures.length}회
          </h4>
          <DepartureTable
            rows={group.departures}
            label={`${groupTitle(group)} 오늘 전체 시간표`}
            arrivalOnly={group.arrival_only}
          />
        </div>
      ))}
    </section>
  );
}

/**
 * 노선 이름 표시. 노선이 하나면 역 이름 옆에, 여럿이면 노선 전환 버튼에 쓴다. 바탕은 노선 색이고 모르면 검은색이다.
 */
export function StationLineMark({ lines }: { lines: readonly RailStationLineRef[] }) {
  if (lines.length !== 1) return null;
  return (
    <span
      className="shrink-0 rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-canvas"
      style={railLineStyle(lines[0]!.identity_key).fill}
      data-testid="station-line-mark"
    >
      {lines[0]!.line_name?.trim() || lineTitle(lines[0]!)}
    </span>
  );
}

function LineSwitcher({
  lines,
  current,
  onSelect,
}: {
  lines: readonly RailStationLineRef[];
  current: string;
  onSelect: (identityKey: string) => void;
}) {
  if (lines.length < 2) return null;
  return (
    <div role="group" aria-label="노선" className="flex flex-wrap gap-2">
      {lines.map((line) => {
        const pressed = line.identity_key === current;
        const style = pressed ? railLineStyle(line.identity_key) : {};
        return (
          <button
            key={line.identity_key}
            type="button"
            aria-pressed={pressed}
            style={{ ...style.fill, ...style.border }}
            onClick={() => onSelect(line.identity_key)}
            className="focus-ring min-h-12 rounded-full border border-border-strong bg-canvas px-3 text-sm font-semibold text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-canvas"
          >
            {lineOption(line, lines)}
          </button>
        );
      })}
    </div>
  );
}

/** 고른 노선의 조회 상태 한 가지 — 불러오는 중, 시간표 없음, 실패, 방향 카드. */
function LineTimetable({
  state,
  fetchedAt,
  nowMs,
  testId,
  onRetry,
  headingRef,
}: {
  state: ReturnType<typeof useStationLine>['state'];
  fetchedAt: number | null;
  nowMs: number;
  testId: string;
  onRetry: () => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  if (state === undefined)
    return (
      <p className="text-sm text-muted" role="status" data-testid={`${testId}-loading`}>
        시간표 불러오는 중…
      </p>
    );
  if (state.state === 'unavailable')
    return (
      <p className="text-sm text-muted" data-testid={`${testId}-notice`}>
        이 노선은 시간표가 없어요.
      </p>
    );
  if (state.state === 'error')
    return (
      <InsightRetry
        message="시간표를 잠시 불러올 수 없습니다."
        retryAfter={state.retryAfter}
        onRetry={onRetry}
        testId={`${testId}-error`}
        focusAfterRetry={headingRef}
      />
    );
  if (state.state !== 'ok') return null;
  return (
    <DirectionCards
      data={state.data}
      fetchedAt={fetchedAt ?? nowMs}
      nowMs={nowMs}
      testId={testId}
    />
  );
}

/** 카드와 전체 시간표에 보일 묶음. 안내만 보일 때는 비어 있다. */
function shownGroups(state: ReturnType<typeof useStationLine>['state']): RailDestinationGroup[] {
  return state?.state === 'ok' && timetableNotice(state.data) === null ? state.data.groups : [];
}

export interface StationTimetablesProps {
  /** 시간표가 있는 노선(`timetableLines`). */
  lines: readonly RailStationLineRef[];
  /** 대표 노선 — 마커가 가리키는 역. 없으면 첫 노선. */
  initialLineKey?: string;
  testId: string;
  /** 방향 카드 아래의 동작 줄. 시간표가 있으면 "전체 시간표" 버튼을 넘긴다. */
  actions: (timetableButton: ReactNode) => ReactNode;
  /** 옆 역으로 옮겨 간 길. 따라온 노선이 이 역에 있으면 그 노선을 연다. 없으면 역 이름만 보인다. */
  trail?: StationTrail;
}

/** 고른 노선. 처음에는 따라온 노선이고, 이 역에 없으면 대표 노선이다. */
function useSelectedLine(
  lines: readonly RailStationLineRef[],
  initialLineKey: string | undefined,
  trail: StationTrail | undefined,
) {
  const [selected, setSelected] = useState(() =>
    lines.some((item) => item.identity_key === trail?.lineKey) ? trail?.lineKey : initialLineKey,
  );
  return {
    line: lines.find((item) => item.identity_key === selected) ?? lines[0] ?? null,
    selectLine: (identityKey: string) => {
      setSelected(identityKey);
      trail?.chooseLine(identityKey);
    },
  };
}

/**
 * 앞뒤 역 띠. 늦게 온 띠는 이미 보이는 카드를 밀므로 넣지 않는다. 옮겨 온 역은 앞뒤 역이 있을 것이므로, 늦으면 이 역만 있는
 * 띠를 먼저 그리고 온 뒤에 이름을 채운다.
 */
function LineNeighbors({
  identityKey,
  detail,
  late,
  trail,
  testId,
}: {
  identityKey: string;
  detail: RailStationDetailResponse | null;
  late: boolean;
  trail?: StationTrail;
  testId: string;
}) {
  if (late && !trail?.current) return null;
  return (
    <StationNeighbors
      identityKey={identityKey}
      detail={detail}
      reserved={late}
      onStation={trail?.open}
      testId={testId}
    />
  );
}

/**
 * 지하철역 장소 상세(ADR-086) — 고른 노선 하나의 앞뒤 역, 행선지별 카드(다음 열차·첫차·막차)와 전체 시간표. 고른 노선만
 * 부르고, 열린 동안 1분마다(탭이 다시 보일 때도) 다시 부른다(앞 응답은 새 응답이 올 때까지 남는다).
 */
export function StationTimetables({
  lines,
  initialLineKey,
  testId,
  actions,
  trail,
}: StationTimetablesProps) {
  const { line, selectLine } = useSelectedLine(lines, initialLineKey, trail);
  const [full, setFull] = useState(false);
  const regionId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nowMs = useNowTick(TIMETABLE_REFRESH_MS);
  const { state, fetchedAt, retry, neighbors, late, amenities } = useStationLine(
    line?.identity_key ?? null,
    Math.floor(nowMs / TIMETABLE_REFRESH_MS),
  );
  // 기능이 꺼졌거나 하나뿐인 노선에 시간표가 없으면 칸을 두지 않는다. 노선이 여럿이면 다른 노선을 고를 수 있게 남긴다.
  const hidden =
    !line || state?.state === 'disabled' || (state?.state === 'unavailable' && lines.length < 2);
  const facilities = <StationAmenities amenities={amenities} testId={`${testId}-amenities`} />;
  if (hidden)
    return (
      <>
        {actions(null)}
        {facilities}
      </>
    );
  const groups = shownGroups(state);
  const button = groups.length > 0 && (
    <button
      type="button"
      className={DETAIL_ACTION_CLASS}
      aria-expanded={full}
      aria-controls={regionId}
      onClick={() => setFull(!full)}
      data-testid="station-timetable-toggle"
    >
      <CalendarClock className="size-4" aria-hidden="true" />
      전체 시간표
    </button>
  );
  return (
    <div className="space-y-3">
      <section
        className="space-y-3"
        aria-label={`${lineTitle(line)} 시간표`}
        aria-busy={state === undefined || undefined}
        data-testid={testId}
        data-identity-key={line.identity_key}
        data-state={state?.state ?? 'loading'}
      >
        <h3 ref={headingRef} tabIndex={-1} className="sr-only">
          {lineTitle(line)} 시간표
        </h3>
        <LineSwitcher lines={lines} current={line.identity_key} onSelect={selectLine} />
        <LineNeighbors
          identityKey={line.identity_key}
          detail={neighbors}
          late={late}
          trail={trail}
          testId={`${testId}-neighbors`}
        />
        <LineTimetable
          state={state}
          fetchedAt={fetchedAt}
          nowMs={nowMs}
          testId={testId}
          onRetry={retry}
          headingRef={headingRef}
        />
      </section>
      {actions(button)}
      {full && groups.length > 0 && <FullTimetable groups={groups} id={regionId} />}
      {facilities}
    </div>
  );
}
