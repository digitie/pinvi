'use client';

import { AirportInsights } from '@/components/map/AirportInsights';
import { FuelStationPlaceInsights } from '@/components/map/FuelStationPlaceInsights';
import { RestAreaPlaceInsights } from '@/components/map/RestAreaPlaceInsights';
import { timetableLines } from '@/lib/stationTimetable';
import type { FeatureDetailCard } from '@pinvi/schemas';

/**
 * 공항 칸을 부를 수 있는 IATA — PinVi 서버 경로·transport 경로와 같은 영문 3자. 카드 스키마(`[A-Z0-9]{3}`, Map 계약)는
 * 더 넓어 숫자가 든 코드도 키로는 싣지만, 서버가 `airport_insights_available`을 false로 두고 화면도 여기서 한 번 더 막는다
 * (경로가 422로 거절해 "다시 시도"만 반복하는 칸을 만들지 않는다).
 */
const CALLABLE_IATA = /^[A-Za-z]{3}$/;

/**
 * 장소 상세 카드의 원천 직결 칸(ADR-086) — 공항이면 운항·주차, 고속도로 휴게소면 방향별
 * 유가·먹거리·편의시설(Transport 직결, 소유자 결정 2026-12-02), 주유소면 교통 레이어 시트와 같은 유가 칸(Map #1639).
 * 지하철역 시간표는 동작 줄과 섞이므로 `stationLines`로 따로 그린다.
 * 카드의 서버 계산 플래그(`airport_insights_available`·`station_timetable_available`·`rest_area_insights_available`·
 * `fuel_station_insights_available`)가 false면 아무것도 그리지도 요청하지도 않는다 — transport
 * 설정이 없는 배포·옛 서버의 첫 화면은 예전 카드 그대로다.
 */
export function TransportPlaceInsights({
  card,
  testId,
}: {
  card: FeatureDetailCard;
  testId: string;
}) {
  return transportInsight(card, testId)?.content ?? null;
}

export function transportInsight(card: FeatureDetailCard, testId: string) {
  if (card.kind !== 'place') return null;
  // 휴게소 칸은 휴게소 상태 id(`transport_ref.kind="rest_area"`, Map #1604)로만 연다. 키가 없는 카드는 칸 없이 기본
  // 카드 그대로다 — 이름·좌표로 찾는 폴백은 걷었다(T-REST-AREA-REF ②, 엉뚱한 휴게소를 고르지 않는다).
  if (card.facility_type === 'rest_area' || !card.transport_ref) return null;
  const ref = card.transport_ref;
  if (ref.kind === 'rest_area') {
    return card.rest_area_insights_available === true
      ? {
          title: '휴게소 정보',
          content: (
            <RestAreaPlaceInsights
              key={ref.state_feature_id}
              stateFeatureId={ref.state_feature_id}
              testId={`${testId}-rest-area`}
            />
          ),
        }
      : null;
  }
  if (ref.kind === 'fuel_station') {
    // 주유소도 주유소 상태 id(`transport_ref.kind="fuel_station"`, Map #1639)로만 연다 — PG place id(UUID)로는 부르지 않는다.
    return card.fuel_station_insights_available === true
      ? {
          title: '주유 가격',
          content: (
            <FuelStationPlaceInsights
              key={ref.state_feature_id}
              stateFeatureId={ref.state_feature_id}
              testId={`${testId}-fuel-station`}
            />
          ),
        }
      : null;
  }
  if (
    ref.kind === 'airport' &&
    card.airport_insights_available === true &&
    CALLABLE_IATA.test(ref.iata_code)
  ) {
    return {
      title: '운항·주차',
      content: (
        <AirportInsights key={ref.iata_code} iata={ref.iata_code} testId={`${testId}-airport`} />
      ),
    };
  }
  return null;
}

/** 배 시간표를 물을 수 있는 여객선 항구의 키. 아니면 null. */
export function ferryPortKey(card: FeatureDetailCard | null | undefined) {
  if (card?.kind !== 'place' || card.ferry_timetable_available !== true) return null;
  return card.transport_ref?.kind === 'ferry_port' ? card.transport_ref.port_key : null;
}

/**
 * 시간표를 보일 수 있는 역 — 머리글의 노선 표시와 방향 카드(`StationTimetables`)가 함께 쓴다. 일반철도·KTX 노선은 역
 * 하나의 시간표 원천이 없어 서버가 `timetable_supported=false`로 주고, 여기서 빠진다.
 */
export function stationLines(card: FeatureDetailCard | null | undefined) {
  if (card?.kind !== 'place' || card.station_timetable_available !== true) return null;
  const ref = card.transport_ref;
  if (ref?.kind !== 'rail_station') return null;
  const lines = timetableLines(ref.lines);
  return lines.length > 0 ? { initialLineKey: ref.anchor_identity_key, lines } : null;
}
