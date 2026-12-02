'use client';

import { apiClient } from '@/lib/api';
import { useRemote } from '@/lib/useFuelStationInsights';
import { transportApi } from '@pinvi/api-client';
import type {
  AirportFlightsResponse,
  AirportParkingResponse,
  RailStationTimetableResponse,
} from '@pinvi/schemas';

/**
 * 공항·지하철역 장소 상세(ADR-086 — PinVi 서버가 kor-travel-transport service export를 직접 읽는다).
 *
 * 상태 의미는 `useFuelStationInsights`와 같다(`undefined` 불러오는 중 · `ok` · `disabled` 404 기능 꺼짐 · `unavailable`
 * 그 밖의 404 = 이 장소는 그 칸이 없다 · `error` 일시 장애). 키가 null이면 요청하지 않는다 — 카드가
 * `airport_insights_available`·`station_timetable_available`=false면 호출부가 null을 넘긴다.
 */
export function useAirportInsights(iata: string | null) {
  const api = transportApi(apiClient);
  // 시트를 열 때 오늘만 두 경로를 병렬로 한 번씩 부른다(다른 날짜·공항을 미리 부르지 않는다).
  const [flights, retryFlights] = useRemote<AirportFlightsResponse>(
    iata === null ? null : `flights:${iata}`,
    (signal) => api.airportFlights(iata ?? '', { signal }),
  );
  const [parking, retryParking] = useRemote<AirportParkingResponse>(
    iata === null ? null : `parking:${iata}`,
    (signal) => api.airportParking(iata ?? '', { signal }),
  );
  return { flights, parking, retryFlights, retryParking };
}

/** 지하철역 노선 하나의 오늘 시간표. 일반철도·KTX 노선은 호출부가 null을 넘긴다(서버도 404로 막는다). */
export function useStationTimetable(identityKey: string | null) {
  const api = transportApi(apiClient);
  const [timetable, retry] = useRemote<RailStationTimetableResponse>(
    identityKey === null ? null : `timetable:${identityKey}`,
    (signal) => api.railStationTimetable(identityKey ?? '', { signal }),
  );
  return { timetable, retry };
}
