'use client';

import { FuelBrandLine, FuelDataSource, FuelPriceList } from '@/components/map/FuelStationInfo';
import { RestAreaFoodSection } from '@/components/map/RestAreaFoodSection';
import { InsightSection } from '@/components/map/TransportInsightSection';
import { withOccurrenceKeys } from '@/lib/occurrenceKeys';
import { REST_AREA_FUEL_SOURCE } from '@/lib/sourceAttributionLabels';
import { useNowTick } from '@/lib/useNowTick';
import { useRestAreaPlaceInsights, type RestAreaPlace } from '@/lib/useTransportPlaceInsights';
import { fuelBrand, fuelDateTime, restAreaFuelPriceRows } from '@pinvi/domain';
import type { RestAreaFuelStation, RestAreaPlaceDetailResponse } from '@pinvi/schemas';
import { ClockAlert } from 'lucide-react';

/** 가격 "오래됨"(7일) 판정을 따라가는 시계 간격 — 시트가 오래 열려 있어도 표시가 맞게. */
const NOW_TICK_MS = 60_000;

/**
 * 고속도로 휴게소 장소 상세(소유자 결정 2026-12-02) — 지도 '휴게소' 칩으로 고른 휴게소 장소를 열면 방향별 주유소 유가
 * (휘발유·경유·LPG, 관측 시각, 오래됨), 편의시설, 먹거리 요약을 한 칸에 보인다. 값은 Map transport 표면에서 온다(ADR-086
 * 기본 화면 값). 불러오지 못하면 칸만 강등된다 — 이어진 휴게소가 없음(404)·꺼짐이면 칸 자체가 없고(기본 카드 그대로),
 * 일시 장애면 "다시 시도"다(`InsightSection`).
 */
export function RestAreaPlaceInsights({ place, testId }: { place: RestAreaPlace; testId: string }) {
  const nowMs = useNowTick(NOW_TICK_MS);
  const [state, retry] = useRestAreaPlaceInsights(place);
  return (
    <InsightSection
      title="휴게소 주유·먹거리"
      state={state}
      loadingText="휴게소 정보 불러오는 중…"
      errorText="휴게소 정보를 잠시 불러올 수 없습니다."
      onRetry={retry}
      testId={testId}
    >
      {(data) => <RestAreaPlaceBody data={data} nowMs={nowMs} testId={testId} />}
    </InsightSection>
  );
}

/** 주유소 이름 — 서버 라벨("부산 방향")이 먼저, 없으면 여럿일 때 "주유소 N", 하나면 "주유소". */
function restAreaStationTitle(station: RestAreaFuelStation, index: number, total: number): string {
  const label = station.label?.trim();
  if (label) return label;
  return total > 1 ? `주유소 ${index + 1}` : '주유소';
}

function yesNo(value: boolean | null | undefined): string | null {
  if (value == null) return null;
  return value ? '있음' : '없음';
}

function RestAreaPlaceBody({
  data,
  nowMs,
  testId,
}: {
  data: RestAreaPlaceDetailResponse;
  nowMs: number;
  testId: string;
}) {
  const stations = data.fuel_stations;
  const rowsByStation = stations.map((station) => restAreaFuelPriceRows(station, nowMs));
  const stale = data.fuel_price_freshness?.stale === true;
  const amenities = [
    { key: 'gas', label: '주유소', value: yesNo(data.has_gas_station) },
    { key: 'lpg', label: 'LPG 충전', value: yesNo(data.has_lpg_station) },
    { key: 'ev', label: '전기차 충전', value: yesNo(data.has_ev_charger) },
  ].filter((row) => row.value != null);
  const route = data.route_name?.trim();
  return (
    <div className="space-y-3">
      <section aria-label="주유소 유가" className="space-y-2" data-testid={`${testId}-fuel`}>
        {stations.length === 0 ? (
          <p className="text-sm text-muted" data-testid={`${testId}-fuel-empty`}>
            {data.has_gas_station === false
              ? '이 휴게소에는 주유소가 없습니다.'
              : '이 휴게소와 이어진 주유소 유가가 아직 없습니다.'}
          </p>
        ) : (
          // 같은 휴게소 안의 주유소는 이름·방향으로 구분되고, 같은 값이 둘이면 등장 순번을 붙인다(서버 순서 고정).
          withOccurrenceKeys(stations, (station) =>
            JSON.stringify([station.service_area_name, station.direction, station.label]),
          ).map(({ item: station, key }, index) => {
            const rows = rowsByStation[index] ?? [];
            const observed = fuelDateTime(station.observed_at);
            return (
              <div key={key} className="space-y-1.5" data-testid={`${testId}-fuel-station`}>
                <h4
                  className="text-sm font-semibold text-ink"
                  data-testid={`${testId}-fuel-station-title`}
                >
                  {restAreaStationTitle(station, index, stations.length)}
                </h4>
                <FuelBrandLine brand={fuelBrand(null, station.oil_company)} />
                <FuelPriceList rows={rows} />
                {observed && (
                  <p className="text-xs text-muted" data-testid={`${testId}-fuel-station-observed`}>
                    <time dateTime={station.observed_at}>{observed}</time> 기준
                  </p>
                )}
              </div>
            );
          })
        )}
        {stale && stations.length > 0 && (
          <p
            className="flex items-center gap-1 text-xs font-semibold text-warning-text"
            data-testid={`${testId}-fuel-stale`}
          >
            <ClockAlert size={14} aria-hidden="true" />
            유가 정보가 늦게 갱신되고 있습니다 — 실제 가격과 다를 수 있습니다.
          </p>
        )}
        {stations.length > 0 && (
          <FuelDataSource
            source={REST_AREA_FUEL_SOURCE}
            baseUpdatedAt={null}
            rows={rowsByStation.flat()}
          />
        )}
      </section>

      {(route || amenities.length > 0) && (
        <dl className="text-sm" data-testid={`${testId}-amenities`}>
          {route && (
            <div className="flex gap-2 py-0.5">
              <dt className="w-24 shrink-0 text-muted">노선</dt>
              <dd className="min-w-0 text-body [overflow-wrap:anywhere]">
                {route}
                {data.direction ? ` (${data.direction} 방향)` : ''}
              </dd>
            </div>
          )}
          {amenities.map((row) => (
            <div key={row.key} className="flex gap-2 py-0.5" data-amenity={row.key}>
              <dt className="w-24 shrink-0 text-muted">{row.label}</dt>
              <dd className="min-w-0 text-body">{row.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {data.food && data.food.menu_count > 0 && (
        <div data-testid={`${testId}-food`}>
          <RestAreaFoodSection food={data.food} />
        </div>
      )}
    </div>
  );
}
