'use client';

import { AirportInsights } from '@/components/map/AirportInsights';
import { StationTimetables } from '@/components/map/StationTimetables';
import type { FeatureDetailCard } from '@pinvi/schemas';

/**
 * 장소 상세 카드의 원천 직결 칸(ADR-086) — 공항이면 운항·주차, 지하철역이면 노선별 시간표. 카드의 서버 계산 플래그
 * (`airport_insights_available`·`station_timetable_available`)가 false면 아무것도 그리지도 요청하지도 않는다 — transport
 * 설정이 없는 배포·옛 서버의 첫 화면은 예전 카드 그대로다.
 */
export function TransportPlaceInsights({
  card,
  testId,
}: {
  card: FeatureDetailCard;
  testId: string;
}) {
  if (card.kind !== 'place' || !card.transport_ref) return null;
  const ref = card.transport_ref;
  if (ref.kind === 'airport' && card.airport_insights_available === true) {
    return (
      <AirportInsights key={ref.iata_code} iata={ref.iata_code} testId={`${testId}-airport`} />
    );
  }
  if (ref.kind === 'rail_station' && card.station_timetable_available === true) {
    return (
      <StationTimetables
        key={ref.anchor_identity_key}
        lines={ref.lines}
        testId={`${testId}-station`}
      />
    );
  }
  return null;
}
