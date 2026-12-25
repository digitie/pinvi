'use client';

import { InsightRetry } from '@/components/map/FuelStationGrades';
import { DETAIL_ACTION_CLASS } from '@/components/map/PlaceDetailParts';
import { kstClock, kstDate } from '@/lib/airportInsights';
import {
  cancelledLabel,
  fareLabel,
  ferryCollectedLabel,
  ferryDays,
  ferryIslands,
  forecastLabel,
  isCancelled,
  laterLabel,
  type FerryIsland,
} from '@/lib/ferryTimetable';
import { withOccurrenceKeys } from '@/lib/occurrenceKeys';
import { waitLabel } from '@/lib/stationTimetable';
import type { InsightState } from '@/lib/useFuelStationInsights';
import { useNowTick } from '@/lib/useNowTick';
import { useFerryTimetable } from '@/lib/useTransportPlaceInsights';
import type { FerryDeparture, FerryTimetableResponse } from '@pinvi/schemas';
import { CalendarClock } from 'lucide-react';
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';

/** "N분 뒤"와 지난 배를 다시 셈하는 간격. 시간표는 하루 단위라 다시 부르지 않는다. */
const NOW_TICK_MS = 30_000;
/** 처음에 보이는 목적지 카드 수. */
const FIRST_ISLANDS = 6;
/** 배 한 편에서 처음에 보이는 목적지 수. */
const FIRST_DESTINATIONS = 4;

/** 초를 버린 분 — 12:00 배는 11:59 내내 1분 뒤다. */
const minuteOf = (ms: number) => Math.floor(ms / 60_000);

type Timetable = InsightState<FerryTimetableResponse> | undefined;

/** 결항한 배. 색만으로 구별하지 않게 "결항"을 글자로 적는다. */
function CancelledBoats({ cancelled }: { cancelled: FerryIsland['cancelled'] }) {
  return (
    <p className="text-sm text-muted tabular-nums">
      <span className="font-semibold text-error-text">결항</span> {cancelledLabel(cancelled)}
    </p>
  );
}

function IslandCard({ island, nowMs }: { island: FerryIsland; nowMs: number }) {
  const [next, ...later] = island.left;
  return (
    <li className="min-w-0 space-y-1 bg-canvas p-3 last:odd:col-span-2">
      <h4 className="text-sm font-semibold text-ink">{island.name}</h4>
      {next ? (
        <>
          <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm text-muted tabular-nums">
            <span className="text-xl font-bold text-ink">{next.time}</span>{' '}
            <span>{waitLabel(minuteOf(next.at) - minuteOf(nowMs))}</span>
          </p>
          <p className="text-sm text-muted tabular-nums">{laterLabel(later)}</p>
          <p className="text-xs text-muted tabular-nums">{fareLabel(island.fare)}</p>
          {island.cancelled.length > 0 && <CancelledBoats cancelled={island.cancelled} />}
        </>
      ) : island.cancelled.length > 0 ? (
        <CancelledBoats cancelled={island.cancelled} />
      ) : (
        <p className="text-sm text-muted">오늘 남은 배가 없어요.</p>
      )}
    </li>
  );
}

function IslandCards({ islands, nowMs }: { islands: readonly FerryIsland[]; nowMs: number }) {
  const [all, setAll] = useState(false);
  const rest = islands.length - FIRST_ISLANDS;
  return (
    <>
      <ul
        className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-hairline bg-hairline"
        aria-label="목적지별 다음 배"
      >
        {(all ? islands : islands.slice(0, FIRST_ISLANDS)).map((island) => (
          <IslandCard key={island.name} island={island} nowMs={nowMs} />
        ))}
      </ul>
      {rest > 0 && (
        <button
          type="button"
          className={DETAIL_ACTION_CLASS}
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? `목적지 ${FIRST_ISLANDS}곳만 보기` : `목적지 ${rest}곳 더 보기`}
        </button>
      )}
    </>
  );
}

/** 오늘 탈 배가 없을 때의 말. 남은 배가 있으면 null. */
function emptyLabel(
  first: FerryIsland | undefined,
  anyCancelled: boolean,
  allCancelled: boolean,
): string | null {
  if (!first) return '오늘은 등록된 배편이 없어요.';
  if (first.left.length > 0) return null;
  if (allCancelled) return '오늘 배가 모두 결항이에요.';
  if (first.cancelled.length > 0) return '오늘 남은 배가 모두 결항이에요.';
  return anyCancelled ? '오늘 남은 배가 없어요.' : '오늘 배가 모두 떠났어요.';
}

function cancelNotice(anyCancelled: boolean, allCancelled: boolean): string {
  if (allCancelled) return '다시 운항하는지는 선사에 확인해 주세요.';
  return anyCancelled
    ? '결항 표시가 없는 배도 출발 전에 선사에 확인해 주세요.'
    : '결항은 출발 전에 선사에 확인해 주세요.';
}

/** 오늘 탈 수 있는 배. 배가 없는 것과 시간표를 받지 못한 것을 다르게 적는다. */
function TodayBoats({ data, nowMs }: { data: FerryTimetableResponse; nowMs: number }) {
  if (data.status === 'not_collected')
    return (
      <p className="text-sm text-muted">
        오늘 시간표를 아직 받지 못했어요. 배가 있는지는 선사에 확인해 주세요.
      </p>
    );
  const islands = ferryIslands(data.departures, nowMs);
  const anyCancelled = data.departures.some(isCancelled);
  const allCancelled = anyCancelled && data.departures.every(isCancelled);
  const first = islands[0];
  const empty = emptyLabel(first, anyCancelled, allCancelled);
  return (
    <>
      {empty && (
        <p className="text-sm text-muted">{empty} 다른 날은 전체 시간표에서 볼 수 있어요.</p>
      )}
      {first && (!empty || first.cancelled.length > 0) && (
        <IslandCards islands={islands} nowMs={nowMs} />
      )}
      <p className="text-sm text-ink">{cancelNotice(anyCancelled, allCancelled)}</p>
      <p className="text-xs text-muted">
        {[
          islands.length > 0 && '예정 시각 · 실시간 아님',
          ferryCollectedLabel(data, nowMs),
          forecastLabel(data, nowMs),
          '출처: 공공데이터포털',
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </>
  );
}

function DepartureRow({ departure, nowMs }: { departure: FerryDeparture; nowMs: number }) {
  const [all, setAll] = useState(false);
  const gone = Date.parse(departure.departure_time) <= nowMs;
  const cancelled = isCancelled(departure);
  const dim = gone || cancelled;
  const { destinations } = departure;
  const rest = destinations.length - FIRST_DESTINATIONS;
  return (
    <li className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 px-3 py-2.5">
      <div className="tabular-nums">
        <p className={`text-sm ${dim ? 'text-muted' : 'font-semibold text-ink'}`}>
          {cancelled ? (
            <s>{kstClock(departure.departure_time)}</s>
          ) : (
            kstClock(departure.departure_time)
          )}
          {gone && <span className="sr-only"> 지난 배</span>}
        </p>
        {departure.vessel_name && <p className="text-xs text-muted">{departure.vessel_name}</p>}
      </div>
      <div>
        {cancelled && (
          <p className="text-sm text-muted">
            <span className="font-semibold text-error-text">결항</span>
            {departure.forecast_reason && ` · ${departure.forecast_reason}`}
          </p>
        )}
        <ul className={`text-sm ${dim ? 'text-muted' : 'text-ink'}`} aria-label="목적지와 요금">
          {withOccurrenceKeys(
            all ? destinations : destinations.slice(0, FIRST_DESTINATIONS),
            ({ port_name: name }) => name,
          ).map(({ item, key }) => (
            <li key={key} className="flex flex-wrap justify-between gap-x-2 tabular-nums">
              <span>{item.port_name}</span>{' '}
              <span className="ml-auto text-muted">{fareLabel(item.fare_krw)}</span>
            </li>
          ))}
        </ul>
        {rest > 0 && (
          <button
            type="button"
            className="focus-ring min-h-11 rounded-sm text-sm font-semibold text-ink underline underline-offset-2"
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {all ? `목적지 ${FIRST_DESTINATIONS}곳만 보기` : `목적지 ${rest}곳 더 보기`}
          </button>
        )}
      </div>
    </li>
  );
}

/** 고른 날의 배 모두. */
function DayBoats({ data, nowMs }: { data: FerryTimetableResponse; nowMs: number }) {
  if (data.departures.length === 0)
    return (
      <p className="text-sm text-muted" role="status">
        {data.status === 'not_collected'
          ? '이날 시간표를 아직 받지 못했어요. 배가 있는지는 선사에 확인해 주세요.'
          : '이날은 등록된 배편이 없어요.'}
      </p>
    );
  return (
    <>
      <ul
        className="divide-y divide-hairline rounded-md border border-hairline"
        aria-label="배 시간표"
      >
        {withOccurrenceKeys(data.departures, (departure) =>
          [departure.departure_time, departure.vessel_name].join('|'),
        ).map(({ item, key }) => (
          <DepartureRow key={key} departure={item} nowMs={nowMs} />
        ))}
      </ul>
      {data.stale && <p className="text-xs text-muted">{ferryCollectedLabel(data, nowMs)}</p>}
    </>
  );
}

/** 불러오는 중과 실패를 그리고, 받은 시간표는 `children`에 넘긴다. */
function TimetableState({
  state,
  onRetry,
  headingRef,
  testId,
  children,
}: {
  state: Timetable;
  onRetry: () => void;
  /** 다시 시도하면 버튼이 사라지므로 초점을 이 제목으로 옮긴다. */
  headingRef: RefObject<HTMLHeadingElement | null>;
  testId: string;
  children: (data: FerryTimetableResponse) => ReactNode;
}) {
  if (state === undefined)
    return (
      <p className="text-sm text-muted" role="status">
        시간표 불러오는 중…
      </p>
    );
  if (state.state === 'ok') return children(state.data);
  if (state.state === 'error')
    return (
      <InsightRetry
        message="시간표를 받지 못했어요."
        retryAfter={state.retryAfter}
        onRetry={onRetry}
        testId={`${testId}-error`}
        focusAfterRetry={headingRef}
      />
    );
  return (
    <p className="text-sm text-muted">
      시간표를 받지 못했어요. 배가 있는지는 선사에 확인해 주세요.
    </p>
  );
}

/** "전체 시간표" — 오늘부터 7일 가운데 하루의 배 모두. 오늘 것은 이미 받은 시간표를 쓴다. */
function FullTimetable({
  id,
  portKey,
  today,
  nowMs,
  testId,
}: {
  id: string;
  portKey: string;
  today: FerryTimetableResponse;
  nowMs: number;
  testId: string;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const days = ferryDays(nowMs);
  // 자정을 넘겨 고른 날이 지났으면 오늘로 돌아온다.
  const day = days.find(({ date }) => date === picked) ?? days[0]!;
  const isToday = day.date === today.service_date;
  const [other, retry] = useFerryTimetable(isToday ? null : portKey, day.date);
  const state: Timetable = isToday ? { state: 'ok', data: today } : other;
  return (
    <section
      id={id}
      aria-label="전체 시간표"
      aria-busy={state === undefined || undefined}
      className="space-y-2"
      data-testid={`${testId}-full`}
    >
      <h4 ref={headingRef} tabIndex={-1} className="text-sm font-semibold text-ink">
        전체 시간표
      </h4>
      <div
        role="group"
        aria-label="날짜"
        className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:none]"
      >
        {days.map(({ date, label }) => (
          <button
            key={date}
            type="button"
            aria-pressed={date === day.date}
            onClick={() => setPicked(date)}
            className="focus-ring min-h-11 shrink-0 rounded-full border border-border-strong bg-canvas px-3 text-sm font-semibold text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-canvas"
          >
            {label}
          </button>
        ))}
      </div>
      <TimetableState
        key={day.date}
        state={state}
        onRetry={retry}
        headingRef={headingRef}
        testId={`${testId}-full`}
      >
        {(data) => <DayBoats data={data} nowMs={nowMs} />}
      </TimetableState>
    </section>
  );
}

/**
 * 여객선 항구 상세(ADR-086) — 목적지별 다음 배와 오늘 남은 배, 펼치면 하루 전체 시간표. 결항은 그날 아침 운항예보가 결항이라고 한
 * 배에만 적고, 모르는 배는 아무 말도 하지 않는다. 시간표를 받지 못하면 받지 못했다고 적는다.
 */
export function FerryTimetables({
  portKey,
  testId,
  actions,
}: {
  portKey: string;
  testId: string;
  /** 카드 아래의 동작 줄. 시간표를 받았으면 "전체 시간표" 버튼을 넘긴다. */
  actions: (timetableButton: ReactNode) => ReactNode;
}) {
  const [full, setFull] = useState(false);
  const regionId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nowMs = useNowTick(NOW_TICK_MS);
  const [state, retry] = useFerryTimetable(portKey, kstDate(nowMs));
  if (state?.state === 'disabled') return actions(null);
  const today = state?.state === 'ok' ? state.data : null;
  const button = today && (
    <button
      type="button"
      className={DETAIL_ACTION_CLASS}
      aria-expanded={full}
      aria-controls={regionId}
      onClick={() => setFull(!full)}
      data-testid={`${testId}-toggle`}
    >
      <CalendarClock className="size-4" aria-hidden="true" />
      전체 시간표
    </button>
  );
  return (
    <div className="space-y-3">
      <section
        className="space-y-2"
        aria-label="배 시간표"
        aria-busy={state === undefined || undefined}
        data-testid={testId}
        data-state={state?.state ?? 'loading'}
      >
        <h3 ref={headingRef} tabIndex={-1} className="sr-only">
          배 시간표
        </h3>
        <TimetableState state={state} testId={testId} onRetry={retry} headingRef={headingRef}>
          {(data) => <TodayBoats data={data} nowMs={nowMs} />}
        </TimetableState>
      </section>
      {actions(button)}
      {full && today && (
        <FullTimetable
          id={regionId}
          portKey={portKey}
          today={today}
          nowMs={nowMs}
          testId={testId}
        />
      )}
    </div>
  );
}
