import {
  FuelPriceHistoryResponseSchema,
  FuelStationPriceDistributionResponseSchema,
  FuelStationPriceTrendResponseSchema,
  TransportDetailResponseSchema,
  TransportMarkersInBoundsResponseSchema,
  TransportMarkersNearResponseSchema,
  TransportStatusResponseSchema,
} from '@pinvi/schemas';
import type { FuelProductCode, TransportLayer } from '@pinvi/schemas';
import type { ApiClient } from '../client';

/** layer → PinVi 상세 경로 segment(Map과 같은 복수 kebab). */
export const TRANSPORT_LAYER_PATH: Record<TransportLayer, string> = {
  fuel_station: 'fuel-stations',
  rest_area: 'rest-areas',
  highway_incident: 'highway-incidents',
  airport: 'airports',
};

/**
 * 주유소 가격 비교 요청 예산. 서버는 transport를 최대 30초 기다린다(식은 전국 가격 색인 첫 적재) — 기본 예산(30초)과
 * 같으면 서버의 code 있는 503 대신 브라우저 타임아웃으로 끝난다.
 */
const FUEL_DISTRIBUTION_TIMEOUT_MS = 35_000;

/**
 * 지도 transport 레이어 — Map REST 경유(ADR-076, `docs/api/transport.md`).
 *
 * `status`·`markersInBounds`는 Map 장애에도 200이고 레이어별 `status`로 강등된다. 상세·가격 추이는
 * 404 `TRANSPORT_FEATURE_NOT_FOUND`·503 `TRANSPORT_UNAVAILABLE`/`TRANSPORT_DISABLED`를 던진다.
 */
export const transportApi = (client: ApiClient) => ({
  status: (opts?: { signal?: AbortSignal }) =>
    client.request('/transport/status', {
      method: 'GET',
      schema: TransportStatusResponseSchema,
      signal: opts?.signal,
    }),

  /** bbox format: `lng_min,lat_min,lng_max,lat_max` — `featureApi.inBounds`와 같다. */
  markersInBounds: (
    params: { bbox: string; zoom: number; layers: TransportLayer[]; limit?: number },
    opts?: { signal?: AbortSignal },
  ) => {
    const qs = new URLSearchParams();
    qs.set('bbox', params.bbox);
    qs.set('zoom', String(params.zoom));
    qs.set('layers', params.layers.join(','));
    if (params.limit) qs.set('limit', String(params.limit));
    return client.request(`/transport/markers-in-bounds?${qs.toString()}`, {
      method: 'GET',
      schema: TransportMarkersInBoundsResponseSchema,
      signal: opts?.signal,
    });
  },

  /**
   * 여행 장소들에서 레이어별 반경(주유소 10 km·교통 돌발 20 km — 서버 정책) 안의 항목. 가까운 순.
   * `points`가 비면 서버가 Map을 부르지 않고 빈 `ok`를 준다.
   */
  markersNear: (
    params: { points: ReadonlyArray<{ lon: number; lat: number }>; layers: TransportLayer[]; limit?: number },
    opts?: { signal?: AbortSignal },
  ) => {
    const qs = new URLSearchParams();
    // 5자리(≈1 m)면 충분하고 URL이 짧아진다.
    qs.set('points', params.points.map((p) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`).join(';'));
    qs.set('layers', params.layers.join(','));
    if (params.limit) qs.set('limit', String(params.limit));
    return client.request(`/transport/markers-near?${qs.toString()}`, {
      method: 'GET',
      schema: TransportMarkersNearResponseSchema,
      signal: opts?.signal,
    });
  },

  detail: (layer: TransportLayer, featureId: string, opts?: { signal?: AbortSignal }) =>
    client.request(
      `/transport/${TRANSPORT_LAYER_PATH[layer]}/${encodeURIComponent(featureId)}`,
      { method: 'GET', schema: TransportDetailResponseSchema, signal: opts?.signal },
    ),

  fuelPriceHistory: (
    featureId: string,
    params: { productKey?: string; days?: number } = {},
    opts?: { signal?: AbortSignal },
  ) => {
    const qs = new URLSearchParams();
    if (params.productKey) qs.set('product_key', params.productKey);
    if (params.days) qs.set('days', String(params.days));
    const query = qs.toString();
    const suffix = query ? `?${query}` : '';
    return client.request(
      `/transport/fuel-stations/${encodeURIComponent(featureId)}/price-history${suffix}`,
      { method: 'GET', schema: FuelPriceHistoryResponseSchema, signal: opts?.signal },
    );
  },

  /**
   * 주유소 가격 등급·시군구/시도/전국 비교·시군구 분포(ADR-086 — 서버가 kor-travel-transport를 직접 부른다).
   * `stationId`는 상세 항목의 `natural_key`(오피넷 uni_id)다. `productCode`를 빼면 서버가 기본 유종을 고른다.
   * 404 `TRANSPORT_EXPORT_DISABLED`(기능 꺼짐) · 404 `FUEL_STATION_COMPARISON_UNAVAILABLE` · 503
   * `TRANSPORT_EXPORT_UNAVAILABLE`(`retryAfterSeconds`).
   */
  fuelPriceDistribution: (
    stationId: string,
    params: { productCode?: FuelProductCode } = {},
    opts?: { signal?: AbortSignal },
  ) => {
    const suffix = params.productCode ? `?product_code=${params.productCode}` : '';
    return client.request(
      `/transport/fuel-stations/opinet/${encodeURIComponent(stationId)}/price-distribution${suffix}`,
      {
        method: 'GET',
        schema: FuelStationPriceDistributionResponseSchema,
        signal: opts?.signal,
        timeoutMs: FUEL_DISTRIBUTION_TIMEOUT_MS,
      },
    );
  },

  /** 최근 30일 모든 유종 가격(최신순, 가격 null 포함). 오류 의미는 `fuelPriceDistribution`과 같다. */
  fuelStationPriceTrend: (stationId: string, opts?: { signal?: AbortSignal }) =>
    client.request(
      `/transport/fuel-stations/opinet/${encodeURIComponent(stationId)}/price-history`,
      { method: 'GET', schema: FuelStationPriceTrendResponseSchema, signal: opts?.signal },
    ),
});
