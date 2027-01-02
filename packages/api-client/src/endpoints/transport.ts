import {
  MobilityPageSchema,
  ParkLotsSchema,
  AirportBusesResponseSchema,
  AirportDepartureResponseSchema,
  AirportFlightsResponseSchema,
  AirportParkingResponseSchema,
  FerrySupplementResponseSchema,
  FerryTimetableResponseSchema,
  FuelPriceHistoryResponseSchema,
  FuelStationPriceDistributionResponseSchema,
  FuelStationPriceTrendResponseSchema,
  RailStationDetailResponseSchema,
  RailStationTimetableResponseSchema,
  TransportDetailResponseSchema,
  TransportMarkersInBoundsResponseSchema,
  TransportMarkersNearResponseSchema,
  TransportStatusResponseSchema,
} from '@pinvi/schemas';
import type { FuelProductCode, MobilityDataset, TransportLayer } from '@pinvi/schemas';
import type { ApiClient } from '../client';
import { setViewport } from '../viewport';

/** layer → PinVi 상세 경로 segment(Transport와 같은 복수 kebab). */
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
 * 공항 출도착·주차 요청 예산. 서버는 transport를 최대 30초 기다린다(출도착은 제공기관 대기 최대 20초) — 서버의 code
 * 있는 503이 브라우저 타임아웃보다 먼저 닿게 한다.
 */
const AIRPORT_TIMEOUT_MS = 35_000;

/** 덧붙이는 칸의 요청 예산. 서버는 교통 서비스를 3초까지만 기다린다. 늦으면 그 칸 없이 나머지를 보인다. */
const EXTRA_TIMEOUT_MS = 6_000;

/**
 * 지도 transport 레이어 — Pinvi 서버가 Transport에서 조회(ADR-076, `docs/api/transport.md`).
 *
 * `status`·`markersInBounds`는 Transport 장애에도 200이고 레이어별 `status`로 강등된다. 상세·가격 추이는
 * 404 `TRANSPORT_FEATURE_NOT_FOUND`·503 `TRANSPORT_UNAVAILABLE`/`TRANSPORT_DISABLED`를 던진다.
 */
export const transportApi = (client: ApiClient) => ({
  mobility: (
    dataset: MobilityDataset,
    params: { q?: string; limit?: number; offset?: number } = {},
    opts?: { signal?: AbortSignal },
  ) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    if (params.offset !== undefined) qs.set('offset', String(params.offset));
    return client.request(`/transport/mobility/${dataset}?${qs.toString()}`, {
      method: 'GET',
      schema: MobilityPageSchema,
      signal: opts?.signal,
    });
  },

  status: (opts?: { signal?: AbortSignal }) =>
    client.request('/transport/status', {
      method: 'GET',
      schema: TransportStatusResponseSchema,
      signal: opts?.signal,
    }),

  /** bbox format: `min_lon,min_lat,max_lon,max_lat` — `featureApi.inBounds`와 같다. */
  markersInBounds: (
    params: { bbox: string; zoom: number; layers: TransportLayer[]; limit?: number },
    opts?: { signal?: AbortSignal },
  ) => {
    const qs = new URLSearchParams();
    setViewport(qs, params.bbox);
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
   * `points`가 비면 서버가 Transport를 부르지 않고 빈 `ok`를 준다.
   */
  markersNear: (
    params: {
      points: ReadonlyArray<{ lon: number; lat: number }>;
      layers: TransportLayer[];
      limit?: number;
    },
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
    client.request(`/transport/${TRANSPORT_LAYER_PATH[layer]}/${encodeURIComponent(featureId)}`, {
      method: 'GET',
      schema: TransportDetailResponseSchema,
      signal: opts?.signal,
    }),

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

  /**
   * 공항 오늘(한국) 출발·도착 전체(ADR-086 — 서버가 kor-travel-transport를 직접 부른다). 방향은 화면이 한 응답 안에서
   * 고른다. `iata`는 장소 상세 `transport_ref.iata_code`. 404 `TRANSPORT_EXPORT_DISABLED` · 404
   * `AIRPORT_FLIGHTS_UNAVAILABLE`(`details.reason`) · 503 `TRANSPORT_EXPORT_UNAVAILABLE`(`retryAfterSeconds`).
   */
  airportFlights: (iata: string, opts?: { signal?: AbortSignal }) =>
    client.request(`/transport/airports/iata/${encodeURIComponent(iata)}/flights`, {
      method: 'GET',
      schema: AirportFlightsResponseSchema,
      signal: opts?.signal,
      timeoutMs: AIRPORT_TIMEOUT_MS,
    }),

  /** 공항 주차장별 현황·합계·평소 대비·요일×시 패턴. 404 `AIRPORT_PARKING_UNAVAILABLE`, 나머지는 `airportFlights`와 같다. */
  airportParking: (iata: string, opts?: { signal?: AbortSignal }) =>
    client.request(`/transport/airports/iata/${encodeURIComponent(iata)}/parking`, {
      method: 'GET',
      schema: AirportParkingResponseSchema,
      signal: opts?.signal,
      timeoutMs: AIRPORT_TIMEOUT_MS,
    }),

  /** 공항 출발 혼잡도와 걸리는 시간, 인천공항 출국장 대기. 404 `AIRPORT_DEPARTURE_UNAVAILABLE`. */
  airportDeparture: (iata: string, opts?: { signal?: AbortSignal }) =>
    client.request(`/transport/airports/iata/${encodeURIComponent(iata)}/departure`, {
      method: 'GET',
      schema: AirportDepartureResponseSchema,
      signal: opts?.signal,
      timeoutMs: EXTRA_TIMEOUT_MS,
    }),

  /** 공항버스 노선. 404 `AIRPORT_BUSES_UNAVAILABLE`. */
  airportBuses: (iata: string, opts?: { signal?: AbortSignal }) =>
    client.request(`/transport/airports/iata/${encodeURIComponent(iata)}/buses`, {
      method: 'GET',
      schema: AirportBusesResponseSchema,
      signal: opts?.signal,
      timeoutMs: EXTRA_TIMEOUT_MS,
    }),

  /** 국립공원 하나의 주차장. `parkId`는 국립공원공단의 공원 번호다. */
  parkLots: (parkId: string, opts?: { signal?: AbortSignal }) =>
    client.request(
      `/transport/national-parks/parking?${new URLSearchParams({ park_id: parkId }).toString()}`,
      {
        method: 'GET',
        schema: ParkLotsSchema,
        signal: opts?.signal,
        timeoutMs: EXTRA_TIMEOUT_MS,
      },
    ),

  /**
   * 지하철역 노선 하나의 오늘 예정 시간표. `identityKey`는 `transport_ref.lines[].identity_key`(`|` 포함 원문) — query로
   * 보낸다. 일반철도·KTX 키는 서버가 404 `RAIL_STATION_TIMETABLE_UNAVAILABLE`(`timetable_unsupported`)로 막는다.
   */
  railStationTimetable: (identityKey: string, opts?: { signal?: AbortSignal }) =>
    client.request(
      `/transport/rail-stations/timetable?${new URLSearchParams({ identity_key: identityKey }).toString()}`,
      { method: 'GET', schema: RailStationTimetableResponseSchema, signal: opts?.signal },
    ),

  /** 여객선 항구 하나의 하루 계획 시간표. `date`는 오늘(한국)부터 7일. 404 `FERRY_TIMETABLE_UNAVAILABLE`. */
  ferryTimetable: (portKey: string, date: string, opts?: { signal?: AbortSignal }) =>
    client.request(
      `/transport/ferry-ports/timetable?${new URLSearchParams({ port_key: portKey, date }).toString()}`,
      { method: 'GET', schema: FerryTimetableResponseSchema, signal: opts?.signal },
    ),

  /** 항구에 들르는 항로의 순서, 월별 운항, 항구 시설. 404 `FERRY_SUPPLEMENT_UNAVAILABLE`. */
  ferrySupplement: (portKey: string, opts?: { signal?: AbortSignal }) =>
    client.request(
      `/transport/ferry-ports/supplement?${new URLSearchParams({ port_key: portKey }).toString()}`,
      {
        method: 'GET',
        schema: FerrySupplementResponseSchema,
        signal: opts?.signal,
        timeoutMs: EXTRA_TIMEOUT_MS,
      },
    ),

  /** 지하철역 노선 하나의 앞뒤 역. 키는 `railStationTimetable`과 같다. 404 `RAIL_STATION_DETAIL_UNAVAILABLE`. */
  railStationDetail: (identityKey: string, opts?: { signal?: AbortSignal }) =>
    client.request(
      `/transport/rail-stations/detail?${new URLSearchParams({ identity_key: identityKey }).toString()}`,
      { method: 'GET', schema: RailStationDetailResponseSchema, signal: opts?.signal },
    ),

  /** 최근 30일 모든 유종 가격(최신순, 가격 null 포함). 오류 의미는 `fuelPriceDistribution`과 같다. */
  fuelStationPriceTrend: (stationId: string, opts?: { signal?: AbortSignal }) =>
    client.request(
      `/transport/fuel-stations/opinet/${encodeURIComponent(stationId)}/price-history`,
      { method: 'GET', schema: FuelStationPriceTrendResponseSchema, signal: opts?.signal },
    ),
});
