'use client';

import { AirportFlights } from '@/components/map/AirportFlights';
import { AirportParking } from '@/components/map/AirportParking';
import { InsightSection } from '@/components/map/TransportInsightSection';
import { useAirportInsights } from '@/lib/useTransportPlaceInsights';

/**
 * 공항 장소 상세(ADR-086) — "오늘 운항"과 "주차장 현황·통계" 두 칸. 서버가 kor-travel-transport에서 직접 읽는다.
 * 카드가 열릴 때 오늘 출도착·주차를 병렬로 한 번씩 부르고, 칸마다 따로 강등된다(한쪽 장애가 다른 칸을 가리지 않는다).
 */
export function AirportInsights({ iata, testId }: { iata: string; testId: string }) {
  const { flights, parking, retryFlights, retryParking } = useAirportInsights(iata);
  return (
    <>
      <InsightSection
        title="오늘 운항"
        state={flights}
        loadingText="운항 정보 불러오는 중…"
        errorText="운항 정보를 잠시 불러올 수 없습니다."
        onRetry={retryFlights}
        testId={`${testId}-flights`}
      >
        {(data) => <AirportFlights data={data} testId={`${testId}-flights`} />}
      </InsightSection>
      <InsightSection
        title="주차장 현황"
        state={parking}
        loadingText="주차 정보 불러오는 중…"
        errorText="주차 정보를 잠시 불러올 수 없습니다."
        onRetry={retryParking}
        testId={`${testId}-parking`}
      >
        {(data) => <AirportParking data={data} testId={`${testId}-parking`} />}
      </InsightSection>
    </>
  );
}
