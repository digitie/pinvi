import { useSnapshotMinute } from '@pinvi/hooks';
import { useQuery } from '@tanstack/react-query';
import { featureApi } from '@pinvi/api-client';
import {
  cardHours,
  type CardHours,
  cardIntroduction,
  cardOperationUnconfirmed,
  cardTemporarilyClosed,
  cardVisitGuides,
  closureAsOfLabel,
  cardWikipedia,
} from '@pinvi/domain';
import type {
  RailStationLineRef,
  FuelStationTransportRef,
  IntroductionSupplement,
  RestAreaTransportRef,
  SourceIntroduction,
  VisitGuide,
} from '@pinvi/schemas';
import { apiClient } from './api';

export interface FeatureSourceInfo {
  detail?: import('@pinvi/schemas').FeatureDetailCard;
  retryDetail?: () => void;
  place?: Extract<import('@pinvi/schemas').FeatureDetailCard, { kind: 'place' }> | null;
  address: string | null;
  airport: string | null;
  lines: RailStationLineRef[];
  menuRef: RestAreaTransportRef | FuelStationTransportRef | null;
  hours: CardHours | null;
  introduction: SourceIntroduction | null;
  /** 원천마다 하나씩(ADR-088). 없으면 빈 목록. */
  visitGuides: VisitGuide[];
  /** 위키백과 보조 소개(ADR-082) — 표시 가능 판정(`cardWikipedia`)을 통과한 값만. */
  wikipedia: IntroductionSupplement | null;
  /** 원천(고캠핑)이 밝힌 휴장(ADR-085) — 시트 요약에 "현재 휴장" 배지(+ 기준일). 휴장이 아니면 null. */
  closure: { asOf: string | null } | null;
  /** 90일 넘게 유가 자료에 나오지 않은 주유소. */
  operationUnconfirmed: boolean;
}

/**
 * 장소의 출처 소개(소개문·원본 이미지·출처/공공누리)와 이용 안내(이용시간·요금·무장애·반려동물) — 웹
 * `PlaceInfoPanel`과 같은 `GET /features/{id}/detail-card` 서버 투영을 읽는다(저장하지 않는다). 지도 feature가
 * 없는 장소는 묻지 않는다. 보여 줄 값이 없거나 읽지 못하면 각각 null이다(빈 항목을 만들지 않는다).
 */
export function useFeatureSourceInfo(featureId: string | null): FeatureSourceInfo {
  const query = useQuery({
    queryKey: ['feature', 'detail-card', featureId],
    queryFn: ({ signal }) => featureApi(apiClient).detailCard(featureId as string, {}, { signal }),
    enabled: Boolean(featureId),
    retry: false,
    staleTime: ({ state: { data } }) =>
      data?.kind === 'place' && data.hours_summary ? 0 : 10 * 60_000,
  });
  const card = query.data;
  const place = card?.kind === 'place' ? card : null;
  const fresh = useSnapshotMinute(place?.hours_summary?.as_of_ms);
  const ref = place?.transport_ref;
  const menuRef =
    (ref?.kind === 'rest_area' && place?.rest_area_insights_available === true) ||
    (ref?.kind === 'fuel_station' && place?.fuel_station_insights_available === true)
      ? ref
      : null;
  return {
    place,
    detail: card,
    retryDetail: query.isError ? () => void query.refetch() : undefined,
    address: card?.address_line?.trim() || null,
    airport: ref?.kind === 'airport' && place?.airport_insights_available ? ref.iata_code : null,
    lines:
      ref?.kind === 'rail_station' && place?.station_timetable_available
        ? ref.lines.filter((l) => l.timetable_supported)
        : [],
    menuRef: place?.facility_type === 'rest_area' ? null : menuRef,
    hours: cardHours(card, fresh),
    introduction: cardIntroduction(card),
    visitGuides: cardVisitGuides(card),
    wikipedia: cardWikipedia(card),
    closure: cardTemporarilyClosed(card) ? { asOf: closureAsOfLabel(card) } : null,
    operationUnconfirmed: cardOperationUnconfirmed(card),
  };
}
