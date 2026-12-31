'use client';
import { pendingProps } from '@kor-travel/ui/pending';
import { PopoverContent, PopoverTrigger } from '@kor-travel/ui/popover';
import { BackPopover } from '@/components/ui/BackPopover';
import { BookOpen, Flag, LoaderCircle, Sparkles } from 'lucide-react';
import { useState, useRef, type ReactNode } from 'react';
import type { PoiPlaceDetails, VisitGuide } from '@pinvi/schemas';
import { API_BASE_URL } from '@/lib/api';
import { aiReferences, compactAiHours, safeExternalUrl, visitCoverage } from '@pinvi/domain';
import {
  useAiPlaceInfo,
  type Result,
  type PlaceInfo,
  type ReportField,
} from '@/lib/useAiPlaceInfo';
import { ExternalLink } from '@/components/map/DetailLinks';

type Props = {
  tripId: string;
  poiId: string;
  poiVersion: number;
  onStaleConsent?: () => void;
  date?: string | null;
  details?: PoiPlaceDetails | null;
  guides?: readonly VisitGuide[];
  hasCardHours?: boolean;
  canRefresh?: boolean;
  userUrl?: string | null;
};
type Period = { start_date?: string | null; end_date?: string | null };
const period = (item: Period) =>
  !item.start_date && !item.end_date
    ? ''
    : [item.start_date || '', item.end_date || ''].join(' ~ ').trim();
const button =
  'block min-h-12 w-full rounded-md border border-hairline p-2 text-sm font-semibold text-primary hover:underline';
const labels: Record<string, string> = {
  homepage: '홈페이지',
  menus: '메뉴',
  photos: '사진',
  tips: '알아두면 좋은 점',
  family: '아이 동반',
  reviews: '후기',
  visit: '방문 정보',
  reservations: '예약',
  exhibitions: '전시·행사',
  notices: '공지',
};
function link(url: string | null | undefined, title: string) {
  return url && safeExternalUrl(url) ? (
    <ExternalLink
      className="mr-2 inline-block py-1 text-primary underline underline-offset-2"
      url={url}
    >
      {title} ↗
    </ExternalLink>
  ) : null;
}
function Popup({
  title,
  trigger,
  children,
  back = '닫기',
}: {
  title: string;
  trigger: ReactNode;
  children: ReactNode;
  back?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className={button}
        aria-haspopup="dialog"
        onClick={() => ref.current?.showModal()}
      >
        {trigger}
      </button>
      <dialog
        ref={ref}
        aria-label={title}
        onKeyDown={(event) => event.stopPropagation()}
        className="m-auto max-h-[85dvh] w-[min(92vw,36rem)] space-y-3 overflow-auto rounded-md bg-canvas px-4 pb-4 text-ink shadow-overlay backdrop:bg-scrim"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-canvas py-2">
          <h4 className="font-bold">{title}</h4>
          <button
            type="button"
            className="min-h-12 shrink-0 px-2 font-semibold text-primary"
            onClick={() => ref.current?.close()}
          >
            {back}
          </button>
        </div>
        {children}
      </dialog>
    </>
  );
}
function koreanDate(value: Date) {
  return new Date(value.getTime() + 9 * 3600000).toISOString().slice(0, 10);
}
function researchLinks(data: PlaceInfo, references: ReturnType<typeof aiReferences>) {
  const byUrl = new Map(
    references.links.map((link) => [
      link.url,
      { ...link, fields: new Set<ReportField>(link.fields) },
    ]),
  );
  const sources = new Map(data.sources.map((source) => [source.id, source]));
  for (const tip of data.tips) {
    for (const id of tip.source_ids) {
      const source = sources.get(id);
      const url = safeExternalUrl(source?.url);
      if (!source || !url) continue;
      const entry = byUrl.get(url) ?? { title: source.title, url, fields: new Set<ReportField>() };
      entry.fields.add('tips');
      byUrl.set(url, entry);
    }
  }
  return Array.from(byUrl.values());
}

function ResearchHeading({
  data,
  references,
  action,
}: {
  data: PlaceInfo;
  references: ReturnType<typeof aiReferences>;
  action: (field: ReportField) => ReactNode;
}) {
  const [panel, setPanel] = useState<'sources' | 'report' | null>(null);
  const fields: ReportField[] = [...references.fields];
  if (data.tips.length) fields.push('tips');
  const links = researchLinks(data, references);
  const checked = koreanDate(new Date(data.checked_at));
  const controls = [
    { id: 'sources', label: '출처 보기', Icon: BookOpen, count: links.length },
    { id: 'report', label: '정보 오류 신고', Icon: Flag, count: fields.length },
  ] as const;
  return (
    <header>
      <div className="flex items-center">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span className="font-semibold text-ink">
              AI 신뢰도 {data.confidence == null ? '미평가' : data.confidence + '/5'}
            </span>
            <time dateTime={checked}>{checked.slice(2).replaceAll('-', '.')} 확인</time>
          </div>
        </div>
        {controls.map(
          ({ id, label, Icon, count }) =>
            count > 0 && (
              <button
                key={id}
                type="button"
                aria-label={label}
                title={label}
                aria-expanded={panel === id}
                className="grid size-12 shrink-0 place-items-center rounded-full text-muted hover:bg-surface aria-expanded:bg-surface aria-expanded:text-primary"
                onClick={() => setPanel(panel === id ? null : id)}
              >
                <Icon aria-hidden="true" size={18} />
              </button>
            ),
        )}
      </div>
      {data.confidence === 1 && (
        <p className="mt-1 text-xs">근거가 부족해요. 방문 전 공식 안내를 확인해 주세요.</p>
      )}
      {panel === 'sources' && (
        <ul
          aria-label="정보 출처"
          className="mt-2 divide-y divide-hairline rounded-md border border-hairline px-3"
        >
          {links.map((source) => (
            <li key={source.url} className="py-2">
              <p className="text-xs text-muted">
                {Array.from(source.fields, (field) => labels[field]).join(' · ')}
              </p>
              {link(source.url, source.title)}
            </li>
          ))}
        </ul>
      )}
      {panel === 'report' && (
        <div className="mt-2 divide-y divide-hairline rounded-md border border-hairline px-3">
          {fields.map((field) => (
            <div key={field}>{action(field)}</div>
          ))}
        </div>
      )}
    </header>
  );
}

function progress(result: Result | undefined, sending: boolean, readError: boolean) {
  if (readError) return null;
  if (result?.deferred_until) return 'AI 보강 대기';
  return sending || result?.refreshing || result?.status === 'pending' ? 'AI 보강 중' : null;
}

function InfoButton({ children, state }: { children: ReactNode; state: string | null }) {
  return (
    <BackPopover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="AI 보강 정보"
          title="AI 보강 정보"
          aria-busy={state === 'AI 보강 중'}
          className="focus-ring inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-soft data-[state=open]:bg-surface-soft data-[state=open]:text-primary"
        >
          {state ? (
            <span
              role="status"
              className="inline-flex items-center gap-1 px-1 text-xs font-medium text-primary"
            >
              {state === 'AI 보강 중' && (
                <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
              )}
              {state}
            </span>
          ) : (
            <Sparkles size={19} aria-hidden="true" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={12}
        aria-label="AI 보강 정보"
        className="z-overlay block max-h-[min(75dvh,var(--radix-popover-content-available-height))] w-[min(22rem,calc(100vw-2rem))] space-y-3 overflow-y-auto overscroll-contain rounded-md border border-hairline bg-canvas p-3 text-sm text-ink shadow-overlay [overflow-wrap:anywhere]"
      >
        <h3 className="font-semibold">AI 보강 정보</h3>
        {children}
      </PopoverContent>
    </BackPopover>
  );
}

/** 한 번 조회한 결과를 장소의 영업 정보, 링크, 이용 안내와 세부 항목에 나눠 쓴다. */
export function usePlaceEnrichment({
  tripId,
  poiId,
  poiVersion,
  onStaleConsent,
  date,
  details,
  guides,
  hasCardHours,
  userUrl,
  canRefresh = false,
}: Props) {
  const { result, sending, error, readError, refresh, report, reportState } = useAiPlaceInfo(
    tripId,
    poiId,
    poiVersion,
    onStaleConsent,
  );
  const state = progress(result, sending, readError);
  const data = result?.data;
  const controls = (
    <RefreshStatus
      result={result}
      canEdit={canRefresh}
      posting={sending}
      failed={error}
      readError={readError}
      refresh={refresh}
    />
  );
  if (!data) {
    return {
      infoButton: (
        <InfoButton state={state}>
          {controls}
          {!result && !readError && <p role="status">불러오는 중</p>}
        </InfoButton>
      ),
      homepage: null,
      hasGuideHours: false,
      guide: null,
      sections: null,
    };
  }
  const day = date || koreanDate(new Date());
  const matches = (x: Period) =>
    (!x.start_date || x.start_date <= day) && (!x.end_date || day <= x.end_date);
  const museum = ['museum', 'gallery'].includes(data.category);
  const { visit, homepage } = data;
  const coverage = visitCoverage(details, guides);
  const facts = visitFacts(visit, coverage, hasCardHours);
  const notices = data.notices.filter(matches);
  const closed = notices.some((n) => n.closure_scope === 'full');
  const sectionActions = (key: ReportField) => {
    const stamp = data.checked_fields[key];
    const state = reportState(key);
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
        {stamp && (
          <time
            dateTime={stamp}
            className={
              result.refreshable.includes(key)
                ? 'block text-xs font-semibold text-ink'
                : 'block text-xs text-muted'
            }
          >
            {labels[key]} · {koreanDate(new Date(stamp))} 확인
          </time>
        )}
        <button
          type="button"
          className="min-h-12 text-muted underline underline-offset-2"
          disabled={state === 'done'}
          {...pendingProps(state === 'pending')}
          onClick={() => void report(key)}
        >
          {labels[key]}{' '}
          {state === 'pending' ? '신고 중' : state === 'done' ? '신고 완료' : '오류 신고'}
        </button>
        <span aria-live="polite">
          {state === 'failed'
            ? '신고하지 못했습니다. 다시 시도해 주세요.'
            : state === 'done'
              ? labels[key] + ' 오류 신고가 접수되었습니다.'
              : ''}
        </span>
      </div>
    );
  };
  const homepageUrl =
    !coverage.homepage && homepage && homepage.url !== userUrl
      ? safeExternalUrl(homepage.url)
      : null;
  const reservations = closed || coverage.reservations ? [] : data.reservations;
  const references = aiReferences(
    { ...data, reservations },
    {
      notices,
      homepage: Boolean(homepageUrl),
      visit: facts.length > 0,
      museum,
      closed,
    },
  );
  return {
    infoButton: (
      <InfoButton state={state}>
        <ResearchHeading key={poiId} data={data} references={references} action={sectionActions} />
        {controls}
      </InfoButton>
    ),
    homepage: homepageUrl,
    hasGuideHours: !hasCardHours && !coverage.hours && Boolean(visit.hours),
    guide:
      facts.length || reservations.length ? (
        <VisitSummary reservations={reservations} facts={facts} />
      ) : null,
    sections: (
      <PlaceSections
        data={data}
        notices={notices}
        day={day}
        matches={matches}
        museum={museum}
        closed={closed}
      />
    ),
  };
}

function photo(p: PlaceInfo['photos'][number], large = false) {
  let src = safeExternalUrl(p.url);
  if (p.url.startsWith('/api/v1/') && !p.url.includes(String.fromCharCode(92))) {
    const media = new URL(p.url, new URL(API_BASE_URL || '/', window.location.origin));
    if (media.pathname.startsWith('/api/v1/')) src = media.href;
  }
  if (!src) return null;
  return (
    <figure key={p.id} className="my-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={p.alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        className={large ? 'w-full' : 'max-h-48 w-full rounded-md object-contain'}
      />
    </figure>
  );
}

function PlaceSections({
  data,
  notices,
  day,
  matches,
  museum,
  closed,
}: {
  data: PlaceInfo;
  notices: PlaceInfo['notices'];
  day: string;
  matches: (item: Period) => boolean;
  museum: boolean;
  closed: boolean;
}) {
  const byPhoto = new Map(data.photos.map((p) => [p.id, p]));
  const images = (ids: string[]) => ids.flatMap((id) => byPhoto.get(id) ?? []);
  const menuNames = new Map(data.menus.map((m) => [m.id, m.name]));
  return (
    <>
      {notices.map((n) => (
        <div key={JSON.stringify(n)} className="rounded-md border border-current p-3 text-sm">
          <strong>{n.text}</strong>
          <p>
            {period(n)} {!n.end_date && '공식 안내 확인'}
          </p>
        </div>
      ))}
      {museum ? (
        !closed && (
          <Exhibitions exhibitions={data.exhibitions} day={day} matches={matches} images={images} />
        )
      ) : (
        <MenuSection data={data} images={images} />
      )}
      {(['tips', 'family', 'reviews'] as const).map(
        (key) =>
          data[key].length > 0 && (
            <section
              key={key}
              className="space-y-1.5 border-t border-hairline pt-3 text-sm [overflow-wrap:anywhere]"
            >
              <h3 className="font-semibold">
                {key === 'tips'
                  ? '알아두면 좋은 점'
                  : key === 'family'
                    ? '아이와 함께'
                    : '후기 요약'}
              </h3>
              {data[key].slice(0, key === 'reviews' ? 3 : undefined).map((item) => (
                <div key={JSON.stringify(item)}>
                  {[item.menu_id && menuNames.get(item.menu_id), item.text]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              ))}
            </section>
          ),
      )}
    </>
  );
}

function MenuSection({
  data,
  images,
}: {
  data: PlaceInfo;
  images: (ids: string[]) => PlaceInfo['photos'];
}) {
  if (data.category === 'general') return null;
  const menuPhotos = new Set(data.menus.flatMap((m) => m.photo_ids));
  const board = data.photos.filter(
    (p) =>
      ['menu_board', 'menu-board', 'menu_photo', 'menu'].includes(p.kind) && !menuPhotos.has(p.id),
  );
  const featured = data.menus.filter((m) => m.featured);
  const menus = featured.length ? featured : data.menus;
  return (
    <>
      {menus.length > 0 && (
        <section className="space-y-1.5 border-t border-hairline pt-3 text-sm [overflow-wrap:anywhere]">
          <h3 className="font-semibold">{menus[0]?.featured ? '대표 메뉴' : '메뉴'}</h3>
          <div className="grid grid-cols-2 gap-3">
            {menus.slice(0, 4).map((m) => (
              <div key={m.id}>
                {images(m.photo_ids)
                  .slice(0, 1)
                  .map((p) => photo(p))}
                <strong>{m.name}</strong>
                <p>{m.price_krw != null && m.price_krw.toLocaleString('ko-KR') + '원'}</p>
              </div>
            ))}
          </div>
        </section>
      )}
      {board.length > 0 && (
        <Popup title="메뉴판" trigger="메뉴판 확대">
          {board.map((p) => photo(p, true))}
        </Popup>
      )}
    </>
  );
}

function Exhibitions({
  exhibitions,
  day,
  matches,
  images,
}: {
  exhibitions: PlaceInfo['exhibitions'];
  day: string;
  matches: (item: Period) => boolean;
  images: (ids: string[]) => PlaceInfo['photos'];
}) {
  const exhibits = exhibitions.filter(matches);
  const confirmed = exhibits.filter((x) => x.permanent || (x.start_date && x.end_date));
  const uncertain = exhibits.filter((x) => !x.permanent && !(x.start_date && x.end_date));
  const future = exhibitions.filter((x) => x.start_date && x.start_date > day);
  const ordered = [...confirmed, ...uncertain, ...future];
  const lead = confirmed.find((x) => images(x.photo_ids).length) ?? confirmed[0];
  const cover = lead && images(lead.photo_ids)[0];
  const unknownDates = new Set(uncertain.map((x) => x.id));
  return (
    <section className="space-y-1.5 border-t border-hairline pt-3 text-sm [overflow-wrap:anywhere]">
      <h3 className="font-semibold">
        {day} · {confirmed.length ? '전시·행사 ' + confirmed.length + '건' : '확인된 전시 없음'}
      </h3>
      {cover && photo(cover)}
      {lead && (
        <p>
          {lead.title} · {lead.permanent ? '상설' : period(lead)}
        </p>
      )}
      {ordered.length > 0 && (
        <Popup title="전시·행사" trigger="전시·행사 전체 보기">
          {ordered.map((x) => (
            <article key={x.id} className="border-t border-hairline pt-3">
              <Popup title={x.title} back="목록으로" trigger={x.title}>
                {images(x.photo_ids).map((p) => photo(p, true))}
                <p>{x.description}</p>
                <p>{x.permanent ? '상설' : period(x) || '일정 확인 필요'}</p>
                <p>
                  {[x.venue, x.hours, x.admission, x.age, x.duration].filter(Boolean).join(' · ')}
                </p>
                {x.artists && (
                  <p>작가 · {Array.isArray(x.artists) ? x.artists.join(', ') : x.artists}</p>
                )}
                {link(x.url, '공식 안내')}
                {link(x.booking_url, '예매')}
              </Popup>
              <p>
                {x.start_date && x.start_date > day && '예정 · '}
                {unknownDates.has(x.id) && '일정 확인 필요 '}
                {x.permanent ? '상설' : period(x)}
              </p>
              <p>
                {[x.venue, x.admission, x.booking_url && '예매처 있음'].filter(Boolean).join(' · ')}
              </p>
            </article>
          ))}
        </Popup>
      )}
    </section>
  );
}

type RefreshStatusProps = {
  result?: Result;
  posting: boolean;
  canEdit: boolean;
  failed: boolean;
  readError?: boolean;
  refresh: (consent: boolean) => void;
};

function refreshMessage({ result, readError, failed }: RefreshStatusProps, busy: boolean) {
  if (readError) return 'AI 정보를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.';
  if (failed)
    return result?.data
      ? '업데이트하지 못했습니다. 이전 정보를 표시합니다.'
      : '보강 요청을 확인하지 못했습니다.';
  if (result?.deferred_until) {
    const resume = new Date(result.deferred_until).toLocaleString('ko-KR', {
      timeZone: 'Asia/Seoul',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    return '월 한도에 도달했습니다. ' + resume + ' 이후 다시 검색합니다.';
  }
  if (result?.notice) return result.notice;
  if (busy) return result?.data ? '업데이트 중' : 'AI로 장소 정보를 검색하고 있습니다.';
  if (result?.status === 'failed') return 'AI 정보를 확인하지 못했습니다.';
  if (result && !result.data) return '아직 AI로 확인한 정보가 없습니다.';
  return null;
}

function refreshAction({ result, canEdit, failed, readError }: RefreshStatusProps, busy: boolean) {
  if (!result || !canEdit || busy || readError) return null;
  // 최초·재시도는 can_start, 기존 공개본 갱신은 서버가 허용한 항목으로 판단한다.
  const fields = result.data ? result.refreshable.filter((key) => key !== 'classification') : [];
  if (!result.can_start && !fields.length) return null;
  const retry = failed || result.status === 'failed';
  const label = retry ? '다시 시도' : result.data ? '장소 정보 업데이트' : '장소 AI 보강';
  return { label, fields, needsConsent: result.needs_consent };
}

function RefreshStatus(props: RefreshStatusProps) {
  const { result, posting, refresh } = props;
  const busy = posting || result?.refreshing || result?.status === 'pending';
  const message = refreshMessage(props, busy);
  const action = refreshAction(props, busy);
  if (!message && !action) return null;
  return (
    <div role="status" className="space-y-2 text-sm text-muted">
      {message && <p>{message}</p>}
      {action && (
        <>
          {action.fields.length > 0 && (
            <p>갱신 대상 · {action.fields.map((key) => labels[key] ?? key).join(', ')}</p>
          )}
          <p>AI 보강에는 유료 검색을 사용합니다. 월 한도는 2,000회입니다.</p>
          {action.needsConsent ? (
            <PinConsent key={action.label} label={action.label} submit={() => refresh(true)} />
          ) : (
            <button type="button" className={button} onClick={() => refresh(false)}>
              {action.label}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function PinConsent({ label, submit }: { label: string; submit: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" className={button} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <div className="space-y-2">
      <p>
        작성자가 동의하면 이 핀의 장소명과 주소(없으면 좌표)만 외부 AI 검색 서비스에 전송합니다.
        개인 메모는 항상 제외합니다.
      </p>
      <button type="button" className={button} onClick={submit}>
        동의하고 보강
      </button>
      <button type="button" className={button} onClick={() => setOpen(false)}>
        취소
      </button>
    </div>
  );
}

function VisitSummary({
  reservations,
  facts,
}: {
  reservations: PlaceInfo['reservations'];
  facts: ReturnType<typeof visitFacts>;
}) {
  return (
    <dl className="space-y-1.5 text-sm">
      {facts.map(([name, value]) => (
        <div key={name}>
          <dt className="text-xs font-semibold text-muted">{name}</dt>
          <dd className="whitespace-pre-line break-words text-body">{value}</dd>
        </div>
      ))}
      {reservations.length > 0 && (
        <div>
          <dt className="text-xs font-semibold text-muted">예약</dt>
          {reservations.map((r) => (
            <dd className="whitespace-pre-line break-words text-body" key={JSON.stringify(r)}>
              {[
                r.target,
                { required: '필수', optional: '가능', unavailable: '불가', unknown: '여부 미확인' }[
                  r.status
                ],
                r.deadline,
                r.method,
                r.notes,
              ]
                .filter(Boolean)
                .join(' · ')}{' '}
              {['required', 'optional'].includes(r.status) && link(r.url, '예약처')}
            </dd>
          ))}
        </div>
      )}
    </dl>
  );
}

function visitFacts(
  visit: PlaceInfo['visit'],
  coverage: ReturnType<typeof visitCoverage>,
  hasCardHours = false,
) {
  const showHours = !coverage.hours && !hasCardHours;
  return [
    ['이용시간', showHours && compactAiHours(visit.hours)],
    ['운영시간 변경', visit.hours_exceptions?.join(' · ')],
    ['휴무일', !coverage.closed_days && visit.closed_days],
    ['브레이크타임', visit.break_time],
    ['마지막 주문', visit.last_order],
    ['입장 마감', visit.last_entry],
    ['요금', !coverage.admission && visit.admission],
    [
      '주차',
      !coverage.parking &&
        !coverage.parkingFees.includes(visit.parking?.trim() ?? '') &&
        visit.parking,
    ],
  ].filter((row): row is [string, string] => Boolean(row[1]));
}
