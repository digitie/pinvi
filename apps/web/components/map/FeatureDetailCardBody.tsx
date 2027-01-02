'use client';

import { featureCategory } from '@/lib/mobility';
import { ParkLots } from '@/components/map/MoveInfo';
import { InfoSections, PlaceEncyclopedia, PlacePicks } from '@/components/map/PlaceInfo';
import { PlaceSources } from '@/components/map/PlaceSources';
import { useCardHours } from '@/lib/useCardHours';
import type { StationTrail } from '@/lib/useStationTrail';

import { withOccurrenceKeys } from '@/lib/occurrenceKeys';
import { EXTERNAL_PROVIDER_LABEL } from '@/lib/sourceAttributionLabels';
import { RecommendationEvidence } from './RecommendationEvidence';
import { containingAreaLabel } from '@pinvi/domain';
import type { ContainingArea, ExternalEnrichment, FeatureDetailCard } from '@pinvi/schemas';
import { AlertTriangle, ExternalLink, Loader2, Trees } from 'lucide-react';
import type { ReactNode } from 'react';
import { OperationUnconfirmedNotice } from '@/components/map/OperationUnconfirmedBadge';
import { PlaceHours } from '@/components/map/PlaceHours';
import { SourceIntroduction } from '@/components/map/SourceIntroduction';
import { TemporarilyClosedBadge } from '@/components/map/TemporarilyClosedBadge';
import { PhoneLink } from '@/components/map/DetailLinks';
import { DETAIL_ACTION_CLASS, PlaceActions } from '@/components/map/PlaceDetailParts';
import { PlaceTimetables } from '@/components/map/PlaceTimetables';
import { stationLines, TransportPlaceInsights } from '@/components/map/TransportPlaceInsights';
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

/** 이름과 값 한 줄. 이름 자리의 폭이 같아 값이 한 줄로 맞는다. */
function Row({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <dl className="m-0 flex items-start gap-3 text-sm text-ink" data-testid={testId}>
      <dt className="w-16 shrink-0 text-muted">{label}</dt>
      <dd className="m-0 min-w-0 flex-1">{children}</dd>
    </dl>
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

function LoadEnrichmentButton({ viewModel }: { viewModel: FeatureDetailCardBodyView0Model }) {
  const { testId, card } = viewModel;
  if (card.kind !== 'place' || viewModel.enrichmentRequested) return null;
  return (
    <button
      type="button"
      onClick={viewModel.onLoadEnrichment}
      disabled={viewModel.enriching}
      aria-label="카카오·네이버에서 더 보기"
      data-testid={`${testId}-load-enrichment`}
      className={`${DETAIL_ACTION_CLASS} disabled:opacity-50`}
    >
      카카오·네이버
    </button>
  );
}

function VisitGuideSection({
  card,
  testId,
}: Pick<FeatureDetailCardBodyView0Model, 'card' | 'testId'>) {
  const visitGuides = cardVisitGuides(card).filter((guide) => visitGuideHasContent(guide));
  if (visitGuides.length === 0) return null;
  return (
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
  );
}

/** 문을 닫은 곳이라는 안내와 일부를 읽지 못했다는 안내. */
function CardNotices({ card, testId }: { card: FeatureDetailCard; testId: string }) {
  const closed = closedPlaceNotice(card.closed_on);
  return (
    <>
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
    </>
  );
}

function FeatureDetailCardBodyView0Part0({
  viewModel,
}: {
  viewModel: FeatureDetailCardBodyView0Model;
}) {
  const { testId, card } = viewModel;
  const introduction = cardIntroduction(card);
  const article = card.kind === 'place' ? card.article : null;
  return (
    <div
      className="space-y-3"
      data-testid={testId}
      data-kind={card.kind}
      data-feature-id={card.feature_id}
    >
      <CardNotices card={card} testId={testId} />
      <CategoryLine headerCategory={viewModel.headerCategory} card={card} testId={testId} />
      <CardActions
        card={card}
        testId={testId}
        trail={viewModel.trail}
        more={<LoadEnrichmentButton viewModel={viewModel} />}
      />
      <RecommendationEvidence card={card} />
      <PlacePicks picks={card.picks} />
      {/* 출처 소개(원본 이미지·소개문·출처/공공누리 표시) — place·축제(event)만, 값이 없으면 블록이 없다. */}
      {introduction && (
        <SourceIntroduction introduction={introduction} testId={`${testId}-introduction`} />
      )}
      <CardWikipedia card={card} slot="intro" testId={testId} />
      {!introduction?.overview && <PlaceEncyclopedia article={article} />}
      {card.address_line && (
        <Row label="주소" testId={`${testId}-address`}>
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
      <VisitGuideSection card={card} testId={testId} />
      <InfoSections sections={card.info_sections} />
      <ParkLots parkId={card.park_id} address={card.address_line} />
      {introduction?.overview && <PlaceEncyclopedia article={article} />}

      {/* 원천 소개문이 있을 때의 위키백과 — 원천 소개와 섞지 않는 별도 칸(출처·CC BY-SA 링크 포함). */}
      <CardWikipedia card={card} slot="separate" testId={testId} />

      {card.kind === 'price' && card.items.length > 0 && (
        <FeatureDetailCardBodyView0Part0Part0 viewModel={viewModel} />
      )}

      {card.homepage_url && (
        <Row label="누리집" testId={`${testId}-homepage`}>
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
      {card.kind === 'place' && viewModel.enrichmentRequested && (
        <FeatureDetailCardBodyView0Part0Part1 viewModel={viewModel} />
      )}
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
  const { enriching, card } = viewModel;
  return (
    <div className="border-t border-hairline pt-3 only:border-0 only:pt-0">
      {enriching ? (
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

/** 시간표가 있으면 그 카드, 그리고 동작 줄. */
function CardActions({
  card,
  testId,
  trail,
  more,
}: {
  card: FeatureDetailCard;
  testId: string;
  trail?: StationTrail;
  more: ReactNode;
}) {
  return (
    <PlaceTimetables
      card={card}
      testId={testId}
      trail={trail}
      actions={(timetable) => (
        <PlaceActions
          name={card.name}
          address={card.address_line}
          coord={card.coord ?? null}
          phone={card.kind === 'place' && !stationLines(card) ? card.phone : null}
          extra={
            timetable || more ? (
              <>
                {timetable}
                {more}
              </>
            ) : null
          }
        />
      )}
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
        <Row label="전화" testId={`${testId}-phone`}>
          <PhoneLink phone={card.phone} className="focus-ring underline underline-offset-2">
            {card.phone}
          </PhoneLink>
        </Row>
      )}
      {(hours || card.business_hours) && (
        <Row label="운영 시간" testId={`${testId}-hours`}>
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
        <Row label="기간" testId={`${testId}-period`}>
          {[card.start_date, card.end_date].filter(Boolean).join(' ~ ')}
        </Row>
      )}
      {card.venue && card.venue.trim() !== card.address_line?.trim() && (
        <Row label="장소" testId={`${testId}-venue`}>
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
        <Row label="기간" testId={`${testId}-period`}>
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
