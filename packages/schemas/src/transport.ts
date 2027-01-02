import { z } from 'zod';
import { BBoxSchema } from './feature';
import { Iso8601Schema } from './common';

/**
 * 지도 transport 레이어 — Transport `/v1/service/transport/*` 투영 (ADR-076).
 *
 * feature가 아니다. `feature_id`는 기존 `make_feature_id` 값이라 POI·feature 상세가 쓰는 Map PG
 * feature UUID와 다른 이름공간이다 — `featureApi`·POI 추가로 흘려보내지 않는다(ADR-076 D7).
 */
export const TransportLayerSchema = z.enum([
  'fuel_station',
  'rest_area',
  'highway_incident',
  'airport',
]);
export type TransportLayer = z.infer<typeof TransportLayerSchema>;

export const TransportUnavailableReasonSchema = z.enum([
  'NOT_LOADED',
  'STORE_UNAVAILABLE',
  'UPSTREAM_UNAVAILABLE',
  'UPSTREAM_AUTH',
  'UPSTREAM_REJECTED',
  'UPSTREAM_CONTRACT',
]);
export type TransportUnavailableReason = z.infer<typeof TransportUnavailableReasonSchema>;

export const TransportFreshnessSchema = z.object({
  source_collected_at: Iso8601Schema.nullable(),
  loaded_at: Iso8601Schema,
  age_seconds: z.number().int(),
  max_age_seconds: z.number().int(),
  stale: z.boolean(),
});
export type TransportFreshness = z.infer<typeof TransportFreshnessSchema>;

const TransportCoordSchema = z.object({ lon: z.number(), lat: z.number() });
const TransportAddressSchema = z.object({
  road: z.string().nullable().optional(),
  jibun: z.string().nullable().optional(),
});
export type TransportAddress = z.infer<typeof TransportAddressSchema>;

export const FuelPriceSchema = z.object({
  product_key: z.string(),
  product_code: z.string(),
  product_name: z.string().nullable().optional(),
  price: z.number().nullable(),
  collected_at: Iso8601Schema,
  provider_updated_at: Iso8601Schema.nullable().optional(),
});
export type FuelPrice = z.infer<typeof FuelPriceSchema>;

const ItemBase = {
  feature_id: z.string().min(1).max(128),
  category: z.string(),
  marker_icon: z.string(),
  marker_color: z.string(),
  coord: TransportCoordSchema.nullable(),
  distance_m: z.number().nullable().optional(),
};

const optionalBool = z.boolean().nullable().optional();
const optionalText = z.string().nullable().optional();

export const FuelStationItemSchema = z.object({
  ...ItemBase,
  layer: z.literal('fuel_station'),
  name: z.string(),
  address: TransportAddressSchema,
  /** 오피넷 상표 코드(SKE·GSC·HDO·SOL…). 로고 선택에 쓴다 — 이름보다 우선한다. */
  brand_code: optionalText,
  brand_name: optionalText,
  phone: optionalText,
  is_self: optionalBool,
  is_24h: optionalBool,
  has_carwash: optionalBool,
  has_cvs: optionalBool,
  has_maintenance: optionalBool,
  lpg_available: optionalBool,
  prices: z.array(FuelPriceSchema),
  /** transport가 이 주유소(기준정보)를 원천에서 마지막으로 본 시각 — "기준정보 반영". */
  source_last_seen_at: Iso8601Schema.nullable().optional(),
  /** 오피넷 주유소 ID(uni_id). 상세 시트가 가격 비교·30일 추이(ADR-086)를 이 키로 묻는다. */
  natural_key: optionalText,
});
export type FuelStationItem = z.infer<typeof FuelStationItemSchema>;

/** 휴게소 주유소 한 곳의 최신 유가(원/L). 양방향 휴게소는 방향마다 한 곳씩 둘 이상이다(Map ADR-136). */
export const RestAreaFuelPricesSchema = z.object({
  gasoline_price: z.number().int().nullable().optional(),
  diesel_price: z.number().int().nullable().optional(),
  lpg_price: z.number().int().nullable().optional(),
  oil_company: optionalText,
  observed_at: Iso8601Schema,
  /** 유가 원천의 주유소 이름 — 가운데 괄호가 행선지("서울만남(부산)주유소"). 표시는 `restAreaFuelStationLabel`. */
  service_area_name: optionalText,
  /** 원천 방향 표기. 이름 괄호와 다를 수 있다 — 표시는 이름 괄호가 먼저다. */
  direction: optionalText,
});
export type RestAreaFuelPrices = z.infer<typeof RestAreaFuelPricesSchema>;

/**
 * 휴게소 `fuel_prices` — 늘 목록으로 받는다. 서버는 목록을 보내지만 전환기(옛 API 응답·캐시)의 단일 객체·null도
 * 받아 목록으로 편다(null/없음 → 빈 목록, 객체 → 한 행).
 */
export const RestAreaFuelPriceListSchema = z.preprocess(
  (value) => (value == null ? [] : Array.isArray(value) ? value : [value]),
  z.array(RestAreaFuelPricesSchema),
);

export const RestAreaItemSchema = z.object({
  ...ItemBase,
  layer: z.literal('rest_area'),
  facility_type: z.literal('service_area').optional(),
  name: z.string(),
  address: TransportAddressSchema,
  route_name: optionalText,
  direction: optionalText,
  phone: optionalText,
  has_gas_station: optionalBool,
  has_lpg_station: optionalBool,
  has_ev_charger: optionalBool,
  fuel_prices: RestAreaFuelPriceListSchema,
});
export type RestAreaItem = z.infer<typeof RestAreaItemSchema>;

export const HighwayIncidentItemSchema = z.object({
  ...ItemBase,
  layer: z.literal('highway_incident'),
  title: z.string(),
  message: optionalText,
  incident_type: optionalText,
  process_status: optionalText,
  /** 고속도로 노선 번호("0010"). transport처럼 "0010 · 경부선"으로 보인다. */
  route_no: optionalText,
  route_name: optionalText,
  direction: optionalText,
  point_name: optionalText,
  congestion_length: z.number().nullable().optional(),
  occurred_at: Iso8601Schema.nullable().optional(),
});
export type HighwayIncidentItem = z.infer<typeof HighwayIncidentItemSchema>;

export const AirportItemSchema = z.object({
  ...ItemBase,
  layer: z.literal('airport'),
  name: z.string(),
  name_english: z.string(),
  iata_code: z.string(),
  icao_code: optionalText,
  municipality: optionalText,
  address: TransportAddressSchema,
});
export type AirportItem = z.infer<typeof AirportItemSchema>;

export const TransportItemSchema = z.discriminatedUnion('layer', [
  FuelStationItemSchema,
  RestAreaItemSchema,
  HighwayIncidentItemSchema,
  AirportItemSchema,
]);
export type TransportItem = z.infer<typeof TransportItemSchema>;

export const TransportLayerResultSchema = z.object({
  layer: TransportLayerSchema,
  status: z.enum(['ok', 'unavailable', 'disabled']),
  reason: TransportUnavailableReasonSchema.nullable().optional(),
  freshness: TransportFreshnessSchema.nullable().optional(),
  fuel_price_freshness: TransportFreshnessSchema.nullable().optional(),
  truncated: z.boolean(),
  items: z.array(TransportItemSchema),
});
export type TransportLayerResult = z.infer<typeof TransportLayerResultSchema>;

/** `GET /transport/markers-in-bounds`. */
export const TransportMarkersInBoundsResponseSchema = z.object({
  bbox: BBoxSchema,
  zoom: z.number().int(),
  layers: z.array(TransportLayerResultSchema),
});
export type TransportMarkersInBoundsResponse = z.infer<
  typeof TransportMarkersInBoundsResponseSchema
>;

/** `GET /transport/markers-near` — 여행 장소 반경(주유소 10 km·교통 돌발 20 km). */
export const TransportMarkersNearResponseSchema = z.object({
  radius_m: z.partialRecord(TransportLayerSchema, z.number().int()),
  layers: z.array(TransportLayerResultSchema),
});
export type TransportMarkersNearResponse = z.infer<typeof TransportMarkersNearResponseSchema>;

export const TransportLayerStatusSchema = z.object({
  layer: TransportLayerSchema,
  available: z.boolean(),
  reason: TransportUnavailableReasonSchema.nullable().optional(),
  freshness: TransportFreshnessSchema.nullable().optional(),
});
export type TransportLayerStatus = z.infer<typeof TransportLayerStatusSchema>;

/** `GET /transport/status` — `enabled=false`면 레이어 컨트롤을 숨긴다. */
export const TransportStatusResponseSchema = z.object({
  enabled: z.boolean(),
  layers: z.array(TransportLayerStatusSchema),
});
export type TransportStatusResponse = z.infer<typeof TransportStatusResponseSchema>;

/** 휴게소 메뉴 하나(한국도로공사 0502, Map ADR-127). */
export const RestAreaMenuItemSchema = z.object({
  name: z.string(),
  price: z.number().int().nullable().optional(),
  tags: z.array(z.enum(['best', 'premium', 'recommended'])).default([]),
  season: z.enum(['all_year', 'summer', 'winter']).nullable().optional(),
});
export type RestAreaMenuItem = z.infer<typeof RestAreaMenuItemSchema>;

/**
 * 휴게소 먹거리 요약과 방향별 추천 메뉴명. 주유소 상세에서는 같은 방향 휴게소의
 * 값이고 `paired_distance_m`이 채워진다.
 */
const RestAreaFoodFields = z.object({
  rest_area_name: z.string(),
  std_rest_code: z.string(),
  route_name: optionalText,
  menu_count: z.number().int().nonnegative(),
  price_min: z.number().int().nullable().optional(),
  price_median: z.number().int().nullable().optional(),
  price_max: z.number().int().nullable().optional(),
  menus: z.array(RestAreaMenuItemSchema).optional(),
  // 기존 응답과 직접 구성한 객체도 허용한다. 파싱하면 누락된 추천 목록은 빈 배열이 된다.
  menu_recommendations: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        matched: z.boolean(),
      }),
    )
    .max(3)
    .optional(),
  recommended_menus: z.array(z.string()).max(3).default([]).optional(),
  featured: z.array(RestAreaMenuItemSchema).default([]),
  seasonal: z.array(RestAreaMenuItemSchema).default([]),
  menu_updated_on: optionalText,
  source_collected_at: Iso8601Schema,
  attribution: z.string().default('한국도로공사'),
  paired_distance_m: z.number().nullable().optional(),
});
type FoodFields = z.infer<typeof RestAreaFoodFields>;
type MenuPick = NonNullable<FoodFields['menu_recommendations']>[number];

/** 0원 안내도 전체 목록에는 남는다. 이름 대조와 중복 제거에만 NFC를 사용한다. */
function currentMenuPicks(food: FoodFields | null | undefined): MenuPick[] {
  if (!food?.menu_count || !food.menus?.length) return [];
  const listed = new Set<string>();
  const available = new Map<string, string>();
  for (const menu of food.menus) {
    const name = menu.name.trim();
    if (!name) continue;
    const key = name.normalize('NFC');
    listed.add(key);
    if (menu.price !== 0) available.set(key, name);
  }
  if (!available.size) return [];

  const rows =
    food.menu_recommendations ??
    food.recommended_menus?.map((name) => ({ name, matched: true })) ??
    [];
  const ranked = new Map<string, MenuPick>();
  for (const row of rows) {
    const name = row.name.trim();
    const key = name.normalize('NFC');
    if (!key || ranked.has(key)) continue;
    if (row.matched) {
      const official = available.get(key);
      if (!official) continue;
      ranked.set(key, { name: official, matched: true });
    } else if (!listed.has(key)) {
      ranked.set(key, { name, matched: false });
    }
    if (ranked.size === 3) break;
  }
  return [...ranked.values()];
}

/** 같은 방향의 현재 판매 목록만 사용한다. 도로공사 추천 태그와 AI 추천 순서는 독립적이다. */
export function getRecommendedMenuNames(food: FoodFields | null | undefined): string[] {
  return currentMenuPicks(food)
    .filter((item) => item.matched)
    .map((item) => item.name);
}

/** 판매 목록에서 사라진 기존 추천을 미확인 추천으로 바꾸지 않는다. */
export function getUnmatchedMenuNames(food: FoodFields | null | undefined): string[] {
  return currentMenuPicks(food)
    .filter((item) => !item.matched)
    .map((item) => item.name);
}

export const RestAreaFoodSchema = RestAreaFoodFields.overwrite((food) => {
  const picks = currentMenuPicks(food);
  return {
    ...food,
    ...(food.menu_recommendations !== undefined && { menu_recommendations: picks }),
    recommended_menus: picks.filter((item) => item.matched).map((item) => item.name),
  };
});
export type RestAreaFood = z.infer<typeof RestAreaFoodSchema>;

/** `GET /transport/{fuel-stations|rest-areas|highway-incidents|airports}/{feature_id}`. */
export const TransportDetailResponseSchema = z.object({
  item: TransportItemSchema,
  freshness: TransportFreshnessSchema,
  fuel_price_freshness: TransportFreshnessSchema.nullable().optional(),
  food: RestAreaFoodSchema.nullable().optional(),
  /**
   * 주유소만 — 가격 비교·30일 이력(ADR-086)을 쓸 수 있다(서버 설정 + `natural_key`). false·없음이면 예전 시트를 그리고
   * 가격 비교 요청을 보내지 않는다.
   */
  fuel_insights_available: z.boolean().optional(),
  /** 주유소만 — 90일 넘게 유가 자료에 나오지 않았다("운영 여부 확인 필요"). */
  operation_unconfirmed: z.boolean().optional(),
});
export type TransportDetailResponse = z.infer<typeof TransportDetailResponseSchema>;

export const FuelPriceHistoryPointSchema = z.object({
  product_key: z.string(),
  product_name: z.string().nullable().optional(),
  price: z.number().nullable(),
  observed_at: Iso8601Schema,
});
export type FuelPriceHistoryPoint = z.infer<typeof FuelPriceHistoryPointSchema>;

/** `GET /transport/fuel-stations/{feature_id}/price-history`. `unavailable`은 오류가 아니다. */
export const FuelPriceHistoryResponseSchema = z.object({
  feature_id: z.string(),
  status: z.enum(['available', 'unavailable']),
  reason: z.string().nullable().optional(),
  truncated: z.boolean(),
  items: z.array(FuelPriceHistoryPointSchema),
  current_prices: z.array(FuelPriceSchema),
  freshness: TransportFreshnessSchema,
});
export type FuelPriceHistoryResponse = z.infer<typeof FuelPriceHistoryResponseSchema>;

// ── 주유소 가격 비교·30일 추이 — kor-travel-transport service export 직접(ADR-086) ──────────────

/** transport가 비교·분포를 계산하는 유종 코드 다섯 개. */
export const FuelProductCodeSchema = z.enum(['B027', 'D047', 'B034', 'K015', 'C004']);
export type FuelProductCode = z.infer<typeof FuelProductCodeSchema>;

const FuelPriceScopeSummarySchema = z.object({
  /** `sigungu` · `sido` · `nationwide`. */
  scope: z.string(),
  label: z.string(),
  station_count: z.number().int().nonnegative(),
  minimum_price: z.number(),
  average_price: z.number(),
  maximum_price: z.number(),
});
export type FuelPriceScopeSummary = z.infer<typeof FuelPriceScopeSummarySchema>;

export const FuelPriceComparisonSchema = FuelPriceScopeSummarySchema.extend({
  price: z.number(),
  /** 주유소 가격 − 범위 평균(원). */
  difference: z.number(),
  /** 낮을수록 싸다. */
  percentile: z.number(),
  /** 표본 부족이면 null(`sufficient=false`). */
  grade: z.string().nullable().optional(),
  grade_label: z.string().nullable().optional(),
  sufficient: z.boolean(),
});
export type FuelPriceComparison = z.infer<typeof FuelPriceComparisonSchema>;

export const FuelProductGradeSchema = FuelPriceComparisonSchema.extend({
  product_code: z.string(),
});
export type FuelProductGrade = z.infer<typeof FuelProductGradeSchema>;

export const FuelSigunguDistributionSchema = FuelPriceScopeSummarySchema.extend({
  /** false면 분포 그래프를 그리지 않는다(주유소 수 < `minimum_sample`). */
  sufficient: z.boolean(),
  bin_width: z.number(),
  histogram: z.array(
    z.object({ start: z.number(), end: z.number(), count: z.number().int().nonnegative() }),
  ),
  quantiles: z.array(z.object({ percent: z.number(), price: z.number() })),
});
export type FuelSigunguDistribution = z.infer<typeof FuelSigunguDistributionSchema>;

export const FuelPriceDistributionSchema = z.object({
  /** 실제로 계산한 유종(요청을 빼면 transport가 고른 기본 유종). */
  product_code: z.string(),
  generated_at: Iso8601Schema.nullable().optional(),
  update_pending: z.boolean(),
  minimum_sample: z.number().int().positive(),
  sido_name: optionalText,
  sigungu_name: optionalText,
  grade_rule: z.array(
    z.object({
      grade: z.string(),
      label: z.string(),
      percentile_below: z.number().nullable().optional(),
    }),
  ),
  sigungu: FuelSigunguDistributionSchema.nullable().optional(),
  sido: FuelPriceScopeSummarySchema.nullable().optional(),
  nationwide: FuelPriceScopeSummarySchema.nullable().optional(),
  station: z
    .object({
      price: z.number().nullable().optional(),
      sells_product: z.boolean(),
      products: z.array(z.string()),
      comparisons: z.array(FuelPriceComparisonSchema),
      product_grades: z.array(FuelProductGradeSchema),
    })
    .nullable()
    .optional(),
});
export type FuelPriceDistribution = z.infer<typeof FuelPriceDistributionSchema>;

/** `GET /transport/fuel-stations/opinet/{station_id}/price-distribution`. */
export const FuelStationPriceDistributionResponseSchema = z.object({
  public_station_key: optionalText,
  station_id: z.string(),
  station: z.object({
    name: z.string(),
    brand_code: optionalText,
    brand_name: optionalText,
    /** 오피넷 전산보고 주유소 표시. null은 원천 미확인(아님이 아니다). */
    is_electronic: optionalBool,
    /** 한국석유관리원 품질인증 협약 표시. null은 원천 미확인. */
    is_kpetro: optionalBool,
  }),
  /** 계산에 쓴 공개 통계 세대가 24시간을 넘었다. */
  stale: z.boolean(),
  distribution: FuelPriceDistributionSchema,
});
export type FuelStationPriceDistributionResponse = z.infer<
  typeof FuelStationPriceDistributionResponseSchema
>;

export const FuelStationPricePointSchema = z.object({
  product_code: z.string(),
  observed_at: Iso8601Schema,
  price: z.number().nullable(),
});
export type FuelStationPricePoint = z.infer<typeof FuelStationPricePointSchema>;

/** `GET /transport/fuel-stations/opinet/{station_id}/price-history` — 최근 30일, 모든 유종, 최신순. */
export const FuelStationPriceTrendResponseSchema = z.object({
  station_id: z.string(),
  stale: z.boolean(),
  truncated: z.boolean(),
  items: z.array(FuelStationPricePointSchema),
});
export type FuelStationPriceTrendResponse = z.infer<typeof FuelStationPriceTrendResponseSchema>;

// ── 공항 상세·지하철역 시간표 — kor-travel-transport service export 직접(ADR-086) ────────────────
// 키는 장소 상세 카드의 `transport_ref`(공항 IATA · 역 노선 identity_key)다.

/** 평소 대비(transport `comparison`). 모르는 값은 `insufficient`로 읽는다(배지를 숨긴다). */
export const ParkingComparisonSchema = z
  .enum(['busier', 'usual', 'quieter', 'insufficient'])
  .catch('insufficient');
export type ParkingComparison = z.infer<typeof ParkingComparisonSchema>;

export const AirportFlightSchema = z.object({
  /** `departure` · `arrival` · 그 밖(방향 미확인 — 두 목록에 넣지 않는다). */
  direction: z.string(),
  flight_number: z.string(),
  codeshare_flight_numbers: z.array(z.string()).default([]),
  airline: optionalText,
  scheduled_at: Iso8601Schema,
  estimated_at: Iso8601Schema.nullable().optional(),
  origin_airport: z.string(),
  destination_airport: z.string(),
  /** 제공기관 상태 문구 원문("출발"·"지연"·"결항" …). */
  status: optionalText,
  line_type: optionalText,
});
export type AirportFlight = z.infer<typeof AirportFlightSchema>;

/** `GET /transport/airports/iata/{iata}/flights` — 오늘(한국) 출발·도착 전체, 예정 시각 순. */
export const AirportFlightsResponseSchema = z.object({
  iata_code: z.string(),
  local_date: z.string(),
  /** 키 없는 시험 환경의 예시 목록(운영에는 없다). */
  sample: z.boolean(),
  collected_at: Iso8601Schema.nullable().optional(),
  items: z.array(AirportFlightSchema),
});
export type AirportFlightsResponse = z.infer<typeof AirportFlightsResponseSchema>;

export const AirportParkingLotSchema = z.object({
  parking_lot_name: z.string(),
  terminal: optionalText,
  category: optionalText,
  available_spaces: z.number().int(),
  total_spaces: z.number().int(),
  occupied_spaces: z.number().int(),
  occupancy_ratio: z.number().nullable().optional(),
  congestion_label: optionalText,
  observed_at: Iso8601Schema,
  /** 관측이 30분 이내인가. */
  fresh: z.boolean(),
  typical: z
    .object({ sample_days: z.number().int(), occupancy_ratio: z.number() })
    .nullable()
    .optional(),
  comparison: ParkingComparisonSchema,
});
export type AirportParkingLot = z.infer<typeof AirportParkingLotSchema>;

export const AirportParkingTypicalNowSchema = z.object({
  weekday: z.number().int(),
  hour: z.number().int(),
  history_days: z.number().int(),
  threshold_points: z.number(),
  lot_count: z.number().int(),
  occupancy_ratio: z.number().nullable().optional(),
  typical_occupancy_ratio: z.number().nullable().optional(),
  /** 현재 - 평소(%p). */
  difference_points: z.number().nullable().optional(),
  comparison: ParkingComparisonSchema,
  /** "평소보다 붐빔" 등 transport 문구. `insufficient`면 null. */
  label: optionalText,
});
export type AirportParkingTypicalNow = z.infer<typeof AirportParkingTypicalNowSchema>;

export const AirportParkingWeekdayRowSchema = z.object({
  /** 0=월 … 6=일. */
  weekday: z.number().int().min(0).max(6),
  weekday_name: z.string(),
  observations: z.number().int(),
  /** 0~23시 — 주차장 관측 하나당 평균 여유 면(공항 합계 아님). */
  average_available_spaces: z.array(z.number().nullable()).length(24),
});
export type AirportParkingWeekdayRow = z.infer<typeof AirportParkingWeekdayRowSchema>;

/** `GET /transport/airports/iata/{iata}/parking`. */
export const AirportParkingResponseSchema = z.object({
  iata_code: z.string(),
  airport_name: z.string(),
  stale: z.boolean(),
  totals: z.object({
    lot_count: z.number().int(),
    available_spaces: z.number().int().nullable().optional(),
    total_spaces: z.number().int().nullable().optional(),
    occupancy_ratio: z.number().nullable().optional(),
    observed_at: Iso8601Schema.nullable().optional(),
  }),
  lots: z.array(AirportParkingLotSchema),
  typical_now: AirportParkingTypicalNowSchema,
  weekday_hour_available: z.boolean(),
  weekday_hour: z
    .object({
      history_days: z.number().int(),
      rows: z.array(AirportParkingWeekdayRowSchema),
    })
    .nullable()
    .optional(),
});
export type AirportParkingResponse = z.infer<typeof AirportParkingResponseSchema>;

const observed = {
  /** 제공기관이 적은 시각. 없으면 받은 시각을 쓴다. */
  observed_at: Iso8601Schema.nullable(),
  collected_at: Iso8601Schema.nullable(),
  is_stale: z.boolean(),
};

export const AirportDepartureGateSchema = z.object({
  ...observed,
  terminal: z.enum(['T1', 'T2']),
  gate_id: z.string(),
  name: z.string(),
  wait_minutes: z.number().int().nullable(),
  /** 제공기관이 "60분 넘음"으로 주었다. */
  wait_over_limit: z.boolean(),
  operating_hours: z.string().nullable(),
  smart_pass_only: z.boolean(),
});
export type AirportDepartureGate = z.infer<typeof AirportDepartureGateSchema>;

/** `GET /transport/airports/iata/{iata}/departure` — 국내선 다섯 공항의 혼잡도와 걸리는 시간, 인천공항 출국장 대기. */
export const AirportDepartureResponseSchema = z.object({
  airport_code: z.string(),
  congestion: z
    .object({
      ...observed,
      overall_label: z.string().nullable(),
      sections: z.array(z.object({ name: z.string(), label: z.string().nullable() })),
    })
    .nullable(),
  process_time: z
    .object({
      ...observed,
      /** false면 공항이 쉬는 시간이다. */
      operating: z.boolean().nullable(),
      /** 체크인부터 탑승까지. 탑승에서 출발까지는 들어 있지 않다. */
      total_seconds: z.number().int().nullable(),
      sections: z.array(z.object({ name: z.string(), seconds: z.number().int().nullable() })),
    })
    .nullable(),
  departure_gates: z.array(AirportDepartureGateSchema),
});
export type AirportDepartureResponse = z.infer<typeof AirportDepartureResponseSchema>;

export const AirportBusSchema = z.object({
  provider_id: z.string(),
  name: z.string(),
  category: z.string().nullable(),
  boarding_location: z.string().nullable(),
  route: z.string().nullable(),
  /** 제공기관이 운행 중지라고 적었다. 오래된 안내일 수 있다. */
  suspended: z.boolean(),
  /** null은 모르는 것이다. 무료가 아니다. */
  cash_fare: z.number().int().nullable(),
  card_fare: z.number().int().nullable(),
  /** 제공기관의 글 그대로다. 24시를 넘긴 시각도 있다. */
  first_time: z.string().nullable(),
  last_time: z.string().nullable(),
  interval: z.string().nullable(),
  contact: z.string().nullable(),
});
export type AirportBus = z.infer<typeof AirportBusSchema>;

/** `GET /transport/airports/iata/{iata}/buses`. */
export const AirportBusesResponseSchema = z.object({
  airport_code: z.string(),
  provider: z.string(),
  collected_at: Iso8601Schema,
  items: z.array(AirportBusSchema),
});
export type AirportBusesResponse = z.infer<typeof AirportBusesResponseSchema>;

export const RailDepartureSchema = z.object({
  train_number: optionalText,
  /** `HH:MM`(서버가 맞춘 값 — 모르는 형식은 원문). */
  departure_time: optionalText,
  arrival_time: optionalText,
  origin_name: optionalText,
  destination_name: optionalText,
});
export type RailDeparture = z.infer<typeof RailDepartureSchema>;

export const RailDestinationGroupSchema = z.object({
  destination_name: optionalText,
  arrival_only: z.boolean(),
  first_time: optionalText,
  last_time: optionalText,
  next_departures: z.array(RailDepartureSchema),
  departures: z.array(RailDepartureSchema),
});
export type RailDestinationGroup = z.infer<typeof RailDestinationGroupSchema>;

/** `GET /transport/rail-stations/timetable?identity_key=` — 예정 시간표(실시간 도착 아님). */
export const RailStationTimetableResponseSchema = z.object({
  identity_key: z.string(),
  station_name: z.string(),
  line_name: optionalText,
  service_date: z.string(),
  basis: z.string(),
  status: z.enum(['stored', 'not_collected', 'unlinked', 'day_unresolved']),
  collection_status: optionalText,
  stale: z.boolean(),
  collected_at: Iso8601Schema.nullable().optional(),
  source_name: optionalText,
  next_departures_available: z.boolean(),
  groups: z.array(RailDestinationGroupSchema),
});
export type RailStationTimetableResponse = z.infer<typeof RailStationTimetableResponseSchema>;

export const FerryDepartureSchema = z.object({
  departure_time: Iso8601Schema,
  vessel_name: optionalText,
  /** 이름순이다. 들르는 순서가 아니다. */
  destinations: z.array(
    z.object({
      port_name: z.string(),
      /** 자료에 요금이 없으면 null(0원이 아니다). */
      fare_krw: z.number().int().nullable(),
    }),
  ),
  /** 그날 운항예보가 말한 운항 여부. `unknown`은 모른다는 뜻이고 정상 운항이 아니다. 값이 없어도 `unknown`이다. */
  forecast_status: z.enum(['not_operating', 'operating', 'unknown']).catch('unknown'),
  /** 결항 사유 원문. 원천이 주지 않으면 null. */
  forecast_reason: z.string().nullable().catch(null),
  /** 면허에 적힌 차량 적재 대수. 그날 남은 자리가 아니다. 0은 차량을 싣지 않는 배, null은 모르는 것이다. */
  vehicle_capacity: z.number().int().nullable().catch(null),
  /** 울릉도·독도 편의 예약 사이트. */
  booking_url: z.string().nullable().catch(null),
});
export type FerryDeparture = z.infer<typeof FerryDepartureSchema>;

export const FerryNoticeSchema = z.object({
  title: z.string(),
  provider: z.string(),
  url: z.string().nullable(),
  /** 안내 페이지를 확인한 날. */
  checked_on: z.string(),
});
export type FerryNotice = z.infer<typeof FerryNoticeSchema>;

/** `GET /transport/ferry-ports/timetable?port_key=&date=` — 하루의 계획 출발편. 결항은 그날 아침 운항예보로만 안다. */
export const FerryTimetableResponseSchema = z.object({
  port_key: z.string(),
  service_date: z.string(),
  /** `no_departures`는 그날 등록된 배가 없음, `not_collected`는 시간표를 아직 받지 못함. */
  status: z.enum(['available', 'no_departures', 'not_collected']),
  collected_at: Iso8601Schema.nullable(),
  stale: z.boolean(),
  source_name: z.string(),
  /** 그날 운항예보를 받은 시각. 예보가 없으면 null. */
  forecast_collected_at: Iso8601Schema.nullable().catch(null),
  /** 이 항구의 편에 해당하는 공식 안내. */
  notices: z.array(FerryNoticeSchema).nullable().catch(null),
  departures: z.array(FerryDepartureSchema),
});
export type FerryTimetableResponse = z.infer<typeof FerryTimetableResponseSchema>;

export const FerryRouteStopSchema = z.object({
  port_name: z.string(),
  /** 갈 때와 올 때 서는가. 모르면 null. */
  stops_forward: z.boolean().nullable(),
  stops_reverse: z.boolean().nullable(),
});
export type FerryRouteStop = z.infer<typeof FerryRouteStopSchema>;

export const FerryRouteSchema = z.object({
  licensed_route_code: z.string(),
  licensed_route_name: z.string().nullable(),
  /** 최근 열두 달에 다닌 기록이 있으면 true. null은 모르는 것이고 쉬는 항로가 아니다. */
  recently_operated: z.boolean().nullable(),
  /** 최근 달부터. 아직 받지 않았으면 비어 있다. */
  monthly: z.array(
    z.object({
      month: z.string(),
      planned_sailings: z.number().int().nullable(),
      operated_sailings: z.number().int().nullable(),
      /** null은 세지 않은 달이다. */
      weather_cancellations: z.number().int().nullable(),
    }),
  ),
  services: z.array(
    z.object({ name: z.string().nullable(), stops: z.array(FerryRouteStopSchema) }),
  ),
});
export type FerryRoute = z.infer<typeof FerryRouteSchema>;

export const FerryFacilitySchema = z.object({
  provider_id: z.string(),
  reference_date: z.string().nullable(),
  name: z.string(),
  route_name: z.string(),
  facility_type: z.string().nullable(),
  facility_capacity: z.number().int().nullable(),
  ticket_office: z.string().nullable(),
  berth_type: z.string().nullable(),
});
export type FerryFacility = z.infer<typeof FerryFacilitySchema>;

/** `GET /transport/ferry-ports/supplement?port_key=` — 들르는 항로의 순서, 월별 운항, 항구 시설. 오늘 다니는지는 알려 주지 않는다. */
export const FerrySupplementResponseSchema = z.object({
  port_key: z.string(),
  port_name: z.string(),
  routes: z.array(FerryRouteSchema),
  facilities: z.array(FerryFacilitySchema),
  collected_at: z.object({
    routes: Iso8601Schema.nullable(),
    route_monthly: Iso8601Schema.nullable(),
  }),
});
export type FerrySupplementResponse = z.infer<typeof FerrySupplementResponseSchema>;

export const RailStationStopSchema = z.object({
  station_name: z.string(),
  identity_key: optionalText,
  /** 이 역의 장소. 없으면 이름만 보인다. */
  place: z.object({ feature_id: z.string(), coord: TransportCoordSchema.nullable() }).nullable(),
});
export type RailStationStop = z.infer<typeof RailStationStopSchema>;

/** 노선 순번으로 바로 옆인 역들. 노선이 갈라지면 둘 이상이고, 확인하지 못했으면 비어 있다. */
export const RailStationNeighborSchema = z.object({
  status: z.enum(['known', 'list_end', 'branched', 'sequence_gap', 'unverified']),
  stops: z.array(RailStationStopSchema),
});
export type RailStationNeighbor = z.infer<typeof RailStationNeighborSchema>;

export const RailStationRouteSchema = z.object({
  route_code: z.string(),
  route_name: optionalText,
  /** 원천 순번의 앞뒤다. 상행·하행이나 열차가 가는 쪽을 뜻하지 않는다. */
  previous: RailStationNeighborSchema,
  next: RailStationNeighborSchema,
});
export type RailStationRoute = z.infer<typeof RailStationRouteSchema>;

/** 값은 원문 그대로다. */
export const RailStationAmenityItemSchema = z.object({
  facility_name: optionalText,
  kind: optionalText,
  ground: optionalText,
  floor: optionalText,
  exit_number: optionalText,
  location: optionalText,
  end_ground: optionalText,
  end_floor: optionalText,
  end_location: optionalText,
  direction: optionalText,
  gate: optionalText,
  quantity: optionalText,
  capacity: optionalText,
  operating_hours: optionalText,
  fee: optionalText,
  phone_number: optionalText,
  /** 기준일의 운행 상태 원문. */
  operation_status: optionalText,
});
export type RailStationAmenityItem = z.infer<typeof RailStationAmenityItemSchema>;

export const RailStationAmenitySchema = z.object({
  code: z.string(),
  name: z.string(),
  /** `no_data`는 자료에서 이 역을 찾지 못한 것이다. 시설이 없다는 뜻이 아니다. */
  status: z.enum(['listed', 'no_data', 'not_collected']),
  items: z.array(RailStationAmenityItemSchema),
  reference_date: optionalText,
});
export type RailStationAmenity = z.infer<typeof RailStationAmenitySchema>;

/** `GET /transport/rail-stations/detail?identity_key=` — 노선 하나의 앞뒤 역과 역의 편의시설. */
export const RailStationDetailResponseSchema = z.object({
  identity_key: z.string(),
  station_name: z.string(),
  status: z.enum(['stored', 'not_collected', 'no_data', 'not_listed', 'unlinked']),
  stale: z.boolean(),
  collected_at: Iso8601Schema.nullable().optional(),
  source_name: optionalText,
  routes: z.array(RailStationRouteSchema),
  amenities: z.array(RailStationAmenitySchema),
});
export type RailStationDetailResponse = z.infer<typeof RailStationDetailResponseSchema>;
