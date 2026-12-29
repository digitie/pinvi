'use client';
import { BookOpen, Flag } from 'lucide-react';
import { useState, useRef, type ReactNode } from 'react';
import type { PoiPlaceDetails } from '@pinvi/schemas';
import { API_BASE_URL } from '@/lib/api';
import { aiReferences, compactAiHours, safeExternalUrl } from '@pinvi/domain';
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
  date?: string | null;
  details?: PoiPlaceDetails | null;
  canRefresh?: boolean;
  userUrl?: string | null;
};
type Period = { start_date?: string | null; end_date?: string | null };
const period = (item: Period) =>
  !item.start_date && !item.end_date
    ? ''
    : [item.start_date || '', item.end_date || ''].join(' ~ ').trim();
const button =
  'block min-h-11 w-full rounded-md border border-hairline p-2 text-sm font-semibold text-primary hover:underline';
const labels: Record<string, string> = {
  homepage: '홈페이지',
  menus: '메뉴',
  photos: '사진',
  tips: '알아두면 좋은 점',
  classification: '장소 분류',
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
            className="min-h-11 shrink-0 px-2 font-semibold text-primary"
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
  const add = (field: ReportField, ids: string[]) => {
    for (const id of ids) {
      const source = sources.get(id);
      const url = safeExternalUrl(source?.url);
      if (!source || !url) continue;
      const entry = byUrl.get(url) ?? { title: source.title, url, fields: new Set<ReportField>() };
      entry.fields.add(field);
      byUrl.set(url, entry);
    }
  };
  if (data.classification) add('classification', data.classification.source_ids);
  for (const tip of data.tips) add('tips', tip.source_ids);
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
  if (data.classification) fields.push('classification');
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
          <h3 className="font-bold">AI 추가 정보</h3>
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
                className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface aria-expanded:bg-surface aria-expanded:text-primary"
                onClick={() => setPanel(panel === id ? null : id)}
              >
                <Icon aria-hidden="true" size={18} />
              </button>
            ),
        )}
      </div>
      {data.classification && (
        <div>
          <h4 className="font-bold">
            AI 분류 {data.classification.applied ? '적용' : '제안'} · {data.classification.label} (
            {data.classification.code}) · 신뢰도 {data.classification.confidence}/5
          </h4>
          <p className="text-sm text-muted">{data.classification.reason}</p>
        </div>
      )}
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

export function AiPlaceInfo({ tripId, poiId, date, details, userUrl, canRefresh = false }: Props) {
  const { result, sending, error, readError, refresh, report, reportState } = useAiPlaceInfo(
    tripId,
    poiId,
  );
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
  if (!data) return controls;
  const day = date || koreanDate(new Date());
  const matches = (x: Period) =>
    (!x.start_date || x.start_date <= day) && (!x.end_date || day <= x.end_date);
  const museum = ['museum', 'gallery'].includes(data.category);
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
  const byPhoto = new Map(data.photos.map((p) => [p.id, p]));
  const images = (ids: string[]) => ids.flatMap((id) => byPhoto.get(id) ?? []);
  const menuNames = new Map(data.menus.map((m) => [m.id, m.name]));
  const menuPhotos = new Set(data.menus.flatMap((m) => m.photo_ids));
  const board = data.photos.filter(
    (p) =>
      ['menu_board', 'menu-board', 'menu_photo', 'menu'].includes(p.kind) && !menuPhotos.has(p.id),
  );
  const featured = data.menus.filter((m) => m.featured);
  const menus = featured.length ? featured : data.menus;
  const { visit, homepage } = data;
  const facts = visitFacts(visit, details);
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
          className="min-h-11 text-muted underline underline-offset-2"
          disabled={state === 'pending' || state === 'done'}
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
  const showHomepage = Boolean(homepage && !details?.website && homepage.url !== userUrl);
  const references = aiReferences(data, {
    notices,
    homepage: showHomepage,
    visit: facts.length > 0,
    museum,
    closed,
  });
  return (
    <section
      aria-label="AI 추가 정보"
      className="space-y-3 border-t border-hairline pt-3 text-sm [overflow-wrap:anywhere]"
    >
      <ResearchHeading key={poiId} data={data} references={references} action={sectionActions} />
      <VisitSummary
        closed={closed}
        data={data}
        showHomepage={showHomepage}
        notices={notices}
        facts={facts}
      />
      {museum ? (
        !closed && (
          <Exhibitions
            exhibitions={data.exhibitions}
            day={day}
            matches={matches}
            images={images}
            photo={photo}
          />
        )
      ) : (
        <>
          {data.category !== 'general' && menus.length > 0 && (
            <div>
              <h4 className="font-bold">{menus[0]?.featured ? '대표 메뉴' : '확인한 메뉴'}</h4>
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
            </div>
          )}
          {data.category !== 'general' && board.length > 0 && (
            <Popup title="메뉴판" trigger="메뉴판 확대">
              {board.map((p) => photo(p, true))}
            </Popup>
          )}
        </>
      )}
      {(['tips', 'family', 'reviews'] as const).map(
        (key) =>
          data[key].length > 0 && (
            <div key={key}>
              <h4 className="font-bold">
                {key === 'tips'
                  ? '알아두면 좋은 점'
                  : key === 'family'
                    ? '아이와 함께'
                    : '후기 요약'}
              </h4>
              {data[key].slice(0, key === 'reviews' ? 3 : undefined).map((item) => (
                <div key={JSON.stringify(item)}>
                  {[item.menu_id && menuNames.get(item.menu_id), item.text]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              ))}
            </div>
          ),
      )}
      {controls}
    </section>
  );
}

function Exhibitions({
  exhibitions,
  day,
  matches,
  images,
  photo,
}: {
  exhibitions: PlaceInfo['exhibitions'];
  day: string;
  matches: (item: Period) => boolean;
  images: (ids: string[]) => PlaceInfo['photos'];
  photo: (item: PlaceInfo['photos'][number], large?: boolean) => ReactNode;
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
    <div className="space-y-2">
      <h4 className="font-bold">
        {day} · {confirmed.length ? '전시·행사 ' + confirmed.length + '건' : '확인된 전시 없음'}
      </h4>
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
    </div>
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
  if (result?.notice) return result.notice;
  if (busy) return result?.data ? '업데이트 중' : 'AI로 장소 정보를 검색하고 있습니다.';
  if (result?.status === 'failed') return 'AI 정보를 확인하지 못했습니다.';
  if (result && !result.data) return '아직 AI로 확인한 정보가 없습니다.';
  return null;
}

function refreshAction({ result, canEdit, failed, readError }: RefreshStatusProps, busy: boolean) {
  if (!result || !canEdit || busy || readError) return null;
  // 최초·재시도는 can_start, 기존 공개본 갱신은 서버가 허용한 항목으로 판단한다.
  const fields = result.data ? result.refreshable : [];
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
  closed,
  data,
  showHomepage,
  notices,
  facts,
}: {
  showHomepage: boolean;
  closed: boolean;
  data: PlaceInfo;
  notices: PlaceInfo['notices'];
  facts: ReturnType<typeof visitFacts>;
}) {
  const { homepage, reservations } = data;
  return (
    <>
      {notices.map((n) => (
        <div key={JSON.stringify(n)} className="rounded-md border border-current p-3">
          <strong>{n.text}</strong>
          <p>
            {period(n)} {!n.end_date && '공식 안내 확인'}
          </p>
        </div>
      ))}
      {homepage && showHomepage && (
        <div>
          {link(homepage.url, homepage.scope === 'brand' ? '브랜드 홈페이지' : '공식 홈페이지')}
        </div>
      )}
      {!closed &&
        reservations.map((r) => (
          <div key={JSON.stringify(r)}>
            <strong>
              {r.target} · 예약{' '}
              {
                { required: '필수', optional: '가능', unavailable: '불가', unknown: '여부 미확인' }[
                  r.status
                ]
              }
            </strong>
            <p>{[r.deadline, r.method, r.notes].filter(Boolean).join(' · ')}</p>
            {['required', 'optional'].includes(r.status) && link(r.url, '예약처')}
          </div>
        ))}
      {facts.length > 0 && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 leading-relaxed">
          {facts.map(([name, value]) => (
            <div className="contents" key={String(name)}>
              <dt className="max-w-20 font-semibold">{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}
function visitFacts(visit: PlaceInfo['visit'], details: Props['details']) {
  return [
    ['운영시간', !details?.opening_hours.length && compactAiHours(visit.hours)],
    ['운영시간 변경', visit.hours_exceptions?.join(' · ')],
    ['휴무일', !details?.closed_days && visit.closed_days],
    ['브레이크타임', visit.break_time],
    ['마지막 주문', visit.last_order],
    ['입장 마감', visit.last_entry],
    ['입장료', visit.admission],
    ['주차', visit.parking],
  ].filter((row) => row[1]);
}
