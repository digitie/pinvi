'use client';

import { usePlaceEnrichment } from './AiPlaceInfo';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import { DetailPanel, DetailPanelBody, DetailPanelHeader } from '@/components/map/DetailPanel';
import { FeatureDetailContent } from '@/components/map/FeatureDetailModalController';
import { LandslideNotice } from '@/components/map/LandslideNotice';
import { HoursHeadline, PlaceHours } from '@/components/map/PlaceHours';
import { ExternalLink, PhoneLink } from '@/components/map/DetailLinks';
import { OperationUnconfirmedNotice } from '@/components/map/OperationUnconfirmedBadge';
import { DETAIL_ACTION_CLASS, PlaceActions } from '@/components/map/PlaceDetailParts';
import {
  InfoSections,
  PlaceEncyclopedia,
  PlacePicks,
  SafetyNotices,
} from '@/components/map/PlaceInfo';
import { PlaceSources } from '@/components/map/PlaceSources';
import { RecommendationEvidence } from '@/components/map/RecommendationEvidence';
import { SourceIntroduction } from '@/components/map/SourceIntroduction';
import { ParkLots } from '@/components/map/MoveInfo';
import { PlaceTimetables } from '@/components/map/PlaceTimetables';
import { StationLineMark } from '@/components/map/StationTimetables';
import { TemporarilyClosedBadge } from '@/components/map/TemporarilyClosedBadge';
import { stationLines, transportInsight } from '@/components/map/TransportPlaceInsights';
import { VisitGuide } from '@/components/map/VisitGuide';
import { WikipediaIntroduction } from '@/components/map/WikipediaIntroduction';
import { SkyRow, useSky, type SkyPlace } from '@/components/sky/SkyContext';
import { PoiRiseSetLine } from './TripDayHeader';
import { WeatherBadge } from '@/components/weather/WeatherBadge';
import { WeatherForecastBody } from '@/components/weather/WeatherForecastPopup';
import { useSeen } from '@/lib/detailSection';
import { useDetailSteps, type DetailSteps } from '@/lib/useDetailSteps';
import type { StationTrail } from '@/lib/useStationTrail';
import { tripCategoryLabel } from './tripCategoryLabel';
import { featureCategory } from '@/lib/mobility';
import { useCardHours } from '@/lib/useCardHours';
import { useShowHeritageZones } from '@/lib/heritageZones';
import { useFeatureDetailCard } from '@/lib/useFeatureDetailCard';
import {
  useKakaoPhone,
  usePlaceDetails,
  type PlaceDetailsRefreshState,
  type PlaceDetailsState,
} from '@/lib/usePlaceDetails';
import { useMinuteNow, usePoiWeather } from '@/lib/usePoiWeather';
import { useOpenedPoiWeather } from '@/lib/usePoiWeatherDetail';
import { pendingProps } from '@kor-travel/ui/pending';
import {
  activeAlerts,
  cardIntroduction,
  cardOperationUnconfirmed,
  cardTemporarilyClosed,
  cardVisitGuides,
  cardWikipedia,
  closureAsOfLabel,
  featureResolutionNotice,
  hasAnyPlaceDetail,
  introductionLayout,
  omitShownHours,
  placeDetailsSourceLine,
  remainingPlaceDetails,
  todayHoursLine,
  visitGuideHasContent,
  type CardHours,
  type WeatherAlert,
} from '@pinvi/domain';
import type { FeatureDetailCard, PoiPlaceDetails, TripViewPoi } from '@pinvi/schemas';
import { AlertTriangle, ChevronDown, Globe, Loader2, Phone, RefreshCw, Trash2 } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode, type RefObject } from 'react';

const LINK_CLASS = 'break-all text-primary underline-offset-2 hover:underline';
/** 상세의 칸 하나 — 칸 사이는 얇은 선으로 나눈다. */
const SECTION_CLASS = 'border-t border-hairline pt-3';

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
          <PhoneLink
            phone={details.phone}
            className={`inline-flex items-center gap-1 ${LINK_CLASS}`}
            testId="place-info-phone"
          >
            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
            {details.phone}
          </PhoneLink>
        </DetailRow>
      )}
      {details.website && (
        <DetailRow label="웹사이트">
          <ExternalLink
            url={details.website}
            className={`inline-flex max-w-full items-center gap-1 ${LINK_CLASS}`}
            testId="place-info-website"
          >
            <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {details.website}
          </ExternalLink>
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
        <ErrorText>{refreshState.message}</ErrorText>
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
        <PhoneLink
          phone={match.phone}
          className={`inline-flex items-center gap-1 ${LINK_CLASS}`}
          testId="place-info-kakao-phone-number"
        >
          <Phone className="h-3.5 w-3.5" aria-hidden="true" />
          {match.phone}
        </PhoneLink>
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
  hasGuideHours,
}: {
  hasGuideHours: boolean;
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
        {hasGuideHours ? '영업시간은 이용 안내에서 확인하세요.' : '확인된 영업 정보가 없습니다.'}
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
          disabled={!refreshing && state.status === 'loading'}
          {...pendingProps(refreshing)}
          className="inline-flex min-h-12 items-center gap-1 rounded-full bg-surface-strong px-3 text-xs font-semibold text-ink hover:bg-hairline disabled:opacity-60 aria-disabled:cursor-wait"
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

/** 이름과 값 한 줄. 이름 자리의 폭이 같아 값이 한 줄로 맞는다. */
function InfoRow({
  label,
  testId,
  children,
}: {
  label: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <dl className="m-0 flex items-start gap-3 text-sm text-ink" data-testid={testId}>
      <dt className="w-16 shrink-0 text-muted">{label}</dt>
      <dd className="m-0 min-w-0 flex-1 break-words">{children}</dd>
    </dl>
  );
}

/** 영업 정보 — 오늘 영업시간 한 줄을 늘 보이고, 누르면 주간 시간·전화 등을 펼친다(카카오 전화는 펼친 뒤에만 조회). */
function HoursDisclosure({
  headline,
  action,
  children,
}: {
  headline: ReactNode;
  action: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  return (
    <div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={regionId}
          onClick={() => setOpen(!open)}
          className="focus-ring flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-sm text-left text-sm text-ink"
          data-testid="place-info-hours-toggle"
        >
          {/* 글자를 키워 나란히 들어가지 않으면 값이 이름 아래 줄로 내려간다. */}
          <span className="flex min-w-0 flex-1 flex-wrap gap-x-3">
            <span className="w-16 shrink-0 text-muted">운영 시간</span>
            <span className="min-w-24 flex-1 break-keep">
              <span className={headline ? 'sr-only' : undefined}>영업 정보 </span>
              {headline && <span data-testid="place-info-today-hours">{headline}</span>}
            </span>
          </span>
          <ChevronDown
            className={`size-5 shrink-0 text-muted ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {action}
      </div>
      {open && (
        <section
          id={regionId}
          aria-label="영업 정보"
          className="pb-2 pl-19"
          data-testid="place-info-hours"
        >
          {children}
        </section>
      )}
    </div>
  );
}

function PanelHeader({
  name,
  category,
  subtitle,
  card,
  weather,
  alerts,
  notice,
  phone,
  steps,
}: {
  name: string;
  category: string | null | undefined;
  subtitle: string | undefined;
  phone: string | null | undefined;
  card: FeatureDetailCard | null;
  weather: ReturnType<typeof usePoiWeather>;
  alerts: WeatherAlert[];
  notice: string | null;
  steps: DetailSteps;
}) {
  return (
    <DetailPanelHeader
      steps={steps}
      title={name}
      titleMark={<StationLineMark lines={stationLines(card)?.lines ?? []} />}
      category={category}
      subtitle={subtitle}
      closeLabel="장소 정보 닫기"
      testId="place-info"
      action={
        <WeatherBadge
          card={'card' in weather ? weather.card : null}
          loading={weather.status === 'loading' || weather.status === 'idle'}
          variant="pill"
          buttonRef={steps.weatherButtonRef}
          onOpen={steps.openWeather}
        />
      }
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs [&:not(:empty)]:mt-2">
        {/* 원천(고캠핑)이 밝힌 휴장(ADR-085). */}
        {cardTemporarilyClosed(card) && (
          <TemporarilyClosedBadge testId="place-info-closed" asOf={closureAsOfLabel(card)} />
        )}
        {cardOperationUnconfirmed(card) && (
          <OperationUnconfirmedNotice testId="place-info-unconfirmed" phone={phone} />
        )}
        {notice && (
          <p className="text-error-text" data-testid="place-info-resolution">
            {notice}
          </p>
        )}
        {alerts.length > 0 && (
          <p
            className="flex items-center gap-1 font-semibold text-error-text"
            data-testid="place-info-alert"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {alerts.map((alert) => alert.title).join(', ')}
          </p>
        )}
      </div>
    </DetailPanelHeader>
  );
}

/** 소개·위키백과·이용 안내 — 값이 있을 때만 칸이 생긴다. */
function IntroductionSections({
  card,
  details,
  guides,
  extraGuide,
}: {
  card: FeatureDetailCard | null;
  details: PoiPlaceDetails | null;
  guides: ReturnType<typeof cardVisitGuides>;
  extraGuide: ReactNode;
}) {
  const [failedImageUrls, setFailedImageUrls] = useState<ReadonlySet<string>>(() => new Set());
  const introduction = cardIntroduction(card);
  const article = card?.kind === 'place' ? card.article : null;
  const layout = introductionLayout(introduction, cardWikipedia(card), failedImageUrls);
  // 영업 정보가 이미 보이는 이용시간·휴무는 이용 안내에서 뺀다(같은 원문이 두 번 보이지 않게).
  const visitGuides = guides
    .map((guide) => ({ guide, omit: omitShownHours(details, guide.provider) }))
    .filter(({ guide, omit }) => visitGuideHasContent(guide, { omit }));
  return (
    <>
      {layout.about && (
        <section aria-label="소개" className={SECTION_CLASS} data-testid="place-info-about">
          <div className="space-y-3">
            {layout.sourceInAbout && introduction && (
              <SourceIntroduction
                introduction={introduction}
                testId="place-info-introduction"
                failedImageUrls={failedImageUrls}
                onImageError={(url) => setFailedImageUrls((prev) => new Set(prev).add(url))}
              />
            )}
            {layout.wikipediaInAbout && (
              <WikipediaIntroduction wikipedia={layout.wikipediaInAbout} testId="place-info-wiki" />
            )}
          </div>
        </section>
      )}
      {!introduction?.overview && <PlaceEncyclopedia article={article} />}
      {(visitGuides.length > 0 || extraGuide) && (
        <section aria-label="이용 안내" className={SECTION_CLASS} data-testid="place-info-guide">
          <h3 className="mb-1.5 text-sm font-semibold text-ink">이용 안내</h3>
          <div className="space-y-3">
            {visitGuides.map(({ guide, omit }, index) => (
              <VisitGuide
                key={guide.provider}
                guide={guide}
                testId={`place-info-visit-guide${index ? `-${index + 1}` : ''}`}
                omit={omit}
              />
            ))}
            {extraGuide}
          </div>
        </section>
      )}
      <InfoSections sections={card?.info_sections} />
      {card && <ParkLots parkId={card.park_id} address={card.address_line} />}
      {introduction?.overview && <PlaceEncyclopedia article={article} />}
      {layout.wikipediaSeparate && (
        <section aria-label="위키백과" className={SECTION_CLASS} data-testid="place-info-wikipedia">
          <WikipediaIntroduction wikipedia={layout.wikipediaSeparate} testId="place-info-wiki" />
        </section>
      )}
    </>
  );
}

/** 펼쳐 둔 날씨 — 기본 카드를 먼저 그리고, 화면에 들어온 뒤에만 날씨 상세(ADR-086)를 읽는다. */
function WeatherSection({
  riseSet,
  sky,
  target,
  weather,
  ready,
  sectionRef,
}: {
  riseSet: TripViewPoi['rise_set'];
  /** 해·달 화면을 열 장소. 좌표나 날짜가 없으면 없다. */
  sky: SkyPlace | null;
  target: { tripId: string; poiId: string };
  weather: ReturnType<typeof usePoiWeather>;
  ready: boolean;
  sectionRef: RefObject<HTMLElement | null>;
}) {
  const canOpenSky = useSky() != null;
  const opened = useOpenedPoiWeather(weather, target, useSeen(sectionRef, ready));
  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label="날씨·예보"
      className={`${SECTION_CLASS} outline-hidden`}
      data-testid="place-info-weather"
    >
      {canOpenSky && sky ? (
        <SkyRow place={sky} testId="trip-poi-rise-set" />
      ) : (
        <PoiRiseSetLine riseSet={riseSet} />
      )}
      <WeatherForecastBody
        card={opened.card}
        loading={opened.loading}
        failed={opened.failed}
        onRefresh={opened.refresh}
      />
    </section>
  );
}

/** 메모·주소·전화 줄 — 있는 것만. 전화는 동작 줄에 두지 않는 역만 넘긴다. */
function PlaceFacts({
  note,
  address,
  phone,
}: {
  note?: string | null;
  address?: string | null;
  phone?: string | null;
}) {
  return (
    <>
      {note && (
        <InfoRow label="메모" testId="place-info-memo">
          <span className="whitespace-pre-wrap text-body">{note}</span>
        </InfoRow>
      )}
      {address && (
        <InfoRow label="주소" testId="place-info-address">
          {address}
        </InfoRow>
      )}
      {phone && (
        <InfoRow label="전화">
          <PhoneLink phone={phone} className={LINK_CLASS}>
            {phone}
          </PhoneLink>
        </InfoRow>
      )}
    </>
  );
}

function PlaceLinks({ urls }: { urls: string[] }) {
  if (urls.length === 0) return null;
  return (
    <InfoRow label="링크" testId="place-info-links">
      {urls.map((url) => (
        <ExternalLink key={url} url={url} className={`block py-0.5 ${LINK_CLASS}`}>
          {url}
        </ExternalLink>
      ))}
    </InfoRow>
  );
}

export interface PlaceInfoPanelProps {
  tripId: string;
  poi: TripViewPoi;
  coord: { lon: number; lat: number } | null;
  visitDate?: string | null;
  canRefreshAi?: boolean;
  onStaleConsent?: () => void;
  /** 일정에서의 자리 — "2일차 3번째". */
  visit?: { day: number; stop: number } | null;
  /** 옆 역으로 옮겨 간 길(`useStationTrail(poi_id)`). */
  trail: StationTrail;
  onClose: () => void;
  onShowInPlan?: () => void;
  onRemoveFromPlan?: () => void;
  removeDisabled?: boolean;
  /** 목록에서 연 상세 — 닫기 버튼은 날씨 위치에서도 바로 목록으로 간다. */
  closeDirect?: boolean;
}

/**
 * 여행에 담은 장소의 상세. 머리글(이름·날씨 버튼·닫기)과 동작 줄(저장·길찾기·전화) 아래로 추천 근거, 메모, 주소·영업,
 * 소개, 날씨를 접지 않고 이어서 보인다. 역은 방향별 열차 카드가 동작 줄보다 먼저다.
 */
export function PlaceInfoPanel({ onClose, trail, closeDirect, ...props }: PlaceInfoPanelProps) {
  const station = trail.current;
  const detailSteps = useDetailSteps(station?.featureId ?? props.poi.poi_id);
  const steps = closeDirect ? { ...detailSteps, onCloseClick: () => undefined } : detailSteps;
  return (
    <DetailPanel
      steps={steps}
      trail={trail}
      onClose={onClose}
      label={`${station?.name ?? props.poi.title ?? '장소'} 장소 정보`}
      testId="place-info-panel"
    >
      {station ? (
        <FeatureDetailContent
          key={station.featureId}
          featureId={station.featureId}
          fallbackTitle={station.name}
          steps={steps}
          trail={trail}
        />
      ) : (
        <PlaceInfoContent
          key={JSON.stringify([
            props.tripId,
            props.poi.poi_id,
            props.poi.version,
            props.poi.feature_id,
          ])}
          {...props}
          steps={steps}
          trail={trail}
        />
      )}
    </DetailPanel>
  );
}

function skyPlaceOf(
  poi: TripViewPoi,
  coord: PlaceInfoPanelProps['coord'],
  date: string | null | undefined,
): SkyPlace | null {
  if (!coord || !date) return null;
  return { ...coord, name: poi.title ?? '장소', date, arrival: poi.planned_arrival_at };
}

function PlaceInfoContent({
  tripId,
  poi,
  coord,
  visit,
  visitDate,
  canRefreshAi,
  onStaleConsent,
  steps,
  trail,
  onShowInPlan,
  onRemoveFromPlan,
  removeDisabled,
}: Omit<PlaceInfoPanelProps, 'onClose' | 'closeDirect'> & {
  steps: DetailSteps;
}) {
  const name = poi.title ?? '장소';
  const now = useMinuteNow();
  const weather = usePoiWeather(tripId, poi.poi_id);
  const weatherCard = 'card' in weather ? weather.card : null;
  const alerts = useMemo(() => activeAlerts(weatherCard, now), [weatherCard, now]);
  const { state, refreshState, refresh } = usePlaceDetails(tripId, poi.poi_id);
  const details = state.data;
  // 출처 소개(소개문·원본 이미지)·이용 안내는 지도 상세 카드와 같은 서버 투영을 읽는다 — 저장하지 않는다.
  const { card, loading } = useFeatureDetailCard(poi.feature_id);
  useShowHeritageZones(card);
  const hours = useCardHours(card);
  const guides = cardVisitGuides(card);
  const enrichment = usePlaceEnrichment({
    tripId,
    poiId: poi.poi_id,
    date: visitDate,
    canRefresh: canRefreshAi,
    poiVersion: poi.version,
    onStaleConsent,
    details,
    guides,
    hasCardHours: Boolean(hours),
    userUrl: poi.user_url,
  });
  const todayHours =
    details && !cardTemporarilyClosed(card) ? todayHoursLine(details.opening_hours, now) : null;
  const station = stationLines(card);
  const insight = card && transportInsight(card, 'place-info');
  const category = tripCategoryLabel(poi.feature.category_label, featureCategory(card));

  const actions = (timetable: ReactNode) => (
    <PlaceActions
      saved
      onShowInPlan={onShowInPlan}
      name={name}
      address={card?.address_line}
      coord={coord}
      phone={station ? null : details?.phone}
      extra={
        <>
          {onRemoveFromPlan && (
            <button
              type="button"
              className={`${DETAIL_ACTION_CLASS} disabled:opacity-50`}
              disabled={removeDisabled}
              aria-haspopup="dialog"
              onClick={onRemoveFromPlan}
            >
              <Trash2 className="size-4 text-error-text" aria-hidden="true" />
              <span className="text-error-text">일정에서 삭제</span>
            </button>
          )}
          {timetable}
        </>
      }
    />
  );
  return (
    <>
      <PanelHeader
        name={name}
        category={category}
        subtitle={visit ? `${visit.day}일차 ${visit.stop}번째` : undefined}
        card={card}
        weather={weather}
        alerts={alerts}
        notice={featureResolutionNotice(poi.feature_resolution_state)}
        phone={details?.phone ?? (card?.kind === 'place' ? card.phone : null)}
        steps={steps}
      />
      <DetailPanelBody steps={steps} className="space-y-3" testId="place-info-scroll">
        <LandslideNotice card={card} />
        <SafetyNotices card={card} alertCheck={weatherCard?.alert_check} />
        <PlaceTimetables card={card} testId="place-info" actions={actions} trail={trail} />
        {insight && (
          <section aria-label={insight.title} data-testid="place-info-transport">
            {insight.content}
          </section>
        )}
        {card && <RecommendationEvidence card={card} />}
        <PlacePicks picks={card?.picks} />
        <div className={`space-y-2 ${SECTION_CLASS}`}>
          <PlaceFacts
            note={poi.user_note?.trim()}
            address={card?.address_line}
            phone={station ? details?.phone : null}
          />
          <HoursDisclosure
            action={enrichment.infoButton}
            headline={hours?.headline ? <HoursHeadline hours={hours} /> : todayHours}
          >
            <HoursContent
              hours={hours}
              tripId={tripId}
              poiId={poi.poi_id}
              state={state}
              refreshState={refreshState}
              onRefresh={refresh}
              hasGuideHours={enrichment.hasGuideHours}
            />
          </HoursDisclosure>
          <PlaceLinks
            urls={[...new Set([poi.user_url, details?.website, enrichment.homepage])].filter(
              (url) => url != null,
            )}
          />
          {card?.kind === 'place' && <PlaceSources card={card} category={category} />}
        </div>
        <IntroductionSections
          card={card}
          details={details}
          guides={guides}
          extraGuide={enrichment.guide}
        />
        {enrichment.sections}
        <WeatherSection
          riseSet={poi.rise_set}
          sky={skyPlaceOf(poi, coord, visitDate)}
          target={{ tripId, poiId: poi.poi_id }}
          weather={weather}
          ready={!loading}
          sectionRef={steps.weatherRef}
        />
      </DetailPanelBody>
    </>
  );
}
