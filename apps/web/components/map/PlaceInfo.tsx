'use client';

import { ExternalLink } from '@/components/map/DetailLinks';
import { DefaultInfoIcon, INFO_ICONS, PickIcon, SIGN_ICONS } from '@/components/map/placeInfoIcons';
import { useHeritageZoneNote } from '@/lib/heritageZones';
import { withOccurrenceKeys } from '@/lib/occurrenceKeys';
import { useFeatureSafety } from '@/lib/useFeatureSafety';
import {
  ALERT_CHECK_TITLE,
  alertCheckDay,
  alertCheckLine,
  alertCheckSection,
  infoTextNeedsCollapse,
  kstDate,
  SAFETY_FAILED_TEXT,
  SAFETY_LOADING_TEXT,
  WILDFIRE_UNREAD_TEXT,
  ZONES_FAILED_TEXT,
  zoneLegend,
} from '@pinvi/domain';
import type {
  AlertCheck,
  FeatureDetailCard,
  InfoBlock,
  InfoRow,
  InfoSection,
  PlaceArticle,
  PlacePick,
  SafetySign,
  TripView,
} from '@pinvi/schemas';
import { useMinuteNow } from '@pinvi/hooks';
import { ChevronDown, CircleQuestionMark, ExternalLink as ExternalLinkIcon } from 'lucide-react';
import { useId, useState } from 'react';

/** 서버가 준 자료 칸을 그린다. 순서와 문구는 서버가 정한다(`docs/design/new-source-data.md`). */

const LINK_CLASS =
  'focus-ring -my-2 inline-flex min-h-12 items-center gap-1 rounded-sm text-sm text-ink underline underline-offset-2';

function OutLink({ label, url }: { label: string; url: string }) {
  return (
    <ExternalLink url={url} className={LINK_CLASS}>
      <span className="break-keep">{label}</span>
      <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
    </ExternalLink>
  );
}

function Rows({ rows }: { rows: InfoRow[] }) {
  return (
    <ul className="space-y-2">
      {withOccurrenceKeys(rows, (row) => `${row.title}|${row.line ?? ''}`).map(
        ({ item: row, key }) => (
          <li key={key}>
            <p className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 break-keep font-semibold text-ink">{row.title}</span>
              {row.aside && <span className="shrink-0 tabular-nums text-ink">{row.aside}</span>}
            </p>
            {row.line && <p className="whitespace-pre-line break-keep text-body">{row.line}</p>}
            {row.tag && (
              <p className="mt-0.5 w-fit rounded-sm bg-surface-strong px-1.5 py-0.5 text-xs font-semibold text-ink">
                {row.tag}
              </p>
            )}
          </li>
        ),
      )}
    </ul>
  );
}

/** 지난 이력처럼 처음에 접어 두는 줄. */
function FoldedRows({ fold }: { fold: NonNullable<InfoBlock['fold']> }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="py-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="focus-ring -my-2 flex min-h-12 w-full items-center gap-2 rounded-sm text-left font-semibold text-ink"
      >
        <span className="min-w-0 flex-1">{fold.title}</span>
        <ChevronDown
          className={`size-5 shrink-0 text-muted ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <div id={id} hidden={!open} className="pt-2">
        <Rows rows={fold.rows} />
      </div>
    </div>
  );
}

function LongText({ children }: { children: string }) {
  const [all, setAll] = useState(false);
  const long = infoTextNeedsCollapse(children);
  return (
    <div>
      <p
        className={`whitespace-pre-line break-keep text-body ${long && !all ? 'line-clamp-4' : ''}`}
      >
        {children}
      </p>
      {long && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="focus-ring inline-flex min-h-12 items-center rounded-sm text-xs font-semibold text-ink underline underline-offset-2"
        >
          {all ? '접기' : '더 보기'}
        </button>
      )}
    </div>
  );
}

function Block({ block }: { block: InfoBlock }) {
  return (
    <div className="space-y-2">
      {block.head && <h4 className="text-xs font-semibold text-muted">{block.head}</h4>}
      {block.facts.length > 0 && (
        <dl className="space-y-1.5">
          {block.facts.map(({ label, value }) => (
            <div key={label} className="flex flex-wrap items-start gap-x-3">
              <dt className="min-w-20 shrink-0 break-keep text-muted">{label}</dt>
              <dd className="m-0 min-w-[min(100%,8rem)] flex-1 whitespace-pre-line break-keep text-ink">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {block.text && <LongText>{block.text}</LongText>}
      {block.rows.length > 0 && <Rows rows={block.rows} />}
      {block.fold && <FoldedRows fold={block.fold} />}
      {block.days.length > 0 && (
        <dl className="space-y-1">
          {block.days.map((day) => (
            <div key={day.label} className="flex flex-wrap items-center justify-between gap-x-3">
              <dt className="text-body">{day.label}</dt>
              <dd className={`m-0 break-keep text-ink ${day.strong ? 'font-semibold' : ''}`}>
                {day.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {block.bars.length > 0 && <Bars bars={block.bars} />}
      {block.note && <p className="break-keep text-xs text-muted">{block.note}</p>}
      {block.link && <OutLink {...block.link} />}
      {block.source && <p className="break-keep text-xs text-muted">{block.source}</p>}
    </div>
  );
}

function Bars({ bars }: { bars: InfoBlock['bars'] }) {
  return (
    <ul className="space-y-1.5">
      {bars.map((bar) => (
        <li key={bar.label} className="flex flex-wrap items-center gap-x-2">
          <span className="min-w-[4.5rem] shrink-0 text-body">{bar.label}</span>
          <span
            aria-hidden="true"
            className="h-2.5 min-w-[min(100%,6rem)] flex-1 overflow-hidden rounded-full bg-surface-strong"
          >
            <span
              className={`block h-full rounded-full ${bar.strong ? 'bg-ink' : 'bg-border-strong'}`}
              style={{ width: `${bar.value}%` }}
            />
          </span>
          <span className="min-w-16 shrink-0 text-right text-xs font-semibold text-ink">
            {bar.mark ?? ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 접는 줄 하나. 누르는 자리는 56px이고 아이콘은 `id`로 정한다. */
export function InfoDisclosure({ section }: { section: InfoSection }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const Icon = INFO_ICONS[section.id] ?? DefaultInfoIcon;
  return (
    <li className="text-sm" data-testid={`info-section-${section.id}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="focus-ring flex min-h-14 w-full items-center gap-[12px] rounded-sm py-2 text-left"
      >
        <Icon
          className={`size-[20px] shrink-0 ${section.tone === 'warn' ? 'text-warning-text' : 'text-muted'}`}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          <span className="block break-keep font-semibold text-ink">{section.title}</span>
          {section.summary && (
            <span className="block break-keep text-xs text-muted">{section.summary}</span>
          )}
        </span>
        <ChevronDown
          className={`size-5 shrink-0 text-muted ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <div id={id} hidden={!open} className="space-y-3 pb-3 pl-[min(2rem,10%)]">
        {section.id === 'heritage-zones' && <ZoneNote />}
        {withOccurrenceKeys(section.blocks, (block) => JSON.stringify(block)).map(
          ({ item, key }) => (
            <Block key={key} block={item} />
          ),
        )}
      </div>
    </li>
  );
}

/** 읽지 못했다는 말과 다시 시도 단추. */
function FailedNote({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted" role="status">
      <span className="break-keep">{text}</span>
      <button
        type="button"
        onClick={onRetry}
        className="focus-ring inline-flex min-h-12 items-center rounded-sm font-semibold text-ink underline underline-offset-2"
      >
        다시 시도
      </button>
    </p>
  );
}

/** 지도에 그린 구역의 뜻. 그렸는지에 따라 달라 서버가 아니라 화면이 적는다. */
function ZoneNote() {
  const note = useHeritageZoneNote();
  if (!note) return null;
  return note.lines ? (
    <p className="break-keep text-xs text-muted">{zoneLegend(note.lines)}</p>
  ) : (
    <FailedNote text={ZONES_FAILED_TEXT} onRetry={note.retry} />
  );
}

/** 상세의 맨 위. 산사태 예보 바로 아래에 둔다. 알릴 것이 없으면 아무것도 그리지 않는다. */
export function SafetyNotices({
  card,
  alertCheck,
  className = '',
}: {
  card: FeatureDetailCard | null;
  alertCheck: AlertCheck | null | undefined;
  className?: string;
}) {
  const { safety, failed, loading, retry } = useFeatureSafety(
    card?.safety_available ? card.feature_id : null,
  );
  const sections = [
    ...(alertCheck ? [alertCheckSection(alertCheck)] : []),
    ...(safety?.sections ?? []),
  ];
  const unread = failed
    ? SAFETY_FAILED_TEXT
    : safety?.wildfire_unread
      ? WILDFIRE_UNREAD_TEXT
      : null;
  if (!sections.length && !unread && !loading) return null;
  return (
    <section
      aria-label="출발 전 확인"
      className={`rounded-sm bg-surface-soft px-3 pt-2 ${className}`}
      data-testid="safety-notices"
    >
      {(sections.length > 0 || unread) && (
        <h3 className="text-sm font-semibold text-ink">출발 전 확인</h3>
      )}
      {sections.length > 0 && (
        <ul className="divide-y divide-hairline">
          {sections.map((section) => (
            <InfoDisclosure key={section.id} section={section} />
          ))}
        </ul>
      )}
      {loading ? (
        <p className="break-keep pb-2 text-xs text-muted" role="status">
          {SAFETY_LOADING_TEXT}
        </p>
      ) : (
        unread && <FailedNote text={unread} onRetry={retry} />
      )}
    </section>
  );
}

/** 선정된 사실 한 줄씩(100대 명산, 백년가게). */
export function PlacePicks({ picks }: { picks: PlacePick[] | undefined }) {
  if (!picks?.length) return null;
  return (
    <section aria-label="선정" className="text-sm" data-testid="place-picks">
      {picks.map((pick) => (
        <div key={pick.title} className="flex min-h-12 items-center gap-3">
          <PickIcon className="size-5 shrink-0 text-muted" aria-hidden="true" />
          <p className="min-w-0 flex-1">
            <span className="block font-semibold text-ink">{pick.title}</span>
            <span className="block break-keep text-xs text-muted">{pick.line}</span>
          </p>
        </div>
      ))}
    </section>
  );
}

/** 이용 안내 아래의 접힌 자료. */
export function InfoSections({
  sections,
  label = '더 알아보기',
}: {
  sections: InfoSection[] | undefined;
  label?: string;
}) {
  if (!sections?.length) return null;
  return (
    <section aria-label={label} className="border-t border-hairline" data-testid="info-sections">
      <ul className="divide-y divide-hairline">
        {sections.map((section) => (
          <InfoDisclosure key={section.id} section={section} />
        ))}
      </ul>
    </section>
  );
}

/** 한국민족문화대백과사전의 글. */
export function PlaceEncyclopedia({ article }: { article: PlaceArticle | null | undefined }) {
  if (!article) return null;
  return (
    <section
      aria-label="한국민족문화대백과사전"
      className="border-t border-hairline pt-3 text-sm"
      data-testid="place-encyclopedia"
    >
      <div className="border-l-2 border-hairline pl-3">
        <h3 className="font-semibold text-ink">{article.headword}</h3>
        {article.meta && <p className="text-xs text-muted">{article.meta}</p>}
        <div className="mt-1">
          <LongText>{article.text}</LongText>
        </div>
        {article.url && <OutLink label="한국민족문화대백과사전 원문" url={article.url} />}
        <p className="break-keep text-xs text-muted">출처: {article.citation}</p>
      </div>
    </section>
  );
}

/** 여행 일정의 장소 줄 아래에 붙는 표시. 이름 옆 칸은 글자를 키우면 좁아서 줄 전체의 폭을 쓴다. */
export function SafetySigns({ signs }: { signs: SafetySign[] | undefined }) {
  if (!signs?.length) return null;
  return (
    <div className="mb-1 ml-8 space-y-1" data-testid="safety-signs">
      {signs.map((sign) => {
        const Icon = SIGN_ICONS[sign.kind] ?? DefaultInfoIcon;
        return (
          <p
            key={sign.kind}
            className={`flex items-start gap-1 text-xs font-semibold ${sign.tone === 'warn' ? 'text-warning-text' : 'text-body'}`}
          >
            <Icon className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-keep [overflow-wrap:anywhere]">{sign.text}</span>
          </p>
        );
      })}
    </div>
  );
}

/** 여행 일정에서 오늘(없으면 그 뒤의 첫 날) 아래에만 보인다. 장소마다 되풀이하지 않는다. */
export function DayAlertCheck({
  check,
  ...rest
}: {
  check: AlertCheck | null | undefined;
  days: TripView['days'];
  dayIndex: number;
}) {
  return check ? <DayAlertCheckToday check={check} {...rest} /> : null;
}

function DayAlertCheckToday({
  check,
  days,
  dayIndex,
}: {
  check: AlertCheck;
  days: TripView['days'];
  dayIndex: number;
}) {
  const today = kstDate(useMinuteNow());
  return alertCheckDay(days, today) === dayIndex ? <AlertCheckNotice check={check} /> : null;
}

/** 특보를 확인하지 못했다는 한 줄. */
export function AlertCheckNotice({ check }: { check: AlertCheck | null | undefined }) {
  if (!check) return null;
  return (
    <p
      className="mx-3 mb-1 flex items-start gap-1.5 rounded-sm bg-surface-soft px-3 py-2 text-xs"
      data-testid="alert-check-notice"
    >
      <CircleQuestionMark className="mt-px size-4 shrink-0 text-warning-text" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block break-keep font-semibold text-ink">{ALERT_CHECK_TITLE}</span>
        <span className="block break-keep text-muted">{alertCheckLine(check)}</span>
      </span>
    </p>
  );
}
