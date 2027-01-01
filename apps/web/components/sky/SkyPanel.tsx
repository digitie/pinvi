'use client';

import {
  DetailSheet,
  DetailSheetBody,
  DetailSheetClose,
  DetailSheetHandle,
  DetailSheetHeader,
  DetailSheetTitle,
} from '@kor-travel/ui/detail-sheet';
import { useDetailSheetSwipe } from '@kor-travel/ui/sheet-swipe';
import {
  addSkyDays,
  arrivalText,
  clampMinute,
  isSkyDate,
  koreanDay,
  minuteOf,
  moonDayNote,
  moonFacts,
  SKY_AT_PLACE_NOTE,
  SKY_BODY_NAME,
  SKY_COLORS,
  SKY_FIRST_DATE,
  SKY_GROUND_NOTE,
  SKY_LAST_DATE,
  SKY_YEAR_NOTE,
  skyClock,
  skyClockAt,
  skyDateLabel,
  skyMoments,
  skyNow,
  skyPartTime,
  sunParts,
  trackOf,
  turnAt,
  type MoonPhase,
  type SkyBody,
  type SkyDay,
  type SkyReading,
} from '@pinvi/domain';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  List,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { useId, useState, type CSSProperties } from 'react';
import {
  HEADING_PROBLEM,
  turnOffHeading,
  turnOnHeading,
  useHeadingState,
} from '@/lib/deviceHeading';
import { DESKTOP_LAYOUT_QUERY, useMobileWebLayout } from '@/lib/useMobileWebLayout';
import { HeadingIcon, useCompassDevice, useTrueHeading } from './Heading';
import { MoonPicture } from './MoonPicture';
import type { SkyTarget, SkyTripDay } from './SkyContext';

const PLACEMENT = {
  '--kt-detail-left': 'var(--map-detail-left, 16px)',
  '--kt-detail-width': '390px',
  '--kt-detail-peek': '58dvh',
  '--kt-detail-full': 'calc(100dvh - 4rem)',
} as CSSProperties;
const PILL =
  'focus-ring inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-surface-strong px-3.5 py-1.5 text-sm font-semibold text-ink hover:bg-hairline';
const PICKED = 'aria-pressed:bg-picked aria-pressed:text-on-picked';

/**
 * 시각 막대의 손잡이. 해나 달이 떠 있지 않으면 흐린 색이다. 달의 밝은 면(`MoonPicture`)과 밤하늘의 색은 토큰에 없고 이
 * 그림에서만 쓰므로 여기 둔다.
 */
const UP_DOT = { sun: SKY_COLORS.sun.dot, moon: '#f6efd2' };
const DOWN_DOT = '#cfd6e6';

export interface SkyMoment {
  date: string;
  minute: number;
}
interface SkyPanelProps {
  target: SkyTarget;
  /** 계획한 도착 시각 */
  arrival: Date | null;
  days: readonly SkyTripDay[];
  body: SkyBody;
  onBody: (body: SkyBody) => void;
  moment: SkyMoment;
  onMoment: (moment: SkyMoment) => void;
  day: SkyDay;
  now: SkyReading;
  /** 보는 방향을 현재 위치가 아니라 이 장소에 그렸다. */
  atPlace: boolean;
  phase: MoonPhase;
  band: boolean;
  onBand: (band: boolean) => void;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onClose: () => void;
}

export function SkyPanel(props: SkyPanelProps) {
  const { target, body, onBody, expanded, onExpandedChange, onClose } = props;
  const mobile = useMobileWebLayout();
  const swipe = useDetailSheetSwipe({
    contentKey: 'sky',
    enabled: mobile,
    expanded,
    fullHeight: () => window.innerHeight - 64,
    onExpandedChange,
    onClose,
  });
  const other = body === 'sun' ? 'moon' : 'sun';
  return (
    <DetailSheet
      {...swipe}
      open
      dockedQuery={DESKTOP_LAYOUT_QUERY}
      finalFocus={target.returnFocus}
      aria-label={`${SKY_BODY_NAME[body]} 방향, ${target.name}`}
      data-testid="sky-panel"
      data-sky-panel=""
      data-map-location-avoid={mobile && !expanded ? '' : undefined}
      style={PLACEMENT}
      className="z-panel rounded-t-lg border-hairline bg-canvas text-ink shadow-overlay starting:translate-none data-[docked=false]:mx-auto data-[docked=false]:max-w-[640px] data-[docked=true]:top-4 data-[docked=true]:bottom-auto data-[docked=true]:z-2 data-[docked=true]:max-h-[calc(100%-2rem)] data-[docked=true]:rounded-md data-[docked=true]:border-0"
    >
      <DetailSheetHandle className="relative h-4 min-h-0 shrink-0 items-end pb-1 after:absolute after:top-0 after:left-1/2 after:h-12 after:w-24 after:-translate-x-1/2">
        <span aria-hidden="true" className="h-1 w-8 rounded-full bg-border-strong" />
      </DetailSheetHandle>
      <DetailSheetHeader className="@container block px-4 pt-0 pb-1 in-data-[docked=true]:pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-[1_1_5rem] flex-wrap items-baseline gap-x-2">
            <DetailSheetTitle className="flex-none text-xl font-bold text-ink">
              {SKY_BODY_NAME[body]} 방향
            </DetailSheetTitle>
            <span className="min-w-0 truncate text-sm text-muted" data-testid="sky-place">
              {target.name}
            </span>
          </div>
          {/* 손잡이의 누르는 자리가 겹쳐도 단추가 눌리게 위에 둔다. */}
          <div className="relative z-10 ml-auto flex items-center gap-2">
            <button
              type="button"
              className={`${PILL} shrink-0 @max-[15rem]:px-0 @max-[15rem]:size-12`}
              aria-label={`${SKY_BODY_NAME[other]} 보기`}
              data-testid="sky-body"
              onClick={() => onBody(other)}
            >
              {other === 'moon' ? (
                <Moon className="size-4.5" aria-hidden="true" />
              ) : (
                <Sun className="size-4.5" aria-hidden="true" />
              )}
              <span className="@max-[15rem]:hidden">{SKY_BODY_NAME[other]} 보기</span>
            </button>
            <DetailSheetClose
              className="focus-ring mr-0! size-12! rounded-full bg-surface-strong text-ink hover:bg-hairline"
              aria-label="해·달 방향 닫기"
              data-testid="sky-close"
            >
              <X aria-hidden="true" />
            </DetailSheetClose>
          </div>
        </div>
      </DetailSheetHeader>
      <DetailSheetBody className="min-w-0 max-w-full overflow-x-hidden px-4 pt-1 pb-4 text-sm">
        <SkyBodyContent {...props} />
      </DetailSheetBody>
    </DetailSheet>
  );
}

function SkyBodyContent({
  target,
  arrival,
  days,
  body,
  moment,
  onMoment,
  day,
  now,
  phase,
  atPlace,
  band,
  onBand,
}: SkyPanelProps) {
  const [all, setAll] = useState(false);
  // 막대를 움직이면 막대가 제 값을 읽는다. 그동안 위의 글을 또 읽지 않게 한다.
  const [sliding, setSliding] = useState(false);
  const tableId = useId();
  const { date, minute } = moment;
  const slide = (next: number) => onMoment({ date, minute: clampMinute(next) });
  const pick = (next: number) => {
    setSliding(false);
    slide(next);
  };
  const arrivalMinute = arrival && koreanDay(arrival) === date ? minuteOf(date, arrival) : null;
  return (
    <>
      <DateBar moment={moment} days={days} onMoment={onMoment} />
      <div
        className="flex flex-wrap items-baseline gap-x-2.5 pt-2.5"
        aria-live={sliding ? 'off' : 'polite'}
        data-testid="sky-reading"
      >
        <span className="text-2xl leading-tight font-bold tabular-nums">{skyClock(minute)}</span>
        <span className="text-base font-semibold">{now.phase}</span>
        <span className="basis-full text-body">{now.text}</span>
      </div>
      <TurnLine atPlace={atPlace} target={target} body={body} day={day} moment={moment} now={now} />
      <TimeSlider
        body={body}
        day={day}
        moment={moment}
        now={now}
        arrivalMinute={arrivalMinute}
        onPick={slide}
        onSliding={setSliding}
      />
      <Moments body={body} day={day} moment={moment} onPick={pick} />
      {body === 'sun' && arrivalMinute != null && (
        <Arrival rise={day.rise?.at} arrival={arrival} minute={arrivalMinute} onPick={pick} />
      )}
      {body === 'moon' && <MoonFacts phase={phase} day={day} />}
      <div className="flex flex-wrap gap-2 pt-2.5">
        {body === 'sun' && (
          <>
            <button
              type="button"
              aria-pressed={band}
              className={`${PILL} flex-auto`}
              onClick={() => onBand(!band)}
            >
              {band ? (
                <Check className="size-4.5" aria-hidden="true" />
              ) : (
                <Sun className="size-4.5" aria-hidden="true" />
              )}
              한 해 범위
            </button>
            <button
              type="button"
              aria-expanded={all}
              aria-controls={tableId}
              className={`${PILL} flex-auto`}
              onClick={() => setAll(!all)}
            >
              <List className="size-4.5" aria-hidden="true" />
              시간대 {all ? '접기' : '모두 보기'}
            </button>
          </>
        )}
        <HeadingToggle />
      </div>
      {band && body === 'sun' && <p className="pt-2.5 text-xs text-muted">{SKY_YEAR_NOTE}</p>}
      <div id={tableId}>
        {all && body === 'sun' && <SunTable day={day} moment={moment} onPick={pick} />}
      </div>
      <p className="pt-2.5 text-xs text-muted">{SKY_GROUND_NOTE}</p>
    </>
  );
}

/** 도착 예정과 해 뜨는 때의 차이. 누르면 그 시각을 본다. */
function Arrival({
  rise,
  arrival,
  minute,
  onPick,
}: {
  rise: Date | undefined;
  arrival: Date | null;
  minute: number;
  onPick: (minute: number) => void;
}) {
  if (!arrival || !rise) return null;
  return (
    <button
      type="button"
      data-testid="sky-arrival"
      className="focus-ring mt-2.5 flex min-h-12 w-full items-center gap-3 rounded-md bg-primary-tint px-3 py-1.5 text-left text-ink"
      onClick={() => onPick(minute)}
    >
      <Clock className="size-4.5 shrink-0" aria-hidden="true" />
      <span>
        <b>도착 예정 {skyClock(minute)}</b>, {arrivalText(rise, arrival)}
      </span>
    </button>
  );
}

function DateBar({
  moment: { date, minute },
  days,
  onMoment,
}: Pick<SkyPanelProps, 'moment' | 'days' | 'onMoment'>) {
  const trip = days.find((day) => day.date === date);
  /** 자판으로 다 쓰지 않은 날짜. 그림은 앞의 날짜에 둔다. */
  const [draft, setDraft] = useState<string | null>(null);
  const step = (by: number) => onMoment({ date: addSkyDays(date, by), minute });
  const arrow = `${PILL} size-12 shrink-0 px-0 disabled:opacity-50`;
  return (
    <div className="@container">
      <div className="flex items-center gap-1 @max-[15rem]:flex-wrap">
        <button
          type="button"
          aria-label="전날"
          className={arrow}
          disabled={date <= SKY_FIRST_DATE}
          onClick={() => step(-1)}
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>
        <label className="relative flex min-h-12 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-surface-strong px-2.5 py-1 text-center text-base font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus @max-[15rem]:order-first @max-[15rem]:basis-full">
          <CalendarDays className="size-4.5 shrink-0 @max-[19rem]:hidden" aria-hidden="true" />
          <span data-testid="sky-date">
            {skyDateLabel(date)}
            {trip && (
              <small className="ml-1 text-xs font-medium text-muted @max-[19rem]:block">
                {trip.dayIndex}일차
              </small>
            )}
          </span>
          <input
            type="date"
            aria-label="날짜 고르기"
            min={SKY_FIRST_DATE}
            max={SKY_LAST_DATE}
            value={draft ?? date}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            onClick={(event) => {
              try {
                event.currentTarget.showPicker();
              } catch {
                // 고르는 창을 직접 열 수 없는 브라우저는 칸을 누르면 스스로 연다.
              }
            }}
            onChange={({ target: { value } }) => {
              const done = isSkyDate(value);
              setDraft(done ? null : value);
              if (done) onMoment({ date: value, minute });
            }}
            onBlur={() => setDraft(null)}
          />
        </label>
        <button
          type="button"
          aria-label="다음 날"
          className={arrow}
          disabled={date >= SKY_LAST_DATE}
          onClick={() => step(1)}
        >
          <ChevronRight className="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`${PILL} shrink-0 @max-[15rem]:flex-1`}
          onClick={() => onMoment(skyNow())}
        >
          지금
        </button>
      </div>
    </div>
  );
}

function TimeSlider({
  body,
  day,
  moment: { date, minute },
  now,
  arrivalMinute,
  onPick,
  onSliding,
}: Pick<SkyPanelProps, 'body' | 'day' | 'moment' | 'now'> & {
  arrivalMinute: number | null;
  onPick: (minute: number) => void;
  onSliding: (sliding: boolean) => void;
}) {
  const at = (value: number) => `${(value / 14.4).toFixed(2)}%`;
  const track = trackOf(body, day, date)
    .map(({ from, to, color }) => `${color} ${at(from)} ${at(to)}`)
    .join(',');
  return (
    <div className="@container">
      <div className="relative mt-0.5 h-12">
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-4.5 h-3 rounded-full"
          style={{ background: `linear-gradient(90deg,${track})` }}
        />
        {arrivalMinute != null && (
          <span
            aria-hidden="true"
            className="absolute top-1 -ml-1.5 border-x-6 border-t-8 border-x-transparent border-t-cta"
            style={{ left: at(arrivalMinute) }}
          />
        )}
        <input
          type="range"
          min={0}
          max={1439}
          step={1}
          value={minute}
          aria-label="시각"
          aria-valuetext={`${skyClock(minute)}, ${now.phase}, ${now.text}`}
          className="peer absolute inset-0 m-0 h-12 w-full cursor-pointer touch-pan-y opacity-0"
          onFocus={() => onSliding(true)}
          onBlur={() => onSliding(false)}
          onChange={(event) => {
            onSliding(true);
            onPick(Number(event.target.value));
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[11px] -ml-[13px] size-[26px] rounded-full border-3 border-ink ring-2 ring-canvas peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-focus"
          style={{ left: at(minute), background: now.up ? UP_DOT[body] : DOWN_DOT }}
        />
      </div>
      <div
        aria-hidden="true"
        className="relative -mt-1.5 h-[1.1rem] text-xs text-muted tabular-nums"
      >
        {[0, 6, 12, 18, 24].map((hour) => (
          <span
            key={hour}
            className={`absolute ${hour === 0 ? '' : hour === 24 ? '-translate-x-full' : '-translate-x-1/2'} ${hour % 12 ? '@max-[16rem]:hidden' : ''}`}
            style={{ left: at(hour * 60) }}
          >
            {hour}시
          </span>
        ))}
      </div>
    </div>
  );
}

/** 뜨고 지는 때로 바로 간다. 그날 일어나지 않는 일은 '없음'이라고 적는다. */
function Moments({
  body,
  day,
  moment: { date, minute },
  onPick,
}: Pick<SkyPanelProps, 'body' | 'day' | 'moment'> & { onPick: (minute: number) => void }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(4rem,100%),1fr))] gap-2 pt-2.5">
      {skyMoments(body, day).map(({ label, at }) => {
        const value = at ? clampMinute(minuteOf(date, at)) : null;
        return (
          <button
            key={label}
            type="button"
            disabled={value == null}
            aria-pressed={value === minute}
            className={`focus-ring min-h-13 rounded-md bg-surface-strong px-0.5 py-1 text-center text-xs text-body enabled:hover:bg-hairline ${PICKED}`}
            onClick={() => value != null && onPick(value)}
          >
            {label}
            <b className="block text-sm text-ink tabular-nums in-aria-pressed:text-on-picked">
              {at ? skyClockAt(at) : '없음'}
            </b>
          </button>
        );
      })}
    </div>
  );
}

function SunTable({
  day,
  moment: { date, minute },
  onPick,
}: Pick<SkyPanelProps, 'day' | 'moment'> & { onPick: (minute: number) => void }) {
  return (
    <ul className="m-0 mt-2 list-none p-0" data-testid="sky-table">
      {sunParts(day, date).map((part) => (
        <li key={part.key} className="border-t border-hairline">
          <button
            type="button"
            aria-pressed={part.from === minute}
            className={`focus-ring flex min-h-12 w-full items-center gap-2.5 rounded-sm px-1 py-1 text-left ${PICKED}`}
            onClick={() => onPick(part.from)}
          >
            <span
              aria-hidden="true"
              className="size-3 shrink-0 rounded-sm border border-ink-ring"
              style={{ background: part.color }}
            />
            <span className="min-w-0 flex-1 break-words">
              {part.label}
              {part.note && (
                <small className="block text-xs text-muted in-aria-pressed:text-inherit">
                  {part.note}
                </small>
              )}
            </span>
            <span className="text-right font-semibold tabular-nums">{skyPartTime(part)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function MoonFacts({ phase, day }: Pick<SkyPanelProps, 'phase' | 'day'>) {
  const note = moonDayNote(day);
  return (
    <div data-testid="sky-moon">
      {note && <p className="pt-2.5 text-body">{note}</p>}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-surface-strong p-3">
        <div className="flex flex-col items-center gap-1">
          <MoonPicture angle={phase.angle} className="size-14 shrink-0" />
          <b className="text-base">{phase.name}</b>
        </div>
        <dl className="m-0 grid flex-auto grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {moonFacts(phase).map(({ label, value }) => (
            <div key={label} className="contents">
              <dt className="text-muted">{label}</dt>
              <dd className="m-0 font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** '해까지 오른쪽으로 32°' */
function TurnLine({
  target: { lat, lon },
  body,
  day,
  moment: { date, minute },
  now,
  atPlace,
}: Pick<SkyPanelProps, 'atPlace' | 'target' | 'body' | 'day' | 'moment' | 'now'>) {
  const compass = useCompassDevice();
  const [heading, setHeading] = useState<number | null>(null);
  useTrueHeading(compass, lat, lon, (next) => setHeading(next == null ? null : Math.round(next)));
  if (heading == null) return null;
  const text = turnAt(body, day, date, minute, now, heading);
  return (
    <>
      {text && (
        <p className="flex items-center gap-1.5 pt-1 font-semibold" data-testid="sky-turn">
          <HeadingIcon className="size-4.5 shrink-0" />
          {text}
        </p>
      )}
      {atPlace && (
        <p className="text-xs text-body" data-testid="sky-at-place">
          {SKY_AT_PLACE_NOTE}
        </p>
      )}
    </>
  );
}

function HeadingToggle() {
  const compass = useCompassDevice();
  const { on, problem } = useHeadingState();
  if (!compass) return null;
  return (
    <>
      <button
        type="button"
        aria-pressed={on}
        className={`${PILL} flex-auto ${PICKED}`}
        data-testid="sky-heading-toggle"
        onClick={() => (on ? turnOffHeading() : void turnOnHeading())}
      >
        <HeadingIcon className="size-4.5" on={on} />
        보는 방향
      </button>
      {problem && (
        <p role="status" className="basis-full text-xs text-body">
          {HEADING_PROBLEM[problem]}
        </p>
      )}
    </>
  );
}
