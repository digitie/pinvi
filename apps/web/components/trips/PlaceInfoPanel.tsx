'use client';

import { PlaceSources } from '@/components/map/PlaceSources';
import { useCardHours } from '@/lib/useCardHours';

import { SourceIntroduction } from '@/components/map/SourceIntroduction';
import { TemporarilyClosedBadge } from '@/components/map/TemporarilyClosedBadge';
import { VisitGuide } from '@/components/map/VisitGuide';
import { WikipediaIntroduction } from '@/components/map/WikipediaIntroduction';
import { PoiWeatherBadge } from '@/components/weather/WeatherBadge';
import { WeatherForecastBody } from '@/components/weather/WeatherForecastPopup';
import { HoursHeadline, PlaceHours } from '@/components/map/PlaceHours';
import { useFeatureDetailCard } from '@/lib/useFeatureDetailCard';
import { MapLinkButton } from '@/components/map/MapLinkButton';
import { transportInsight } from '@/components/map/TransportPlaceInsights';
import { buildMapLinks } from '@/lib/mapLinks';
import {
  useKakaoPhone,
  usePlaceDetails,
  type PlaceDetailsRefreshState,
  type PlaceDetailsState,
} from '@/lib/usePlaceDetails';
import { useMinuteNow, usePoiWeather } from '@/lib/usePoiWeather';
import { useOpenedPoiWeather } from '@/lib/usePoiWeatherDetail';
import {
  activeAlerts,
  cardIntroduction,
  cardTemporarilyClosed,
  cardVisitGuide,
  closureAsOfLabel,
  cardWikipedia,
  introductionLayout,
  type IntroductionLayout,
  omitShownHours,
  visitGuideHasContent,
  hasAnyPlaceDetail,
  placeDetailsSourceLine,
  telHref,
  type CardHours,
  remainingPlaceDetails,
  todayHoursLine,
  type WeatherAlert,
} from '@pinvi/domain';
import { featureResolutionNotice } from '@pinvi/domain';
import type {
  PoiPlaceDetails,
  SourceIntroduction as SourceIntroductionData,
  TripViewPoi,
} from '@pinvi/schemas';
import {
  AlertTriangle,
  BookOpen,
  Clock,
  ClipboardList,
  CloudSun,
  Globe,
  Info,
  Link2,
  Loader2,
  Map as MapIcon,
  NotebookPen,
  Phone,
  RefreshCw,
  X,
} from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';

const LINK_CLASS = 'break-all text-primary underline-offset-2 hover:underline';

type SectionKey =
  'transport' | 'about' | 'wikipedia' | 'guide' | 'weather' | 'hours' | 'memo' | 'links' | 'maps';

interface SectionDef {
  key: SectionKey;
  title: string;
  icon: ReactNode;
  /** 아이콘 모서리의 작은 표지(예: 특보). 장식이며 뜻은 `badgeLabel`로 이름에 붙는다. */
  badge?: ReactNode;
  badgeLabel?: string;
  content: ReactNode;
}

/**
 * `소개`·`위키백과` 항목(보여 줄 것이 있을 때만 — 빈 항목 없음). 응답이 늦게 와도 앞 항목 버튼이 밀리지 않게
 * 고정 항목 뒤(지도 앱 앞)에 붙는다. 이미지가 깨져 내용이 사라지면 항목도 사라진다(펼침도 풀린다).
 * 위키백과(ADR-082)는 원천 소개문이 없으면 `소개` 안(원천 이미지 아래), 있으면 섞지 않는 별도 항목이다.
 */
function introductionSections(
  introduction: SourceIntroductionData | null,
  layout: IntroductionLayout,
  failedImageUrls: ReadonlySet<string>,
  onImageError: (url: string) => void,
): SectionDef[] {
  const sections: SectionDef[] = [];
  if (layout.about) {
    sections.push({
      key: 'about',
      title: '소개',
      icon: <Info className="h-5 w-5" />,
      content: (
        <div className="space-y-3">
          {layout.sourceInAbout && introduction && (
            <SourceIntroduction
              introduction={introduction}
              testId="place-info-introduction"
              failedImageUrls={failedImageUrls}
              onImageError={onImageError}
            />
          )}
          {layout.wikipediaInAbout && (
            <WikipediaIntroduction wikipedia={layout.wikipediaInAbout} testId="place-info-wiki" />
          )}
        </div>
      ),
    });
  }
  if (layout.wikipediaSeparate) {
    sections.push({
      key: 'wikipedia',
      title: '위키백과',
      icon: <BookOpen className="h-5 w-5" />,
      content: (
        <WikipediaIntroduction wikipedia={layout.wikipediaSeparate} testId="place-info-wiki" />
      ),
    });
  }
  return sections;
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className="text-body">{children}</dd>
    </div>
  );
}

function DetailsList({ details }: { details: PoiPlaceDetails }) {
  return (
    <dl className="space-y-2 text-sm" data-testid="place-info-hours-body">
      {details.opening_hours.length > 0 && (
        <DetailRow label="영업시간">
          <ul data-testid="place-info-opening-hours">
            {details.opening_hours.map((line) => (
              // 출처 원문 이용시간은 여러 줄일 수 있다(Map visitor_info `usage_hours`) — 줄바꿈 보존.
              <li key={line} className="whitespace-pre-line">
                {line}
              </li>
            ))}
          </ul>
        </DetailRow>
      )}
      {details.closed_days && (
        <DetailRow label="휴무일">
          <span className="whitespace-pre-line" data-testid="place-info-closed-days">
            {details.closed_days}
          </span>
        </DetailRow>
      )}
      {details.phone && (
        <DetailRow label="전화">
          <a
            href={telHref(details.phone)}
            className={`inline-flex items-center gap-1 ${LINK_CLASS}`}
            data-testid="place-info-phone"
          >
            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
            {details.phone}
          </a>
        </DetailRow>
      )}
      {details.website && (
        <DetailRow label="웹사이트">
          <a
            href={details.website}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex max-w-full items-center gap-1 ${LINK_CLASS}`}
            data-testid="place-info-website"
          >
            <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {details.website}
          </a>
        </DetailRow>
      )}
    </dl>
  );
}

function RefreshMessage({ refreshState }: { refreshState: PlaceDetailsRefreshState }) {
  if (refreshState.status === 'error') {
    return (
      <p
        role="alert"
        className="mt-2 text-xs text-error-text"
        data-testid="place-info-refetch-error"
      >
        {refreshState.message}
      </p>
    );
  }
  if (refreshState.status === 'done') {
    return (
      <p
        role="status"
        className="mt-2 text-xs text-success-text"
        data-testid="place-info-refetch-done"
      >
        장소 정보를 다시 읽어왔습니다.
      </p>
    );
  }
  return null;
}

/**
 * 저장된 전화가 없을 때 Kakao Local에서 표시 시점에 찾은 전화(ADR-054 — 저장하지 않음). 카카오 출처
 * 표시와 카카오맵 back-link를 함께 둔다. 영업 정보 항목을 펼쳤을 때만 마운트된다(요청 절약).
 */
function KakaoPhone({ tripId, poiId }: { tripId: string; poiId: string }) {
  const match = useKakaoPhone(tripId, poiId, true);
  if (!match?.phone) return null;
  return (
    <div className="mt-2 text-sm" data-testid="place-info-kakao-phone">
      <p className="text-xs font-semibold text-muted">전화 (카카오)</p>
      <p className="flex flex-wrap items-center gap-x-2 text-body">
        <a
          href={telHref(match.phone)}
          className={`inline-flex items-center gap-1 ${LINK_CLASS}`}
          data-testid="place-info-kakao-phone-number"
        >
          <Phone className="h-3.5 w-3.5" aria-hidden="true" />
          {match.phone}
        </a>
        {match.provider_url && (
          <a
            href={match.provider_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-muted underline-offset-2 hover:underline"
            data-testid="place-info-kakao-link"
          >
            출처: 카카오맵
          </a>
        )}
      </p>
    </div>
  );
}

function HoursContent({
  hours,
  tripId,
  poiId,
  state,
  refreshState,
  onRefresh,
}: {
  tripId: string;
  poiId: string;
  hours: CardHours | null;
  state: PlaceDetailsState;
  refreshState: PlaceDetailsRefreshState;
  onRefresh: () => void;
}) {
  const details = remainingPlaceDetails(state.data, hours);
  const refreshing = refreshState.status === 'loading';
  // 저장된 전화(공공데이터)가 있으면 Kakao를 부르지 않는다.
  const needsKakaoPhone = state.status !== 'loading' && !details?.phone;
  let body: ReactNode;
  if (state.status === 'loading' && !details) {
    body = (
      <p className="flex items-center gap-1 text-sm text-muted" role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> 불러오는 중
      </p>
    );
  } else if (hasAnyPlaceDetail(details)) {
    body = <DetailsList details={details} />;
  } else if (hours) {
    body = null;
  } else {
    body = (
      <p className="text-sm text-muted" data-testid="place-info-hours-empty">
        확인된 영업 정보가 없습니다.
      </p>
    );
  }
  return (
    <>
      {hours && <PlaceHours hours={hours} />}
      {body}
      {needsKakaoPhone && <KakaoPhone tripId={tripId} poiId={poiId} />}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="min-w-0 flex-1" data-testid="place-info-hours-source">
          {(!hours || hasAnyPlaceDetail(details)) && placeDetailsSourceLine(details)}
        </span>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing || state.status === 'loading'}
          className="inline-flex min-h-11 items-center gap-1 rounded-sm border border-hairline px-3 text-xs font-semibold text-ink hover:bg-surface-soft disabled:opacity-60"
          data-testid="place-info-refetch"
        >
          {refreshing ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          )}
          다시 읽어오기
        </button>
      </div>
      <RefreshMessage refreshState={refreshState} />
    </>
  );
}

function LinksContent({ userUrl, website }: { userUrl: string | null; website: string | null }) {
  const links = [userUrl, website && website !== userUrl ? website : null].filter(
    (value): value is string => Boolean(value),
  );
  if (links.length === 0) return <p className="text-sm text-muted">링크가 없습니다.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {links.map((url) => (
        <li key={url}>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={LINK_CLASS}
            data-testid={url === userUrl ? 'place-info-user-url' : undefined}
          >
            {url}
          </a>
        </li>
      ))}
    </ul>
  );
}

function PanelSummary({
  tripId,
  poi,
  name,
  details,
  now,
  hours,
  alerts,
  closure,
}: {
  tripId: string;
  poi: TripViewPoi;
  name: string;
  details: PoiPlaceDetails | null;
  now: number;
  hours: CardHours | null;
  alerts: WeatherAlert[];
  /** 원천(고캠핑)이 밝힌 휴장(ADR-085) — 요약에 "현재 휴장" 배지(+ 기준일). 휴장이 아니면 null. */
  closure: { asOf: string | null } | null;
}) {
  const todayHours = hours
    ? hours.headline
    : details && !closure
      ? todayHoursLine(details.opening_hours, now)
      : null;
  const resolutionNotice = featureResolutionNotice(poi.feature_resolution_state);
  return (
    <div className="min-w-0 flex-1">
      <h2 className="truncate text-base font-bold text-ink" data-testid="place-info-title">
        {name}
      </h2>
      <div
        className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-body"
        data-testid="place-info-summary"
      >
        {closure && <TemporarilyClosedBadge testId="place-info-closed" asOf={closure.asOf} />}
        <PoiWeatherBadge tripId={tripId} poiId={poi.poi_id} placeName={name} />
        {todayHours && (
          <span className="inline-flex items-center gap-1" data-testid="place-info-today-hours">
            <Clock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            {hours ? <HoursHeadline hours={hours} /> : todayHours}
          </span>
        )}
      </div>
      {resolutionNotice && (
        <p className="mt-1 text-xs text-error-text" data-testid="place-info-resolution">
          {resolutionNotice}
        </p>
      )}
      {alerts.length > 0 && (
        <p
          className="mt-1 flex items-center gap-1 text-xs font-semibold text-error-text"
          data-testid="place-info-alert"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {alerts.map((alert) => alert.title).join(', ')}
        </p>
      )}
    </div>
  );
}

function SectionToggles({
  sections,
  openSection,
  panelId,
  onToggle,
}: {
  sections: SectionDef[];
  openSection: SectionKey | null;
  panelId: string;
  onToggle: (key: SectionKey | null) => void;
}) {
  // 항목 버튼은 아이콘만(소유자 요청 2026-11-29) — 이름은 aria-label·title(툴팁)로 남기고, 펼친 항목은
  // 반전 색(ink 바탕)과 아래 표지 막대로 구분한다(색만으로 전하지 않는다). 44px 터치 표적은 그대로다.
  return (
    <div
      className="mt-2 flex gap-1 overflow-x-auto border-t border-hairline pt-2"
      role="group"
      aria-label="장소 정보 항목"
      data-testid="place-info-sections"
    >
      {sections.map((section) => {
        const expanded = section.key === openSection;
        const name = section.badgeLabel
          ? `${section.title} (${section.badgeLabel})`
          : section.title;
        return (
          <button
            key={section.key}
            type="button"
            aria-expanded={expanded}
            aria-controls={`${panelId}-${section.key}`}
            aria-label={name}
            title={name}
            onClick={() => onToggle(expanded ? null : section.key)}
            className={`focus-ring relative inline-flex size-11 shrink-0 items-center justify-center rounded-sm ${
              expanded ? 'bg-ink text-canvas' : 'bg-surface-soft text-ink hover:bg-hairline'
            }`}
            data-testid={`place-info-${section.key}-toggle`}
          >
            <span aria-hidden="true">{section.icon}</span>
            {section.badge && (
              <span className="absolute right-1 top-1" aria-hidden="true">
                {section.badge}
              </span>
            )}
            <span
              aria-hidden="true"
              className={`absolute inset-x-3 bottom-1 h-0.5 rounded-full ${
                expanded ? 'bg-canvas' : 'bg-transparent'
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}

export interface PlaceInfoPanelProps {
  tripId: string;
  poi: TripViewPoi;
  coord: { lon: number; lat: number } | null;
  onClose: () => void;
  className?: string;
}

/**
 * 마커를 눌렀을 때 보이는 장소 정보 — 이름·현재 날씨(아이콘·기온·오늘 최고/최저)·오늘 영업시간·특보를
 * 요약으로 늘 보이고, 날씨 예보·영업 정보·메모·링크·지도 앱 열기는 기본으로 접힌 항목 버튼 한 줄로 둔다
 * (지도를 가리는 면적을 줄인다). 항목은 한 번에 하나만 펼친다.
 */
export function PlaceInfoPanel({
  tripId,
  poi,
  coord,
  onClose,
  className = '',
}: PlaceInfoPanelProps) {
  const name = poi.title ?? '장소';
  const panelId = useId();
  const [openSection, setOpenSection] = useState<SectionKey | null>(null);
  const weather = usePoiWeather(tripId, poi.poi_id);
  const card = 'card' in weather ? weather.card : null;
  // "날씨·예보" 항목을 펼친 뒤에만 weather 직접 상세를 읽는다(ADR-086). 요약 줄·특보 표시는 기본 카드 그대로다.
  const openedWeather = useOpenedPoiWeather(
    weather,
    { tripId, poiId: poi.poi_id },
    openSection === 'weather',
  );
  const now = useMinuteNow();
  const alerts = useMemo(() => activeAlerts(card, now), [card, now]);
  const { state, refreshState, refresh } = usePlaceDetails(tripId, poi.poi_id);
  const details = state.data;
  const mapLinks = useMemo(
    () => (coord ? buildMapLinks({ name, lat: coord.lat, lon: coord.lon }) : []),
    [coord, name],
  );
  // 출처 소개(소개문·원본 이미지)·이용 안내는 지도 상세 카드와 같은 서버 투영을 읽는다 — 저장하지 않는다.
  const { card: featureCard } = useFeatureDetailCard(poi.feature_id);
  const hours = useCardHours(featureCard);
  const introduction = cardIntroduction(featureCard);
  const visitGuide = cardVisitGuide(featureCard);
  // 깨진 이미지는 패널이 기억한다 — 항목을 접었다 펴도 다시 받지 않고, 항목 존재와 내용이 같은 기준을 쓴다.
  const [failedImageUrls, setFailedImageUrls] = useState<ReadonlySet<string>>(() => new Set());

  const note = poi.user_note?.trim();
  const sections: SectionDef[] = [
    {
      key: 'weather',
      title: '날씨·예보',
      icon: <CloudSun className="h-5 w-5" />,
      badge: alerts.length > 0 ? <AlertTriangle className="h-3 w-3 text-error-text" /> : undefined,
      badgeLabel: alerts.length > 0 ? '특보 있음' : undefined,
      content: (
        <WeatherForecastBody
          card={openedWeather.card}
          loading={openedWeather.loading}
          failed={openedWeather.failed}
          onRefresh={openedWeather.refresh}
        />
      ),
    },
    {
      key: 'hours',
      title: '영업 정보',
      icon: <Clock className="h-5 w-5" />,
      content: (
        <HoursContent
          hours={hours}
          tripId={tripId}
          poiId={poi.poi_id}
          state={state}
          refreshState={refreshState}
          onRefresh={refresh}
        />
      ),
    },
    memoSection(note),
    {
      key: 'links',
      title: '링크',
      icon: <Link2 className="h-5 w-5" />,
      content: <LinksContent userUrl={poi.user_url} website={details?.website ?? null} />,
    },
  ];
  sections.push(
    ...introductionSections(
      introduction,
      introductionLayout(introduction, cardWikipedia(featureCard), failedImageUrls),
      failedImageUrls,
      (url) => setFailedImageUrls((prev) => new Set(prev).add(url)),
    ),
  );
  // 영업 정보 항목이 이미 보이는 이용시간·휴무는 이용 안내에서 뺀다(같은 원문이 두 번 보이지 않게).
  const guideOmit = omitShownHours(details, visitGuide?.provider);
  if (visitGuideHasContent(visitGuide, { omit: guideOmit })) {
    // 이용 안내(이용시간·휴무·요금·주차·무장애·반려동물)도 값이 있을 때만, 소개 뒤·지도 앱 앞에 붙는다.
    sections.push({
      key: 'guide',
      title: '이용 안내',
      icon: <ClipboardList className="h-5 w-5" />,
      // 패널 제목은 h2(장소 이름)이고 펼친 항목에는 제목이 없다 — 안의 제목은 h3(리뷰 D1).
      content: (
        <VisitGuide
          guide={visitGuide}
          testId="place-info-visit-guide"
          omit={guideOmit}
          headingLevel={3}
        />
      ),
    });
  }
  const insight = featureCard && transportInsight(featureCard, 'place-info');
  if (insight)
    sections.push({
      key: 'transport',
      title: insight.title,
      icon: <ClipboardList className="size-5" />,
      content: insight.content,
    });
  if (mapLinks.length > 0) {
    sections.push({
      key: 'maps',
      title: '지도 앱',
      icon: <MapIcon className="h-5 w-5" />,
      content: (
        <div className="flex gap-2">
          {mapLinks.map((link) => (
            <MapLinkButton key={link.provider} link={link} />
          ))}
        </div>
      ),
    });
  }
  // 펼친 항목이 사라지면(소개 이미지가 깨진 경우) 펼침도 푼다 — 상태 값은 렌더 때 정규화한다.
  const current = sections.find((section) => section.key === openSection) ?? null;
  const shownSection = current?.key ?? null;

  return (
    <aside
      className={`rounded-sm border border-hairline bg-canvas p-3 shadow-overlay ${className}`}
      aria-label={`${name} 장소 정보`}
      data-testid="place-info-panel"
    >
      <header className="flex items-start gap-2">
        <PanelSummary
          tripId={tripId}
          poi={poi}
          name={name}
          details={details}
          now={now}
          hours={hours}
          alerts={alerts}
          closure={
            cardTemporarilyClosed(featureCard) ? { asOf: closureAsOfLabel(featureCard) } : null
          }
        />
        <button
          type="button"
          onClick={onClose}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-surface-soft hover:text-ink"
          aria-label="장소 정보 닫기"
          data-testid="place-info-close"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>
      <SavedPlaceDetails featureCard={featureCard} />
      <SectionToggles
        sections={sections}
        openSection={shownSection}
        panelId={panelId}
        onToggle={setOpenSection}
      />
      {current && (
        <section
          id={`${panelId}-${current.key}`}
          aria-label={current.title}
          className="mt-2"
          data-testid={`place-info-${current.key}`}
        >
          {current.content}
        </section>
      )}
    </aside>
  );
}

function SavedPlaceDetails({
  featureCard,
}: {
  featureCard: ReturnType<typeof useFeatureDetailCard>['card'];
}) {
  return (
    <>
      {featureCard?.kind === 'place' && <PlaceSources card={featureCard} />}
      <div className="mt-1 flex items-start gap-2 text-xs text-muted">
        <span className="shrink-0 rounded-full bg-surface-soft px-2 py-1 font-semibold text-ink">
          일정에 저장됨
        </span>
        {featureCard?.address_line && (
          <span className="py-1 break-words">{featureCard.address_line}</span>
        )}
      </div>
    </>
  );
}

function memoSection(note: string | undefined | null): SectionDef {
  return {
    key: 'memo',
    title: '메모',
    icon: <NotebookPen className="h-5 w-5" />,
    badge: note ? (
      <span className="block size-2 rounded-full bg-primary ring-1 ring-canvas" />
    ) : undefined,
    badgeLabel: note ? '작성됨' : undefined,
    content: note ? (
      <p className="whitespace-pre-wrap break-words text-sm text-body">{note}</p>
    ) : (
      <p className="text-sm text-muted">메모가 없습니다.</p>
    ),
  };
}
