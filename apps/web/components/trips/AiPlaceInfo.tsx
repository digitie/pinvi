'use client';
import { useRef, type ReactNode } from 'react';
import type { PoiPlaceDetails } from '@pinvi/schemas';
import { API_BASE_URL } from '@/lib/api';
import { safeExternalUrl } from '@pinvi/domain';
import { useAiPlaceInfo, type PlaceInfo, type ReportField } from '@/lib/useAiPlaceInfo';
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
function PlaceNotice({ notice, status }: { notice?: string | null; status?: string }) {
  const message = notice ?? (status === 'pending' ? 'AI로 장소 정보를 검색하고 있습니다.' : null);
  return message ? (
    <p role="status" className="text-sm text-muted">
      {message}
    </p>
  ) : null;
}

function ResearchHeading({ data }: { data: PlaceInfo }) {
  return (
    <header className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 className="font-bold">AI 추가 정보</h3>
        <span className="text-sm font-semibold">
          AI 신뢰도 {data.confidence == null ? '미평가' : data.confidence + '/5'}
        </span>
      </div>
      <p className="text-xs text-muted">
        {Object.keys(data.checked_fields).length > 0 && '최근 조사 · '}
        {koreanDate(new Date(data.checked_at))} 확인 · 5점이 가장 높습니다.
      </p>
      {data.confidence === 1 && (
        <p className="text-xs">근거가 부족하거나 서로 달라요. 방문 전 공식 안내를 확인해 주세요.</p>
      )}
    </header>
  );
}

export function AiPlaceInfo({ tripId, poiId, date, details, userUrl, canRefresh = true }: Props) {
  const { result, sending, error, refresh, report, reportState } = useAiPlaceInfo(tripId, poiId);
  const data = result?.data;
  if (!data) return <PlaceNotice notice={result?.notice} status={result?.status} />;
  const day = date || koreanDate(new Date());
  const matches = (x: Period) =>
    (!x.start_date || x.start_date <= day) && (!x.end_date || day <= x.end_date);
  const museum = ['museum', 'gallery'].includes(data.category);
  function sources(ids: string[]) {
    const wanted = new Set(ids);
    return data?.sources
      .filter((s) => wanted.has(s.id))
      .map((s) => (
        <small key={s.id} className="block text-xs">
          {link(s.url, '출처 · ' + s.title)}
        </small>
      ));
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
        <figcaption>
          {sectionActions('photos')}
          {sources([p.source_id])}
        </figcaption>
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
          className="min-h-9 text-muted underline underline-offset-2"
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
  const content = [
    menus,
    board,
    facts,
    notices,
    data.reservations,
    data.family,
    data.reviews,
    result.refreshable,
  ];
  if (!museum && !homepage && !content.some((items) => items.length))
    return <ResearchHeading data={data} />;
  return (
    <section
      aria-label="AI 추가 정보"
      className="space-y-3 border-t border-hairline pt-3 text-sm [overflow-wrap:anywhere]"
    >
      <ResearchHeading data={data} />
      <VisitSummary
        data={data}
        details={details}
        userUrl={userUrl}
        notices={notices}
        facts={facts}
        sources={sources}
        sectionActions={sectionActions}
      />
      {museum ? (
        !closed && (
          <Exhibitions
            exhibitions={data.exhibitions}
            day={day}
            matches={matches}
            images={images}
            photo={photo}
            sources={sources}
            sectionActions={sectionActions}
          />
        )
      ) : (
        <>
          {menus.length > 0 && (
            <div>
              <h4 className="font-bold">{menus[0]?.featured ? '대표 메뉴' : '확인한 메뉴'}</h4>
              {sectionActions('menus')}
              <div className="grid grid-cols-2 gap-3">
                {menus.slice(0, 4).map((m) => (
                  <div key={m.id}>
                    {images(m.photo_ids)
                      .slice(0, 1)
                      .map((p) => photo(p))}
                    <strong>{m.name}</strong>
                    <p>{m.price_krw != null && m.price_krw.toLocaleString('ko-KR') + '원'}</p>
                    {sources(m.source_ids)}
                  </div>
                ))}
              </div>
            </div>
          )}
          {board.length > 0 && (
            <Popup title="메뉴판" trigger="메뉴판 확대">
              {board.map((p) => photo(p, true))}
            </Popup>
          )}
        </>
      )}
      {(['family', 'reviews'] as const).map(
        (key) =>
          data[key].length > 0 && (
            <div key={key}>
              <h4 className="font-bold">{key === 'family' ? '아이와 함께' : '후기 요약'}</h4>
              {sectionActions(key)}
              {data[key].slice(0, key === 'reviews' ? 3 : undefined).map((item) => (
                <div key={JSON.stringify(item)}>
                  {[item.menu_id && menuNames.get(item.menu_id), item.text]
                    .filter(Boolean)
                    .join(' · ')}
                  {sources(item.source_ids)}
                </div>
              ))}
            </div>
          ),
      )}
      <RefreshStatus
        pending={sending || result.refreshing}
        canRefresh={canRefresh}
        fields={result.refreshable}
        error={error}
        refresh={refresh}
      />
    </section>
  );
}

function Exhibitions({
  exhibitions,
  day,
  matches,
  images,
  photo,
  sources,
  sectionActions,
}: {
  exhibitions: PlaceInfo['exhibitions'];
  day: string;
  matches: (item: Period) => boolean;
  images: (ids: string[]) => PlaceInfo['photos'];
  photo: (item: PlaceInfo['photos'][number], large?: boolean) => ReactNode;
  sources: (ids: string[]) => ReactNode;
  sectionActions: (field: ReportField) => ReactNode;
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
      {sectionActions('exhibitions')}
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
                {sources(x.source_ids)}
              </Popup>
              <p>
                {x.start_date && x.start_date > day && '예정 · '}
                {unknownDates.has(x.id) && '일정 확인 필요 '}
                {x.permanent ? '상설' : period(x)}
              </p>
              <p>
                {[x.venue, x.admission, x.booking_url && '예매처 있음'].filter(Boolean).join(' · ')}
              </p>
              {sources(x.source_ids)}
            </article>
          ))}
        </Popup>
      )}
    </div>
  );
}

function RefreshStatus({
  pending,
  canRefresh,
  fields,
  error,
  refresh,
}: {
  pending: boolean;
  canRefresh: boolean;
  fields: string[];
  error: boolean;
  refresh: () => void;
}) {
  return (
    <div role="status">
      {pending
        ? '업데이트 중'
        : canRefresh &&
          fields.length > 0 && (
            <>
              <p className="mb-1 text-xs text-muted">
                확인 후 3개월 경과 또는 전시 종료 · {fields.map((k) => labels[k] ?? k).join(', ')}
              </p>
              <button type="button" className={button} onClick={refresh}>
                장소 정보 업데이트
              </button>
            </>
          )}
      {error && <p>업데이트 요청을 확인하지 못했습니다.</p>}
    </div>
  );
}

function VisitSummary({
  data,
  details,
  userUrl,
  notices,
  facts,
  sources,
  sectionActions,
}: Pick<Props, 'details' | 'userUrl'> & {
  data: PlaceInfo;
  notices: PlaceInfo['notices'];
  facts: ReturnType<typeof visitFacts>;
  sources: (ids: string[]) => ReactNode;
  sectionActions: (field: ReportField) => ReactNode;
}) {
  const { homepage, visit, reservations } = data;
  return (
    <>
      {' '}
      {notices.length > 0 && sectionActions('notices')}
      {notices.map((n) => (
        <div key={JSON.stringify(n)} className="rounded-md border border-current p-3">
          <strong>{n.text}</strong>
          <p>
            {period(n)} {!n.end_date && '공식 안내 확인'}
          </p>
          {sources(n.source_ids)}
        </div>
      ))}
      {homepage && !details?.website && homepage.url !== userUrl && (
        <div>
          {link(
            homepage.url,
            (homepage.scope === 'brand' ? '브랜드 홈페이지' : '공식 홈페이지') +
              ' · ' +
              homepage.title,
          )}
          {homepage.operator}
          {sectionActions('homepage')}
          {sources(homepage.source_ids)}
        </div>
      )}
      {reservations.length > 0 && sectionActions('reservations')}
      {reservations.map((r) => (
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
          {sources(r.source_ids)}
        </div>
      ))}
      {facts.length > 0 && (
        <div>
          {facts.map(([name, value]) => (
            <p key={String(name)}>
              <b>{name}</b> {value}
            </p>
          ))}
          {sectionActions('visit')}
          {sources(visit.source_ids)}
        </div>
      )}
    </>
  );
}
function visitFacts(visit: PlaceInfo['visit'], details: Props['details']) {
  return [
    ['운영시간', !details?.opening_hours.length && visit.hours],
    ['운영시간 변경', visit.hours_exceptions?.join(' · ')],
    ['휴무일', !details?.closed_days && visit.closed_days],
    ['브레이크타임', visit.break_time],
    ['마지막 주문', visit.last_order],
    ['입장 마감', visit.last_entry],
    ['입장료', visit.admission],
    ['주차', visit.parking],
  ].filter((row) => row[1]);
}
