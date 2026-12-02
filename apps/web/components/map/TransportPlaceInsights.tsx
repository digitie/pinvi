'use client';

import { AirportInsights } from '@/components/map/AirportInsights';
import { RestAreaPlaceInsights } from '@/components/map/RestAreaPlaceInsights';
import { StationTimetables } from '@/components/map/StationTimetables';
import type { RestAreaTarget } from '@/lib/useTransportPlaceInsights';
import type { FeatureDetailCard } from '@pinvi/schemas';

/**
 * 공항 칸을 부를 수 있는 IATA — PinVi 서버 경로·transport 경로와 같은 영문 3자. 카드 스키마(`[A-Z0-9]{3}`, Map 계약)는
 * 더 넓어 숫자가 든 코드도 키로는 싣지만, 서버가 `airport_insights_available`을 false로 두고 화면도 여기서 한 번 더 막는다
 * (경로가 422로 거절해 "다시 시도"만 반복하는 칸을 만들지 않는다).
 */
const CALLABLE_IATA = /^[A-Za-z]{3}$/;

/**
 * 장소 상세 카드의 원천 직결 칸(ADR-086) — 공항이면 운항·주차, 지하철역이면 노선별 시간표, 고속도로 휴게소면 방향별
 * 유가·먹거리·편의시설(Map transport 경유, 소유자 결정 2026-12-02). 카드의 서버 계산 플래그
 * (`airport_insights_available`·`station_timetable_available`·`rest_area_insights_available`)가 false면 아무것도 그리지도 요청하지도 않는다 — transport
 * 설정이 없는 배포·옛 서버의 첫 화면은 예전 카드 그대로다.
 */
/**
 * 고속도로 휴게소 상세를 찾는 키(소유자 결정 2026-12-02). 정상 경로 = Map 휴게소 상태 id(`transport_ref`, Map #1604). 키가
 * 없는 옛 Map이면 임시 폴백으로 이름·좌표(서버가 근처에서 이름으로 찾는다 — docs/tasks.md T-REST-AREA-REF).
 */
function restAreaTarget(
  card: Extract<FeatureDetailCard, { kind: 'place' }>,
): RestAreaTarget | null {
  const ref = card.transport_ref;
  if (ref?.kind === 'rest_area') return { kind: 'state', stateFeatureId: ref.state_feature_id };
  if (!card.coord || !card.name.trim()) return null;
  return { kind: 'place', name: card.name, lon: card.coord.lon, lat: card.coord.lat };
}

function restAreaTargetKey(target: RestAreaTarget): string {
  return target.kind === 'state'
    ? target.stateFeatureId
    : `${target.name}:${target.lon}:${target.lat}`;
}

export function TransportPlaceInsights({
  card,
  testId,
}: {
  card: FeatureDetailCard;
  testId: string;
}) {
  if (card.kind !== 'place') return null;
  if (card.rest_area_insights_available === true) {
    const target = restAreaTarget(card);
    return target === null ? null : (
      <RestAreaPlaceInsights
        key={restAreaTargetKey(target)}
        target={target}
        testId={`${testId}-rest-area`}
      />
    );
  }
  if (!card.transport_ref) return null;
  const ref = card.transport_ref;
  if (
    ref.kind === 'airport' &&
    card.airport_insights_available === true &&
    CALLABLE_IATA.test(ref.iata_code)
  ) {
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
