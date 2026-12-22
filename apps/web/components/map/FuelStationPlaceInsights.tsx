'use client';

import { RestAreaFoodSection } from '@/components/map/RestAreaFoodSection';
import { FuelStationBody } from '@/components/map/TransportDetailDialog';
import { InsightSection } from '@/components/map/TransportInsightSection';
import { useNowTick } from '@/lib/useNowTick';
import { useFuelStationPlaceInsights } from '@/lib/useTransportPlaceInsights';

/** 가격 "오래됨" 판정을 따라가는 시계 간격 — 휴게소 칸과 같다. */
const NOW_TICK_MS = 60_000;

/**
 * 주유소 장소 상세(Map #1639 `transport_ref.kind="fuel_station"`) — 검색 결과·PG 장소 카드로 연 주유소에도 교통 레이어
 * 주유소 시트와 같은 유가 칸(상표·유종별 현재 가격·편의시설, 서버가 허락하면 가격 비교·30일 추이)을 보인다. 값은 Map
 * transport 표면(`/transport/fuel-stations/{state_feature_id}`)에서 오고, 본문은 시트의 `FuelStationBody`를 그대로 쓴다
 * (요청·표시 로직을 복제하지 않는다). 404·꺼짐이면 칸이 없고(기본 카드 그대로), 일시 장애면 "다시 시도"다.
 */
export function FuelStationPlaceInsights({
  stateFeatureId,
  testId,
}: {
  stateFeatureId: string;
  testId: string;
}) {
  const nowMs = useNowTick(NOW_TICK_MS);
  const [state, retry] = useFuelStationPlaceInsights(stateFeatureId);
  return (
    <InsightSection
      title="주유소 유가"
      state={state}
      loadingText="주유소 유가 불러오는 중…"
      errorText="주유소 유가를 잠시 불러올 수 없습니다."
      onRetry={retry}
      testId={testId}
    >
      {(data) =>
        // 서버는 주유소 상세만 준다(`/fuel-stations/{id}`). 다른 layer면 계약 어긋남이라 그리지 않는다.
        data.item.layer === 'fuel_station' ? (
          <div className="space-y-3" data-testid={`${testId}-body`}>
            <FuelStationBody
              item={data.item}
              nowMs={nowMs}
              insightsAvailable={data.fuel_insights_available === true}
              directions={false}
            />
            {/* 고속도로 주유소면 이어진 휴게소 먹거리 요약 — 시트와 같다. 이 칸의 제목(h3) 아래라 h4. */}
            <RestAreaFoodSection food={data.food} paired headingLevel="h4" />
          </div>
        ) : null
      }
    </InsightSection>
  );
}
