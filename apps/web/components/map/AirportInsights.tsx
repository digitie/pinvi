'use client';

import { AirportFlights } from '@/components/map/AirportFlights';
import { AirportParking } from '@/components/map/AirportParking';
import { AirportBuses, AirportNow } from '@/components/map/MoveInfo';
import { InsightSection } from '@/components/map/TransportInsightSection';
import { kstDate } from '@/lib/airportInsights';
import { apiClient } from '@/lib/api';
import type { InsightState } from '@/lib/useFuelStationInsights';
import { useNowTick } from '@/lib/useNowTick';
import { useAirportInsights } from '@/lib/useTransportPlaceInsights';
import { useAirportBuses, useAirportDeparture } from '@pinvi/hooks';
import { useState } from 'react';

/** 지난 편 접기·지금 시각 칸·한국 날짜 바뀜을 따라가는 시계 간격. */
const NOW_TICK_MS = 30_000;

type Tab = 'flights' | 'parking' | 'buses';
/** 이 공항에 그 자료가 없으면 단추도 없다. */
const offered = (state: InsightState<unknown> | undefined) =>
  state?.state !== 'disabled' && state?.state !== 'unavailable';

/**
 * 공항 장소 상세(ADR-086) — 맨 위에 출발 수속, 그 아래에 "오늘 운항", "주차장", "공항버스" 단추. 출발 수속과 공항버스는 받지 못했으면
 * 자리를 만들지 않는다. 서버가 kor-travel-transport에서 직접 읽는다.
 * 카드가 열릴 때 오늘 출도착·주차를 병렬로 한 번씩 부르고, 칸마다 따로 강등된다(한쪽 장애가 다른 칸을 가리지 않는다).
 */
export function AirportInsights({ iata, testId }: { iata: string; testId: string }) {
  const nowMs = useNowTick(NOW_TICK_MS);
  const { flights, parking, retryFlights, retryParking } = useAirportInsights(iata, kstDate(nowMs));
  const departure = useAirportDeparture(apiClient, iata, nowMs);
  const buses = useAirportBuses(apiClient, iata);
  const [picked, setPicked] = useState<Tab>('flights');
  const tabs: [Tab, string][] = [
    ...(offered(flights) ? [['flights', '오늘 운항'] as [Tab, string]] : []),
    ...(offered(parking) ? [['parking', '주차장'] as [Tab, string]] : []),
    ...(buses ? [['buses', '공항버스'] as [Tab, string]] : []),
  ];
  const tab = tabs.find(([key]) => key === picked)?.[0] ?? tabs[0]?.[0];
  return (
    <div className="space-y-3">
      {departure && <AirportNow data={departure} nowMs={nowMs} />}
      {tabs.length > 0 && (
        <div
          role="group"
          aria-label="공항 정보"
          className="flex flex-wrap gap-2 border-t border-hairline pt-3"
          data-testid={`${testId}-tabs`}
        >
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() => setPicked(key)}
              className="focus-ring min-h-12 min-w-fit flex-1 rounded-sm border border-hairline bg-canvas px-2 text-sm font-semibold whitespace-nowrap text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-on-primary"
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="[&>section]:border-t-0 [&>section]:pt-0 [&>section>h3]:sr-only">
        {tab === 'flights' && (
          <InsightSection
            title="오늘 운항"
            state={flights}
            loadingText="운항 정보 불러오는 중…"
            errorText="운항 정보를 잠시 불러올 수 없습니다."
            onRetry={retryFlights}
            testId={`${testId}-flights`}
          >
            {(data) => <AirportFlights data={data} nowMs={nowMs} testId={`${testId}-flights`} />}
          </InsightSection>
        )}
        {tab === 'parking' && (
          <InsightSection
            title="주차장 현황"
            state={parking}
            loadingText="주차 정보 불러오는 중…"
            errorText="주차 정보를 잠시 불러올 수 없습니다."
            onRetry={retryParking}
            testId={`${testId}-parking`}
          >
            {(data) => <AirportParking data={data} nowMs={nowMs} testId={`${testId}-parking`} />}
          </InsightSection>
        )}
        {tab === 'buses' && buses && (
          <section aria-label="공항버스">
            <AirportBuses data={buses} />
          </section>
        )}
      </div>
    </div>
  );
}
