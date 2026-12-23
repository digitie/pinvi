'use client';

import { featureCategory } from '@/lib/mobility';
import { PlaceSources } from '@/components/map/PlaceSources';
import { useCardHours } from '@/lib/useCardHours';
import type { StationTrail } from '@/lib/useStationTrail';

import { withOccurrenceKeys } from '@/lib/occurrenceKeys';
import { EXTERNAL_PROVIDER_LABEL } from '@/lib/sourceAttributionLabels';
import { RecommendationEvidence } from './RecommendationEvidence';
import type { ContainingArea, ExternalEnrichment, FeatureDetailCard } from '@pinvi/schemas';
import {
  AlertTriangle,
  Clock,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Phone,
  Trees,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { OperationUnconfirmedNotice } from '@/components/map/OperationUnconfirmedBadge';
import { PlaceHours } from '@/components/map/PlaceHours';
import { SourceIntroduction } from '@/components/map/SourceIntroduction';
import { TemporarilyClosedBadge } from '@/components/map/TemporarilyClosedBadge';
import { PhoneLink } from '@/components/map/DetailLinks';
import { PlaceActions } from '@/components/map/PlaceDetailParts';
import { FerryTimetables } from '@/components/map/FerryTimetables';
import { StationTimetables } from '@/components/map/StationTimetables';
import {
  ferryPortKey,
  stationLines,
  TransportPlaceInsights,
} from '@/components/map/TransportPlaceInsights';
import { VisitGuide } from '@/components/map/VisitGuide';
import { WikipediaIntroduction } from '@/components/map/WikipediaIntroduction';
import {
  cardIntroduction,
  cardOperationUnconfirmed,
  cardTemporarilyClosed,
  cardVisitGuides,
  closedPlaceNotice,
  closureAsOfLabel,
  cardWikipedia,
  visitGuideHasContent,
  wikipediaPlacement,
} from '@pinvi/domain';

/**
 * 위키백과 칸(ADR-082) — `slot`이 표시 규칙(`wikipediaPlacement`)과 맞을 때만 그린다. 원천 소개문이 없으면
 * `intro`(소개 자리, 주소 위), 있으면 `separate`(이용 안내 뒤 별도 "위키백과" 구역).
 */
function CardWikipedia({
  card,
  slot,
  testId,
}: {
  card: FeatureDetailCard;
  slot: 'intro' | 'separate';
  testId: string;
}) {
  const wikipedia = cardWikipedia(card);
  if (!wikipedia || wikipediaPlacement(cardIntroduction(card), wikipedia) !== slot) return null;
  const block = <WikipediaIntroduction wikipedia={wikipedia} testId={`${testId}-wikipedia`} />;
  if (slot === 'intro') return block;
  return (
    <section
      aria-label="위키백과"
      className="border-t border-hairline pt-3"
      data-testid={`${testId}-wikipedia-section`}
    >
      {block}
    </section>
  );
}

/**
 * 분류 줄 — 표시용 분류 이름과, 원천(고캠핑)이 밝힌 휴장이면 "현재 휴장" 배지(ADR-085). 기간·사유는 이용 안내 휴무 줄
 * 원문이 맡는다. 둘 다 없으면 줄이 없다.
 */
function CategoryLine({
  card,
  testId,
  headerCategory,
}: {
  card: FeatureDetailCard;
  testId: string;
  headerCategory?: string | null;
}) {
  const closed = cardTemporarilyClosed(card);
  const unconfirmed = cardOperationUnconfirmed(card);
  const category = featureCategory(card);
  const label = headerCategory === category ? null : category;
  if (!label && !closed && !unconfirmed) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {label && (
        <p className="text-xs font-medium text-muted" data-testid={`${testId}-category`}>
          {label}
        </p>
      )}
      {closed && (
        <TemporarilyClosedBadge testId={`${testId}-closed`} asOf={closureAsOfLabel(card)} />
      )}
      {unconfirmed && (
        <OperationUnconfirmedNotice
          testId={`${testId}-unconfirmed`}
          phone={card.kind === 'place' ? card.phone : null}
        />
      )}
    </div>
  );
}

/**
 * Feature 상세 detail-card 본문(TDR, ADR-056, F5). kind별 일반 사용자 노출 필드만 렌더하고, 옵트인
 * 외부 enrichment(카카오/네이버, display-only)를 attribution + back-link과 함께 보여준다. 순수 표현
 * 컴포넌트(데이터 로딩은 `useFeatureDetailCard`가 담당).
 */
export interface FeatureDetailCardBodyProps {
  headerCategory?: string | null;
  card: FeatureDetailCard;
  /** enrichment(providers) 요청이 이미 걸렸는지 — true면 결과/로딩을 보여준다. */
  enrichmentRequested?: boolean;
  /** enrichment 재조회 진행 중. */
  enriching?: boolean;
  /** "더 보기"를 눌렀을 때(place kind에서만 노출). */
  onLoadEnrichment?: () => void;
  /** 역 상세에서 옆 역으로 옮겨 간 길. 없으면 역 이름만 보인다. */
  trail?: StationTrail;
  testId?: string;
}

function Row({
  icon,
  children,
  testId,
}: {
  icon: ReactNode;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <div className="flex items-start gap-2 text-sm text-ink" data-testid={testId}>
      <span className="mt-0.5 shrink-0 text-muted" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function EnrichmentRow({ row }: { row: ExternalEnrichment }) {
  const label = EXTERNAL_PROVIDER_LABEL[row.provider];
  return (
    <li
      className="rounded-sm border border-hairline p-2.5"
      data-testid={`feature-detail-enrichment-${row.provider}`}
      data-matched={row.matched ? 'true' : 'false'}
    >
      <div className="flex items-center justify-between gap-2">
        {/* attribution 필수(ADR-054 M19) */}
        <span className="text-xs font-semibold text-muted">{label}</span>
        {row.provider_url && (
          <a
            href={row.provider_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-legal-link hover:underline"
            data-testid={`feature-detail-enrichment-${row.provider}-link`}
          >
            지도에서 보기
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
      </div>
      {row.matched ? (
        <div className="mt-1 space-y-0.5">
          {row.name && <p className="truncate text-sm text-ink">{row.name}</p>}
          {row.address && <p className="truncate text-xs text-body">{row.address}</p>}
          {row.phone && <p className="text-xs text-body">{row.phone}</p>}
        </div>
      ) : (
        <p className="mt-1 text-xs text-muted">일치하는 외부 정보 없음</p>
      )}
    </li>
  );
}

export function FeatureDetailCardBody(...args: Parameters<typeof useFeatureDetailCardBodyModel>) {
  const viewModel = useFeatureDetailCardBodyModel(...args);
  if (viewModel.renderBranch === 'render0')
    return <FeatureDetailCardBodyView0 viewModel={viewModel} />;
  return null;
}

function useFeatureDetailCardBodyModel({
  card,
  headerCategory,
  enrichmentRequested = false,
  enriching = false,
  onLoadEnrichment,
  trail,
  testId = 'feature-detail-card-body',
}: FeatureDetailCardBodyProps) {
  return {
    renderBranch: 'render0' as const,
    headerCategory,
    card,
    enriching,
    enrichmentRequested,
    onLoadEnrichment,
    trail,
    testId,
  };
}

type FeatureDetailCardBodyView0Model = Extract<
  ReturnType<typeof useFeatureDetailCardBodyModel>,
  { renderBranch: 'render0' }
>;
function FeatureDetailCardBodyView0({ viewModel }: { viewModel: FeatureDetailCardBodyView0Model }) {
  return <FeatureDetailCardBodyView0Part0 viewModel={viewModel} />;
}

function FeatureDetailCardBodyView0Part0({
  viewModel,
}: {
  viewModel: FeatureDetailCardBodyView0Model;
}) {
  const { testId, card } = viewModel;
  const introduction = cardIntroduction(card);
  const visitGuides = cardVisitGuides(card).filter((guide) => visitGuideHasContent(guide));
  const closed = closedPlaceNotice(card.closed_on);
  return (
    <div
      className="space-y-3"
      data-testid={testId}
      data-kind={card.kind}
      data-feature-id={card.feature_id}
    >
      {closed && (
        <p
          className="flex items-start gap-1 text-sm text-ink"
          role="status"
          data-testid={`${testId}-ended`}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          {closed}
        </p>
      )}
      {card.degraded_providers.length > 0 && (
        <p
          className="flex items-center gap-1 text-xs text-muted"
          role="status"
          data-testid={`${testId}-enrichment-degraded`}
        >
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          일부 상세 정보를 불러오지 못했습니다.
        </p>
      )}
      <CategoryLine headerCategory={viewModel.headerCategory} card={card} testId={testId} />
      <CardActions card={card} testId={testId} trail={viewModel.trail} />
      <RecommendationEvidence card={card} />
      {/* 출처 소개(원본 이미지·소개문·출처/공공누리 표시) — place·축제(event)만, 값이 없으면 블록이 없다. */}
      {introduction && (
        <SourceIntroduction introduction={introduction} testId={`${testId}-introduction`} />
      )}
      <CardWikipedia card={card} slot="intro" testId={testId} />
      {card.address_line && (
        <Row icon={<MapPin className="h-4 w-4" />} testId={`${testId}-address`}>
          {card.address_line}
        </Row>
      )}
      {card.containing_areas.length > 0 && (
        <ContainingAreas areas={card.containing_areas} testId={testId} />
      )}

      {card.kind === 'place' && (
        <>
          <PlaceFacts card={card} testId={testId} />
          <PlaceSources card={card} category={featureCategory(card)} />
        </>
      )}
      {/* 공항 운항·주차(ADR-086), 고속도로 휴게소 방향별 유가·먹거리(Transport — 휴게소 칩, 2026-12-02)
          — 서버 플래그가 false면 칸도 요청도 없다. */}
      <TransportPlaceInsights card={card} testId={testId} />

      {card.kind === 'event' && <EventFacts card={card} testId={testId} />}

      {card.kind === 'notice' && <NoticeFacts card={card} testId={testId} />}

      {/* 이용 안내(이용시간·휴무·요금·주차·무장애·반려동물) — 출처 문장 그대로, 값이 없으면 블록이 없다. */}
      {visitGuides.length > 0 && (
        <section
          aria-label="이용 안내"
          className="border-t border-hairline pt-3"
          data-testid={`${testId}-visit-guide-section`}
        >
          <h3 className="mb-1.5 text-xs font-semibold text-ink">이용 안내</h3>
          <div className="space-y-3">
            {visitGuides.map((guide, index) => (
              <VisitGuide
                key={guide.provider}
                guide={guide}
                testId={`${testId}-visit-guide${index ? `-${index + 1}` : ''}`}
              />
            ))}
          </div>
        </section>
      )}

      {/* 원천 소개문이 있을 때의 위키백과 — 원천 소개와 섞지 않는 별도 칸(출처·CC BY-SA 링크 포함). */}
      <CardWikipedia card={card} slot="separate" testId={testId} />

      {card.kind === 'price' && card.items.length > 0 && (
        <FeatureDetailCardBodyView0Part0Part0 viewModel={viewModel} />
      )}

      {card.homepage_url && (
        <Row icon={<Globe className="h-4 w-4" />} testId={`${testId}-homepage`}>
          <a
            href={card.homepage_url}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-legal-link hover:underline"
          >
            홈페이지
          </a>
        </Row>
      )}

      {/* 옵트인 외부 enrichment — place kind만(ADR-056). */}
      {card.kind === 'place' && <FeatureDetailCardBodyView0Part0Part1 viewModel={viewModel} />}
    </div>
  );
}

function FeatureDetailCardBodyView0Part0Part0({
  viewModel,
}: {
  viewModel: FeatureDetailCardBodyView0Model;
}) {
  const { testId, card } = viewModel;
  if (card.kind !== 'price') return null;
  return (
    <ul
      className="divide-y divide-hairline rounded-sm border border-hairline"
      data-testid={`${testId}-price`}
    >
      {withOccurrenceKeys(card.items, (item) => JSON.stringify([item.name, item.price])).map(
        ({ item, key }) => (
          <li key={key} className="flex justify-between gap-2 px-3 py-2 text-sm">
            <span className="text-ink">{item.name}</span>
            <span className="text-body">
              {item.price ?? '-'}
              {card.unit ? ` ${card.unit}` : ''}
            </span>
          </li>
        ),
      )}
    </ul>
  );
}

function FeatureDetailCardBodyView0Part0Part1({
  viewModel,
}: {
  viewModel: FeatureDetailCardBodyView0Model;
}) {
  const { enrichmentRequested, onLoadEnrichment, enriching, testId, card } = viewModel;
  return (
    <div className="border-t border-hairline pt-3 only:border-0 only:pt-0">
      {!enrichmentRequested ? (
        <button
          type="button"
          onClick={onLoadEnrichment}
          disabled={enriching}
          data-testid={`${testId}-load-enrichment`}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border border-hairline px-3 text-sm font-semibold text-ink hover:bg-surface-soft disabled:opacity-50"
        >
          카카오·네이버에서 더 보기
        </button>
      ) : enriching ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          외부 정보 불러오는 중…
        </div>
      ) : (
        <div className="space-y-2">
          <ul className="space-y-2">
            {card.enrichment.map((row) => (
              <EnrichmentRow key={row.provider} row={row} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** 동작 줄 — 역과 여객선 항구는 다음 열차·배 카드가 먼저이고 그 아래 "전체 시간표"를 함께 둔다. */
function CardActions({
  card,
  testId,
  trail,
}: {
  card: FeatureDetailCard;
  testId: string;
  trail?: StationTrail;
}) {
  const station = stationLines(card);
  const actions = (timetable: ReactNode) => (
    <PlaceActions
      name={card.name}
      address={card.address_line}
      coord={card.coord ?? null}
      phone={card.kind === 'place' && !station ? card.phone : null}
      extra={timetable}
    />
  );
  const portKey = ferryPortKey(card);
  if (portKey)
    return (
      <FerryTimetables
        key={portKey}
        portKey={portKey}
        testId={`${testId}-ferry`}
        actions={actions}
      />
    );
  if (!station) return actions(null);
  return (
    <StationTimetables
      key={station.initialLineKey}
      {...station}
      testId={`${testId}-station`}
      actions={actions}
      trail={trail}
    />
  );
}

function PlaceFacts({
  card,
  testId,
}: {
  card: Extract<FeatureDetailCard, { kind: 'place' }>;
  testId: string;
}) {
  const hours = useCardHours(card);
  return (
    <>
      {card.phone && (
        <Row icon={<Phone className="h-4 w-4" />} testId={`${testId}-phone`}>
          <PhoneLink phone={card.phone} className="focus-ring underline underline-offset-2">
            {card.phone}
          </PhoneLink>
        </Row>
      )}
      {(hours || card.business_hours) && (
        <Row icon={<Clock className="h-4 w-4" />} testId={`${testId}-hours`}>
          {hours ? (
            <PlaceHours hours={hours} showHeadline />
          ) : (
            <span className="whitespace-pre-line">{card.business_hours}</span>
          )}
        </Row>
      )}
    </>
  );
}

function EventFacts({
  card,
  testId,
}: {
  card: Extract<FeatureDetailCard, { kind: 'event' }>;
  testId: string;
}) {
  return (
    <>
      {(card.start_date || card.end_date) && (
        <Row icon={<Clock className="h-4 w-4" />} testId={`${testId}-period`}>
          {[card.start_date, card.end_date].filter(Boolean).join(' ~ ')}
        </Row>
      )}
      {card.venue && card.venue.trim() !== card.address_line?.trim() && (
        <Row icon={<MapPin className="h-4 w-4" />} testId={`${testId}-venue`}>
          {card.venue}
        </Row>
      )}
    </>
  );
}

function NoticeFacts({
  card,
  testId,
}: {
  card: Extract<FeatureDetailCard, { kind: 'notice' }>;
  testId: string;
}) {
  return (
    <>
      {(card.start_date || card.end_date) && (
        <Row icon={<Clock className="h-4 w-4" />} testId={`${testId}-period`}>
          {[card.start_date, card.end_date].filter(Boolean).join(' ~ ')}
        </Row>
      )}
      {card.body && (
        <p className="whitespace-pre-line text-sm text-ink" data-testid={`${testId}-notice-body`}>
          {card.body}
        </p>
      )}
    </>
  );
}

/**
 * 구역 이름 → "○○ 안" 문구. 국립공원·위험지역은 종류어가 없으면 덧붙인다(“지리산” → “지리산 국립공원 안”).
 * 보호지역은 지정 종류가 제각각(도립공원·명승·천연기념물·습지보호지역…)이라 일괄 "보호지역"을 붙이지 않고
 * 서버가 준 지정 종류 이름을 괄호로 곁에 둔다(“남한산성(도립·군립공원) 안”). 모르는 종류는 이름만 쓴다.
 */
function containingAreaLabel(area: ContainingArea): string {
  const name = area.name.trim();
  if (area.area_kind === 'national_park') {
    return name.includes('국립공원') ? `${name} 안` : `${name} 국립공원 안`;
  }
  if (area.area_kind === 'hazard_zone') {
    return name.includes('위험') ? `${name} 안` : `${name} 위험지역 안`;
  }
  const kind = area.category_label?.trim();
  if (area.area_kind === 'protected_area' && kind && !name.includes(kind)) {
    return `${name}(${kind}) 안`;
  }
  return `${name} 안`;
}

/**
 * 이 장소를 덮는 국립공원·보호지역(Map containing-areas, 작은 면 먼저). 위험지역(`hazard_zone`)만
 * 경고 스타일이다 — 국립공원·보호지역은 정보일 뿐 경고가 아니다. 정적인 장소 속성이라 live region
 * (`role=alert`)을 쓰지 않는다 — 카드가 다시 그려질 때마다 화면낭독기가 끼어들게 된다. 경고성은 sr-only
 * 텍스트로 전한다.
 */
function ContainingAreas({ areas, testId }: { areas: ContainingArea[]; testId: string }) {
  return (
    <ul
      className="flex flex-wrap gap-1.5"
      aria-label="이 장소가 속한 구역"
      data-testid={`${testId}-containing-areas`}
    >
      {withOccurrenceKeys(areas, (area) => area.feature_id).map(({ item: area, key }) => {
        const hazard = area.area_kind === 'hazard_zone';
        return (
          <li
            key={key}
            data-testid={`${testId}-containing-area`}
            data-area-kind={area.area_kind}
            className={
              hazard
                ? 'inline-flex items-center gap-1 rounded-sm border border-error-text bg-error-bg px-2 py-1 text-xs font-semibold text-error-text'
                : 'inline-flex items-center gap-1 rounded-sm border border-hairline bg-surface-soft px-2 py-1 text-xs text-body'
            }
          >
            {hazard ? (
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Trees className="h-3 w-3" aria-hidden="true" />
            )}
            {hazard && <span className="sr-only">경고: </span>}
            {containingAreaLabel(area)}
          </li>
        );
      })}
    </ul>
  );
}
