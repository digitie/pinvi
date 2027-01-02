import { z } from 'zod';
import { CoordSchema, CoordSourceSchema, Iso8601Schema } from './common';
import { ShelterInfoSchema } from './mobility';
import {
  AlertCheckSchema,
  InfoSectionSchema,
  PlaceArticleSchema,
  PlacePickSchema,
} from './placeInfo';

/** `kor-travel-map` 의 7가지 kind. */
export const FeatureKindSchema = z.enum([
  'place',
  'event',
  'notice',
  'price',
  'weather',
  'route',
  'area',
]);
export type FeatureKind = z.infer<typeof FeatureKindSchema>;

/** kor-travel-map `make_feature_id` 출력. Pinvi는 포맷을 해석하지 않는다. */
export const FeatureIdSchema = z.string().min(1).max(200);
export type FeatureId = z.infer<typeof FeatureIdSchema>;

/** viewport bounding box (한국 범위, ADR-018). */
export const BBoxSchema = z.object({
  lng_min: z.number().min(124).max(132),
  lat_min: z.number().min(33).max(43),
  lng_max: z.number().min(124).max(132),
  lat_max: z.number().min(33).max(43),
});
export type BBox = z.infer<typeof BBoxSchema>;

/** 16색 팔레트 P-01~P-16. */
export const MarkerColorSchema = z.string().regex(/^P-\d{2}$/, 'marker color는 P-01~P-16 형식.');

/**
 * 마커/목록 표시용 요약 (in-bounds items / nearby / search).
 * kor_travel_map 평면 `lon`/`lat`(nullable), 표시명 `name`에 정합. `status`는 Map 3축 state
 * cutover(`1f2bdc3a`)로 user 표면에서 사라져 공개 계약에서도 제거했다(T-VN-42).
 * `distance_m`은 nearby 응답에만 채워진다.
 */
/** Map 정본 WGS84 도형. nullable 장소 좌표를 도형 중심으로 대체하지 않는다. */
const GeometryPositionSchema = z
  .tuple([z.number().finite().min(-180).max(180), z.number().finite().min(-90).max(90)])
  .rest(z.number().finite());
const GeometryLineSchema = z.array(GeometryPositionSchema).min(2);
const GeometryRingSchema = z
  .array(GeometryPositionSchema)
  .min(4)
  .refine((ring) => {
    const first = ring[0];
    const last = ring[ring.length - 1];
    return (
      ring.length >= 4 &&
      first !== undefined &&
      last !== undefined &&
      first[0] === last[0] &&
      first[1] === last[1]
    );
  }, '다각형의 시작점과 끝점이 같아야 합니다.');
const GeometryPolygonSchema = z.array(GeometryRingSchema).min(1);
export const FeatureGeometrySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('LineString'), coordinates: GeometryLineSchema }),
  z.object({ type: z.literal('MultiLineString'), coordinates: z.array(GeometryLineSchema).min(1) }),
  z.object({ type: z.literal('Polygon'), coordinates: GeometryPolygonSchema }),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(GeometryPolygonSchema).min(1) }),
]);
export type FeatureGeometry = z.infer<typeof FeatureGeometrySchema>;

/** route 출발·도착 지점 (kor_travel_map `RouteEndpointOut`). */
export const RouteEndpointSchema = z.object({
  lon: z.number().finite().min(-180).max(180),
  lat: z.number().finite().min(-90).max(90),
  name: z.string().nullable().optional(),
});
export type RouteEndpoint = z.infer<typeof RouteEndpointSchema>;

/**
 * `kind=route` 요약 (kor_travel_map `RouteSummaryOut`, Map ADR-128).
 * 등산 코스(`hiking_course`)는 feature 좌표(`coord`)가 곧 `start`다 — 일정에 넣을 때 그 좌표를 쓴다.
 * `duration_basis='estimated'`이면 화면에 "추정"을 표시한다.
 */
export const RouteSummarySchema = z.object({
  route_type: z.string(),
  route_idx: z.string().nullish().catch(null),
  route_name: z.string().nullish().catch(null),
  mountain_name: z.string().nullish().catch(null),
  dataset_id: z.string().nullish().catch(null),
  length_m: z.number().nonnegative().nullable().optional().catch(null),
  duration_minutes: z.number().int().nonnegative().nullable().optional().catch(null),
  duration_basis: z.enum(['source', 'estimated']).nullable().optional().catch(null),
  difficulty: z.string().nullable().optional().catch(null),
  shape: z.enum(['path', 'loop', 'network']).nullable().optional().catch(null),
  start: RouteEndpointSchema.nullable().optional().catch(null),
  end: RouteEndpointSchema.nullable().optional().catch(null),
});
export type RouteSummary = z.infer<typeof RouteSummarySchema>;

export const FeatureSummarySchema = z.object({
  feature_id: FeatureIdSchema,
  kind: FeatureKindSchema,
  name: z.string(),
  coord: CoordSchema.nullable(),
  // Map 카테고리 코드(필터·마커 계약). 화면 표시는 `category_label`만 쓴다.
  category: z.string().nullable().optional(),
  category_label: z.string().nullable().optional(),
  marker_color: MarkerColorSchema,
  marker_icon: z.string().max(64),
  distance_m: z.number().nullable().optional(),
  // 도형 하나가 계약을 어기면 그 도형만 비운다 — 응답 전체(다른 경로·영역)를 버리지 않는다.
  geometry: FeatureGeometrySchema.nullable().optional().catch(null),
  // 요약이 계약을 어기면 요약만 비운다 — 목록 항목 자체는 살린다.
  route: RouteSummarySchema.nullable().optional().catch(null),
  // 이 표시가 대신하는 같은 곳의 다른 번호. 지도 범위 조회에만 있고 옛 API에는 없다.
  same_feature_ids: z.array(z.string()).optional(),
  // "숲·산"에서 고른 묶음 가운데 이 장소가 든 것.
  forest_group: z.string().nullish().catch(null),
});
export type FeatureSummary = z.infer<typeof FeatureSummarySchema>;

/** 서버(kor_travel_map) 클러스터 — `cluster_key`는 행정구역 코드(자연키). */
export const FeatureClusterSchema = z.object({
  cluster_key: z.string(),
  coord: CoordSchema,
  feature_count: z.number().int().min(1),
});
export type FeatureCluster = z.infer<typeof FeatureClusterSchema>;

/** viewport 응답 — 개별 feature(items) + 서버 cluster(clusters). */
export const FeaturesInBoundsResponseSchema = z.object({
  items: z.array(FeatureSummarySchema),
  clusters: z.array(FeatureClusterSchema),
  cluster_unit: z.string().nullable().optional(),
  truncated: z.boolean().optional(),
  /** 답하지 못해 빠진 출처. 이 필드가 없던 서버면 비어 있다. */
  degraded_sources: z.array(z.string()).optional(),
  // "숲·산"으로 고른 장소가 많아 일부만 들었다.
  forest_truncated: z.boolean().optional(),
  zoom: z.number().int().min(5).max(19),
  bbox: BBoxSchema,
});
export type FeaturesInBoundsResponse = z.infer<typeof FeaturesInBoundsResponseSchema>;

/** 상세 응답 (kor_travel_map `FeatureDetailResponse` 투영). */
export const FeatureDetailSchema = z.object({
  feature_id: FeatureIdSchema,
  kind: FeatureKindSchema,
  name: z.string(),
  coord: CoordSchema.nullable(),
  category: z.string().nullable().optional(),
  category_label: z.string().nullable().optional(),
  address: z.record(z.string(), z.unknown()).nullable().optional(),
  legal_dong_code: z.string().nullable().optional(),
  sido_code: z.string().nullable().optional(),
  sigungu_code: z.string().nullable().optional(),
  marker_color: MarkerColorSchema,
  marker_icon: z.string().max(64),
  urls: z.record(z.string(), z.unknown()),
  detail: z.record(z.string(), z.unknown()),
  route: RouteSummarySchema.nullable().optional().catch(null),
  updated_at: Iso8601Schema,
});
export type FeatureDetail = z.infer<typeof FeatureDetailSchema>;

/** detail-card 옵트인 외부 enrichment 1행(ADR-056, display-only). matched=false면 "일치 정보 없음". */
export const ExternalEnrichmentSchema = z.object({
  provider: z.enum(['kakao', 'naver']),
  matched: z.boolean().default(false),
  name: z.string().nullable().default(null),
  address: z.string().nullable().default(null),
  phone: z.string().nullable().default(null),
  provider_url: z.string().nullable().default(null),
  external_id: z.string().nullable().default(null),
});
export type ExternalEnrichment = z.infer<typeof ExternalEnrichmentSchema>;

/** 장소를 덮는 Map 공개 구역 1건(국립공원·보호지역·위험지역). 작은 면 먼저. */
export const ContainingAreaSchema = z.object({
  feature_id: z.string().min(1).max(200),
  name: z.string().min(1).max(200),
  area_kind: z.string().min(1).max(64),
  /** 지정 종류 표시 이름(도립·군립공원·명승…). 모르면 null. */
  category_label: z.string().max(200).nullable().default(null),
});
export type ContainingArea = z.infer<typeof ContainingAreaSchema>;

// kind별 detail-card 공통 필드(일반 사용자 노출용). 원본 detail/urls dict는 노출하지 않는다.
const detailCardBase = {
  official_collections: z.array(z.string()).optional(),
  /** 추천 명단을 만든 곳. 상세의 "추천 출처"에 적는다. */
  collection_sources: z
    .array(z.object({ name: z.string(), url: z.string().nullable().default(null) }))
    .optional(),
  feature_id: z.string().min(1).max(200),
  name: z.string(),
  coord: CoordSchema.nullable().default(null),
  category: z.string().nullable().default(null),
  category_label: z.string().nullable().default(null),
  address_line: z.string().nullable().default(null),
  marker_color: z.string().default('P-13'),
  marker_icon: z.string().default('marker'),
  homepage_url: z.string().nullable().default(null),
  enrichment: z.array(ExternalEnrichmentSchema).default([]),
  degraded_providers: z.array(z.string()).default([]),
  containing_areas: z.array(ContainingAreaSchema).default([]),
  /** 원천에서 사라진 것을 확인한 날(YYYY-MM-DD). 숲·산 장소만 있다. 나머지 값은 마지막으로 받은 내용이다. */
  closed_on: z.string().optional(),
  /** 산사태 예보를 물어볼 장소인가. 없으면(꺼진 서버, 대상이 아닌 장소) 부르지 않는다. */
  landslide_notice_available: z.boolean().optional().catch(undefined),
  /** "출발 전 확인"을 물어볼 장소인가. 없으면 `/features/{id}/safety`를 부르지 않는다. */
  safety_available: z.boolean().optional().catch(undefined),
  /** 선정된 사실(100대 명산, 백년가게). */
  picks: z
    .preprocess(dropInvalidItems(PlacePickSchema), z.array(PlacePickSchema).optional())
    .catch(undefined),
  /** 접어 두는 자료 칸. 서버가 정한 순서 그대로 그린다. 어긋난 칸만 빠진다. */
  info_sections: z
    .preprocess(dropInvalidItems(InfoSectionSchema), z.array(InfoSectionSchema).optional())
    .catch(undefined),
  /** 한국민족문화대백과사전. 있으면 위키백과 대신 이것만 보인다. */
  article: PlaceArticleSchema.nullish().catch(null),
  /** 지도에 그릴 국가유산 지정·보호구역이 있는가. true일 때만 `/features/{id}/heritage-zones`를 부른다. */
  heritage_zones_available: z.boolean().optional().catch(undefined),
  /** 국립공원 번호(영문, 예: `jirisan`). 국립공원이 아니거나 모르면 null. */
  park_id: z.string().nullish().catch(null),
};

/**
 * 공공누리 유형 0~4 — 3·4유형은 변경금지, 2·4유형은 상업적 이용금지(kogl.or.kr licenseType{N}).
 * 표시용, 응답 파싱에는 쓰지 않음 — 응답은 문자열/정수로 받는다(아래 관용 규칙).
 */
export const KoglTypeSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export type KoglType = z.infer<typeof KoglTypeSchema>;

/**
 * 출처 소개·이용 안내를 만든 원천(Map `PlaceVisitorInfo.source`, ADR-126).
 * 표시용, 응답 파싱에는 쓰지 않음 — 응답은 문자열/정수로 받는다(아래 관용 규칙).
 */
export const IntroductionProviderSchema = z.enum([
  'tourapi',
  'krheritage',
  'datagokr_museum',
  'krforest_recreation_forest',
  // Map 2차 원천(ADR-085): 관광사진 갤러리만 있는 장소·고캠핑 캠핑장·해양수산부 해수욕장.
  'tourapi_photo_gallery',
  'gocamping',
  'mof_beach',
]);
export type IntroductionProvider = z.infer<typeof IntroductionProviderSchema>;

/*
 * 클라이언트 관용 규칙: 서버(또는 그 뒤의 Map)가 원천·공공누리 유형·무장애 분류·요금 대상을 늘려도 이미 깔린
 * 앱이 상세 카드 전체를 버리지 않도록, 열거 값은 문자열/정수로 받고 화면이 아는 값만 보인다. 모르는 필드는
 * 버린다(zod object 기본). 블록(`introduction`·`visit_guide`) 하나가 모양이 어긋나면 그 블록만 null이 되고
 * (`.catch(null)`), 블록 안 목록(이미지·요금·무장애)은 **항목마다** 따로 검증해 어긋난 항목만 버린다(#823 패턴).
 */

/**
 * 목록 전처리 — 항목을 하나씩 검증해 어긋난 항목만 버린다(순서 유지). 목록 자체가 배열이 아니면 그대로 넘겨 뒤
 * 스키마가 실패하게 한다(계약 위반 — 감싼 블록의 `.catch(null)`이 그 블록만 버린다). 상한은 남은 항목으로 센다.
 * `z.preprocess`라 출력 타입은 뒤 스키마 그대로다(선택 필드는 선택 필드로 남는다).
 */
function dropInvalidItems(item: z.ZodType) {
  return (value: unknown) =>
    Array.isArray(value) ? value.filter((raw) => item.safeParse(raw).success) : value;
}

/**
 * 출처 원본 이미지 1장 — 원본 URL 그대로(서버 가공·썸네일 없음). 공공누리 표시와 출처는 이미지마다 다르다.
 * no_derivatives(제3·4유형)면 크롭·필터 없이 원본 비율로만 그린다.
 */
export const SourceImageSchema = z.object({
  url: z.string().max(2048),
  alt: z.string().max(200),
  /** 저작물명(원천 이미지 이름 — 관광사진 제목). 원천이 주지 않으면 없다(지어내지 않는다). ADR-085. */
  title: z.string().max(200).nullable().optional(),
  /** 작성자(관광사진 촬영자). ADR-085. */
  author: z.string().max(200).nullable().optional(),
  /**
   * 이 이미지의 출처 기관("한국관광공사", ADR-085). 소개문 출처와 다를 수 있다. 이 필드가 없던 서버 응답(이미지는
   * TourAPI 장소뿐이었다)이면 없다 — 화면은 TourAPI 장소일 때만 소개 출처를 대신 쓴다.
   */
  attribution: z.string().max(200).nullable().optional(),
  kogl_type: z.number().int(),
  no_derivatives: z.boolean(),
  license_label: z.string().max(100),
  license_url: z.string().max(200),
});
export type SourceImage = z.infer<typeof SourceImageSchema>;

/**
 * 공공누리 유형을 확인하지 못한 출처 원본 이미지 1장 — 내부 테스트 단계 한정(국가유산, Map ADR-126 개정
 * 2026-11-29). 공공누리 표시 대신 이미지마다 `attribution`(출처)과 `notice`(유형 확인 중)를 붙이고, 조건을
 * 모르므로 크롭·필터·오버레이 없이 원본 비율로만 그린다. `source_license_code`는 원천 코드 원값(해석하지 않음).
 */
export const UnverifiedSourceImageSchema = z.object({
  url: z.string().max(2048),
  alt: z.string().max(200),
  attribution: z.string().max(100),
  notice: z.string().max(100),
  source_license_code: z.string().max(64).nullable().default(null),
  no_derivatives: z.literal(true).default(true),
});
export type UnverifiedSourceImage = z.infer<typeof UnverifiedSourceImageSchema>;

/** 출처 장소 소개 — 소개문(평문, 줄바꿈 보존, 텍스트로만 그린다)·원본 이미지 갤러리·출처 표시. */
export const SourceIntroductionSchema = z.object({
  provider: z.string(),
  attribution: z.string().max(100),
  reference_date: z.string().nullable().default(null),
  overview: z.string().max(20000).nullable().default(null),
  /** 어긋난 이미지만 빠지고 소개문·다른 이미지는 남는다. */
  images: z.preprocess(
    dropInvalidItems(SourceImageSchema),
    z.array(SourceImageSchema).max(10).default([]),
  ),
  /** 10장 상한으로 싣지 못한 유형 확인 이미지 수(ADR-085) — "사진 N장 더 있음". 없거나 어긋나면 없음. */
  images_omitted: z.number().int().min(0).optional().catch(undefined),
  /**
   * 공공누리 유형 미확인 이미지(국가유산, 내부 테스트 단계). 서버 설정으로 꺼지면 빈 목록이다. 이 필드가 없던
   * 서버 응답·기존 화면 데이터와 맞도록 선택 필드로 둔다(없으면 없는 것으로 본다). 어긋난 항목만 버린다.
   */
  unverified_images: z.preprocess(
    dropInvalidItems(UnverifiedSourceImageSchema),
    z.array(UnverifiedSourceImageSchema).max(10).optional(),
  ),
  /** @deprecated #809 클라이언트 호환 — 첫 이미지의 공공누리 표시. `images[]`의 값을 쓴다. */
  kogl_type: z.number().int().nullable().default(null),
  /** @deprecated 첫 이미지의 `license_label`. */
  license_label: z.string().max(100).nullable().default(null),
  /** @deprecated 첫 이미지의 `license_url`. */
  license_url: z.string().max(200).nullable().default(null),
});
export type SourceIntroduction = z.infer<typeof SourceIntroductionSchema>;

/**
 * 문자열 길이 상한을 유니코드 **코드포인트**로 센다 — 서버·Map(Python `len`)과 같은 셈이다. zod `.max()`는 UTF-16
 * 단위로 세서 보조 평면 문자(이모지·일부 한자 등)가 든 정상 값을 상한 전에 거부한다. 코드포인트 수는 UTF-16 길이를
 * 넘지 않으므로 UTF-16 길이가 상한 이하면 세지 않는다.
 */
function codePointString(max: number) {
  return z.string().refine((value) => value.length <= max || [...value].length <= max, {
    message: `${max}자(코드포인트) 이하여야 합니다.`,
  });
}

/**
 * 원천 소개를 덮지 않는 보조 소개 1건 — 지금은 한국어 위키백과 문서 도입부 발췌(Map ADR-131, PinVi ADR-082).
 * `description`은 원문 평문 그대로(텍스트로만 그리고 다른 글과 합치지 않는다). CC BY-SA 4.0 — 화면은 본문과
 * 함께 `attribution`(그대로 — 변경 표시 "문서 도입부 발췌(평문)" 포함)을 **보여 준 판** 링크(`revision_url`)로,
 * 라이선스 링크(`license_url`)를 늘 보인다. 공공누리가 아니다. `source`·`license_kind`는 문자열로 받고 화면이 아는
 * 값('wikipedia'·'cc_by_sa_4_0')만 보인다(관용 규칙). 글자 상한은 코드포인트로 센다(서버와 같은 셈).
 */
export const IntroductionSupplementSchema = z.object({
  source: z.string(),
  title: codePointString(300),
  description: codePointString(8000),
  /** true면 원문이 더 길다(Map이 8,000자에서 자름) — "위키백과에서 전체 읽기"는 문서 최신판 `source_url`로. */
  truncated: z.boolean().default(false),
  attribution: codePointString(400),
  /** 문서 최신판 링크 — 잘린 본문의 "전체 읽기"에만 쓴다. */
  source_url: z.string().max(2048),
  /** 보여 주는 판 영구 링크(`?oldid=`) — 출처 링크는 이것으로 건다. */
  revision_url: z.string().max(2048),
  license_kind: z.string(),
  license_label: z.string().max(100),
  license_url: z.string().max(200),
});
export type IntroductionSupplement = z.infer<typeof IntroductionSupplementSchema>;

const INTRODUCTION_SUPPLEMENTS_MAX = 3;

/**
 * 보조 소개 목록 — **항목마다** 따로 검증해 어긋난 항목만 버린다(한 항목 때문에 목록 전체를 버리지 않는다 —
 * 서버·Map의 항목별 fail-closed와 같은 단위). 목록 자체가 배열이 아니거나 상한(3건)을 넘으면 계약 위반이라
 * 빈 목록, 필드가 없으면 빈 목록이다(종전 `.max(3).default([]).catch([])`와 같다).
 */
const IntroductionSupplementsSchema = z
  .array(z.unknown())
  .max(INTRODUCTION_SUPPLEMENTS_MAX)
  .default([])
  .catch([])
  .transform((items): IntroductionSupplement[] =>
    items.flatMap((item) => {
      const parsed = IntroductionSupplementSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    }),
  );

/** 요금 대상 — 표시용, 응답 파싱에는 쓰지 않음 — 응답은 문자열/정수로 받는다(아래 관용 규칙). */
export const FeeAudienceSchema = z.enum(['adult', 'youth', 'child']);
export type FeeAudience = z.infer<typeof FeeAudienceSchema>;
/** 무장애 분류 — 표시용, 응답 파싱에는 쓰지 않음 — 응답은 문자열/정수로 받는다(아래 관용 규칙). */
export const AccessibilityGroupSchema = z.enum(['physical', 'visual', 'hearing', 'infant_family']);
export type AccessibilityGroup = z.infer<typeof AccessibilityGroupSchema>;

/** 구조화 요금 1건 — 0원은 무료. */
export const VisitFeeSchema = z.object({
  audience: z.string(),
  amount_krw: z.number().int().min(0).max(10_000_000),
});
export type VisitFee = z.infer<typeof VisitFeeSchema>;

/** 무장애 안내 1항목 — label은 시설 한글 이름, text는 원천 문장 그대로. */
export const AccessibilityItemSchema = z.object({
  group: z.string(),
  facility: z.string().regex(/^[a-z_]{1,64}$/),
  label: z.string().max(2000),
  text: z.string().max(2000),
});
export type AccessibilityItem = z.infer<typeof AccessibilityItemSchema>;

const guideText = z.string().max(2000).nullable().default(null);

/** 칸 하나가 어긋나면 그 칸만 null(나머지 칸은 남는다). */
const lenientText = (max: number) => z.string().max(max).nullable().default(null).catch(null);
const lenientMeters = z.number().positive().max(100_000).nullable().default(null).catch(null);

/**
 * 해수욕장 안내(해양수산부 해수욕장정보, Map ADR-129 · PinVi ADR-085) — 이용 안내 원천이 `mof_beach`일 때만 온다.
 * 문장은 원천 그대로(텍스트로만 그린다). 폭·총연장 단위는 미터. 관련 사이트는 해수욕장 홈페이지가 아니라 원천이 단
 * 연결이고(화면이 http(s)만 한 번 더 거른다), 비상연락처는 보건지소 등의 원문이다(전화번호만 tel 링크).
 */
export const BeachGuideSchema = z.object({
  characteristics: lenientText(2000),
  width_m: lenientMeters,
  length_m: lenientMeters,
  related_site_name: lenientText(200),
  related_site_url: lenientText(2048),
  emergency_contact: lenientText(2000),
});
export type BeachGuide = z.infer<typeof BeachGuideSchema>;

/**
 * 이용 안내(Map visitor_info 투영) — 이용시간·휴무·주차·요금·무장애·반려동물 동반 여부 한 줄(pet_note). 문장은
 * 원천 문장 그대로의 평문이며 텍스트로만 그린다. 배지는 accessibility 비지 않음으로만 판단한다(반려동물 상세
 * pet_policy는 Map ADR-126 개정 2026-11-30으로 없어졌다). 해수욕장이면 `beach`가 붙는다.
 */
export const VisitGuideSchema = z.object({
  provider: z.string(),
  attribution: z.string().max(100),
  reference_date: z.string().nullable().default(null),
  /** false면 이용시간과 휴무가 장소 일부(휴양림의 야영장)만의 것이다. 상세에만 보이고 작은 카드와 여행 목록은 쓰지 않는다. */
  hours_apply: z.boolean().optional().catch(undefined),
  usage_hours: guideText,
  rest_days: guideText,
  parking: guideText,
  parking_fee: guideText,
  fees: z.preprocess(dropInvalidItems(VisitFeeSchema), z.array(VisitFeeSchema).max(3).default([])),
  fee_text: guideText,
  discount: guideText,
  reservation: guideText,
  inquiry: guideText,
  transport: guideText,
  facilities: guideText,
  capacity: guideText,
  accommodation_available: z.boolean().nullable().default(null),
  pet_note: guideText,
  accessibility: z.preprocess(
    dropInvalidItems(AccessibilityItemSchema),
    z.array(AccessibilityItemSchema).max(40).default([]),
  ),
  /** 해수욕장 안내(ADR-085). 이 필드가 없던 서버·어긋난 값이면 null — 이용 안내의 다른 줄은 남는다. */
  beach: BeachGuideSchema.nullable().optional().catch(null),
});
export type VisitGuide = z.infer<typeof VisitGuideSchema>;

/**
 * 원천이 밝힌 장소 영업 상태(고캠핑 "운영"·"휴장", ADR-085) — 표시용, 응답 파싱은 문자열로 받는다(관용 규칙).
 * 화면은 `temporarily_closed`일 때만 "현재 휴장" 배지를 붙인다.
 */
export const OperatingStatusSchema = z.enum(['operating', 'temporarily_closed']);
export type OperatingStatus = z.infer<typeof OperatingStatusSchema>;

// ── kor-travel-transport 조회 키(Map `transport_ref`, ADR-086) ─────────────────────────────────────
// 공항·역·항구 place에만 있다. 서버는 이 키로 transport service export(출도착·주차·역 시간표)를 부른다.
const transportText = z.string().min(1).max(400);
const optionalTransportText = transportText.nullable().optional().catch(null);

export const AirportTransportRefSchema = z.object({
  kind: z.literal('airport'),
  /**
   * Map 계약 그대로 `[A-Z0-9]{3}` — 숫자가 든 코드도 키로는 받는다. 실제로 부르는 것은 영문 3자뿐이다(서버 경로·
   * transport 경로가 `^[A-Za-z]{3}$`, 서버는 그 밖이면 `airport_insights_available=false`, 화면도 `TransportPlaceInsights`가 막는다).
   */
  iata_code: z.string().regex(/^[A-Z0-9]{3}$/),
  icao_code: z.string().nullable().optional().catch(null),
});
export type AirportTransportRef = z.infer<typeof AirportTransportRefSchema>;

export const RailStationLineRefSchema = z.object({
  identity_key: transportText,
  source: transportText,
  operator_name: optionalTransportText,
  line_name: optionalTransportText,
  station_number: optionalTransportText,
  operator_code: optionalTransportText,
  line_code: optionalTransportText,
  station_code: optionalTransportText,
  /** 서버 계산 — false(일반철도·KTX)면 그 노선의 시간표 칸을 그리지도 부르지도 않는다. */
  timetable_supported: z.boolean().default(false),
});
export type RailStationLineRef = z.infer<typeof RailStationLineRefSchema>;

export const RailStationTransportRefSchema = z.object({
  kind: z.literal('rail_station'),
  anchor_identity_key: transportText,
  lines: z.array(RailStationLineRefSchema).min(1).max(256),
});
export type RailStationTransportRef = z.infer<typeof RailStationTransportRefSchema>;

export const FerryPortTransportRefSchema = z.object({
  kind: z.literal('ferry_port'),
  port_key: transportText,
  source: transportText,
  port_id: transportText,
});

/**
 * 고속도로 휴게소(06040101) — 휴게소 상태 id(Map #1604, ADR-136). `state_feature_id`로 `/transport/rest-areas/{id}`를
 * 바로 부른다(이름 매칭 폴백 불필요). 아직 Map 계약 vendor 전이라 서버가 선택으로 싣는다.
 */
export const RestAreaTransportRefSchema = z.object({
  kind: z.literal('rest_area'),
  natural_key: transportText,
  state_feature_id: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9_-]+$/),
  std_rest_code: z
    .string()
    .regex(/^[0-9]{6}$/)
    .nullable()
    .optional(),
});
export type RestAreaTransportRef = z.infer<typeof RestAreaTransportRefSchema>;

/**
 * 주유소(06020000) — 주유소 상태 id(Map #1639). `state_feature_id`로 `/transport/fuel-stations/{id}`를 바로 불러
 * 교통 레이어 시트와 같은 유가 칸을 그린다(검색·PG 장소 카드로 연 주유소). `natural_key`는 OpiNet uni_id다. 아직 Map
 * 계약 vendor 전이라 서버가 선택으로 싣는다.
 */
export const FuelStationTransportRefSchema = z.object({
  kind: z.literal('fuel_station'),
  natural_key: transportText,
  state_feature_id: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9_-]+$/),
});
export type FuelStationTransportRef = z.infer<typeof FuelStationTransportRefSchema>;

export const TransportRefSchema = z.discriminatedUnion('kind', [
  AirportTransportRefSchema,
  RailStationTransportRefSchema,
  FerryPortTransportRefSchema,
  RestAreaTransportRefSchema,
  FuelStationTransportRefSchema,
]);
export type TransportRef = z.infer<typeof TransportRefSchema>;

// 장소 현지 시각의 조회 결과다. 클라이언트에서 영업일이나 마감 경계를 다시 계산하지 않는다.
const placeHoursSummary = z.object({
  as_of_ms: z.number().int().optional(),
  as_of: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/),
  status: z.enum(['open', 'closed', 'unknown']),
  text: z.string(),
  carry_until: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable(),
  week: z.array(z.string()),
  exceptions: z.array(z.string()),
  source_text: z.array(z.string()),
});

export const PlaceDetailCardSchema = z.object({
  facility_type: z.enum(['service_area', 'rest_area']).nullish().catch(null),
  parking_lot: z
    .object({
      capacity: z.number().int().nonnegative().nullable(),
      classification: z.string().nullable(),
      fee: z.string().nullable(),
    })
    .nullish()
    .catch(null),
  shelter: ShelterInfoSchema.nullish().catch(null),
  heritage_record: z.boolean().optional(),
  videos: z
    .array(
      z.object({
        video_id: z.string().regex(/^[a-zA-Z0-9_-]{11}$/),
        title: z.string().nullable(),
        channel: z.string().nullable(),
        starts: z.array(z.number().int().nonnegative()),
      }),
    )
    .optional(),
  ...detailCardBase,
  kind: z.literal('place'),
  phone: z.string().nullable().default(null),
  business_hours: z.string().nullable().default(null),
  hours_summary: placeHoursSummary.nullable().optional().catch(null),
  /** 영업 상태(ADR-085). 모르는 값·없는 필드는 그대로 받거나 null — 화면이 아는 값만 쓴다. */
  operating_status: z.string().max(64).nullable().optional().catch(null),
  /** 그 영업 상태의 기준일(YYYY-MM-DD — Map이 기록한 날, KST). 휴장 배지 곁에 "… 기준". */
  operating_status_as_of: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .catch(null),
  introduction: SourceIntroductionSchema.nullable().default(null).catch(null),
  visit_guide: VisitGuideSchema.nullable().default(null).catch(null),
  /** 숲·산 장소와 같은 곳의 다른 자료가 준 이용 안내(ADR-088). `visit_guide`에 없는 항목만 있고 출처가 저마다 다르다. */
  more_visit_guides: z
    .preprocess(dropInvalidItems(VisitGuideSchema), z.array(VisitGuideSchema).max(3).optional())
    .catch(undefined),
  /** 보조 소개(위키백과, ADR-082). 어긋난 항목만 빠지고 카드·다른 항목은 그대로다. */
  introduction_supplements: IntroductionSupplementsSchema,
  /** transport 조회 키(공항·역·항구). 모르는 kind·어긋난 값·없는 필드는 null — 카드는 그대로다. */
  transport_ref: TransportRefSchema.nullable().optional().catch(null),
  /**
   * 서버가 정한 원천 직결 상세 가능 여부(ADR-086). false·없는 필드(옛 서버)면 공항·역 칸을 그리지도 요청하지도
   * 않는다 — 꺼진 배포의 첫 화면은 예전 카드 그대로다.
   */
  airport_insights_available: z.boolean().optional().catch(undefined),
  station_timetable_available: z.boolean().optional().catch(undefined),
  ferry_timetable_available: z.boolean().optional().catch(undefined),
  /**
   * 고속도로 휴게소(Map `06040101`) — 서버가 Transport를 부를 수 있고(플래그 + service token) `transport_ref.kind="rest_area"`가
   * 있으면 true. 웹은 그때만 `/transport/rest-areas/{state_feature_id}`로 칸을 그린다. 키가 없으면 칸 없이 기본 카드다
   * (이름 매칭 폴백은 T-REST-AREA-REF ②로 걷었다).
   */
  rest_area_insights_available: z.boolean().optional().catch(undefined),
  /**
   * 주유소(Map `06020000`) — 휴게소와 같은 조건에 `transport_ref.kind="fuel_station"`이 있으면 true. 웹은 그때만
   * `/transport/fuel-stations/{state_feature_id}`로 유가 칸을 그린다. false·없는 필드(옛 서버)면 칸도 요청도 없다.
   */
  fuel_station_insights_available: z.boolean().optional().catch(undefined),
  /** 주유소 — 90일 넘게 유가 자료에 나오지 않았다. 폐업으로 확인된 것은 아니다. */
  operation_unconfirmed: z.boolean().optional().catch(undefined),
});
export const EventDetailCardSchema = z.object({
  ...detailCardBase,
  kind: z.literal('event'),
  start_date: z.string().nullable().default(null),
  end_date: z.string().nullable().default(null),
  venue: z.string().nullable().default(null),
  introduction: SourceIntroductionSchema.nullable().default(null).catch(null),
  visit_guide: VisitGuideSchema.nullable().default(null).catch(null),
});
export const NoticeDetailCardSchema = z.object({
  ...detailCardBase,
  kind: z.literal('notice'),
  body: z.string().nullable().default(null),
  start_date: z.string().nullable().default(null),
  end_date: z.string().nullable().default(null),
});
export const PriceItemSchema = z.object({
  name: z.string(),
  price: z.string().nullable().default(null),
});
export const PriceDetailCardSchema = z.object({
  ...detailCardBase,
  kind: z.literal('price'),
  unit: z.string().nullable().default(null),
  items: z.array(PriceItemSchema).default([]),
});
// weather/route/area는 리치 arm 없이 공통 필드만(generic fallback).
export const WeatherDetailCardSchema = z.object({ ...detailCardBase, kind: z.literal('weather') });
export const RouteDetailCardSchema = z.object({ ...detailCardBase, kind: z.literal('route') });
export const AreaDetailCardSchema = z.object({ ...detailCardBase, kind: z.literal('area') });

/** `GET /features/{id}/detail-card` — kind로 판별하는 discriminated union(ADR-056). */
export const FeatureDetailCardSchema = z.discriminatedUnion('kind', [
  PlaceDetailCardSchema,
  EventDetailCardSchema,
  NoticeDetailCardSchema,
  PriceDetailCardSchema,
  WeatherDetailCardSchema,
  RouteDetailCardSchema,
  AreaDetailCardSchema,
]);
export type FeatureDetailCard = z.infer<typeof FeatureDetailCardSchema>;

/** kor_travel_map 평탄 weather metric (forecast_style 태그). */
export const WeatherMetricSchema = z.object({
  metric_key: z.string(),
  metric_name: z.string().nullable().optional(),
  forecast_style: z.string(),
  timeline_bucket: z.string().nullable().optional(),
  provider: z.string().nullable().optional(),
  weather_domain: z.string().nullable().optional(),
  valid_at: Iso8601Schema.nullable().optional(),
  valid_from: Iso8601Schema.nullable().optional(),
  valid_until: Iso8601Schema.nullable().optional(),
  effective_at: Iso8601Schema.nullable().optional(),
  issued_at: Iso8601Schema.nullable().optional(),
  observed_at: Iso8601Schema.nullable().optional(),
  value_number: z.number().nullable().optional(),
  value_text: z.string().nullable().optional(),
  unit: z.string().nullable().optional(),
  severity: z.string().nullable().optional(),
});
export type WeatherMetric = z.infer<typeof WeatherMetricSchema>;

/** weather card — 평탄 metric 목록 + source_styles (kor_travel_map `WeatherCardData`). */
export const FeatureWeatherCardSchema = z.object({
  feature_id: FeatureIdSchema,
  asof: Iso8601Schema.nullable().optional(),
  latest_at: Iso8601Schema.nullable().optional(),
  is_stale: z.boolean(),
  source_styles: z.array(z.string()),
  metrics: z.array(WeatherMetricSchema),
  /** 기상특보 수집이 끊겼을 때만 있다. 이때 `metrics`에는 특보가 없다. */
  alert_check: AlertCheckSchema.nullish().catch(null),
});
export type FeatureWeatherCard = z.infer<typeof FeatureWeatherCardSchema>;

export const FeatureWeatherResolutionSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('found'), card: FeatureWeatherCardSchema }),
  z.object({ state: z.literal('no_data') }),
  z.object({ state: z.literal('retired') }),
  z.object({ state: z.literal('suppressed') }),
  z.object({ state: z.literal('missing') }),
  z.object({ state: z.literal('unavailable') }),
]);
export type FeatureWeatherResolution = z.infer<typeof FeatureWeatherResolutionSchema>;

/** 카테고리 카탈로그 1건 — 마커 범례 / 필터 칩 (kor_travel_map `CategorySummary` 투영). */
export const FeatureCategorySchema = z.object({
  code: z.string(),
  label: z.string(),
  parent_code: z.string().nullable().optional(),
  depth: z.number().int(),
  path: z.array(z.string()),
  maki_icon: z.string(),
  is_active: z.boolean(),
  sort_order: z.number().int(),
});
export type FeatureCategory = z.infer<typeof FeatureCategorySchema>;

/** Feature 요청 큐 등록 (Admin 검토 뒤 신규 장소는 Map 범용 요청 큐로 제출). */
export const FeatureRequestCategorySchema = z.string().min(1).max(80);

export const FeatureRequestTypeSchema = z.enum(['new_place', 'correction', 'closure']);
export type FeatureRequestType = z.infer<typeof FeatureRequestTypeSchema>;

/** 사용자가 제안 가능한 kind는 장소/이벤트뿐(나머지는 운영 데이터). */
export const FeatureSuggestionKindSchema = z.enum(['place', 'event']);
export type FeatureSuggestionKind = z.infer<typeof FeatureSuggestionKindSchema>;

export const ExternalRefProviderSchema = z.enum(['kakao', 'naver']);
export type ExternalRefProvider = z.infer<typeof ExternalRefProviderSchema>;

/** 외부 provider opaque 참조(ADR-054 §7) — 식별자/딥링크만, provider 콘텐츠는 저장 안 함. */
export const ExternalRefSchema = z.object({
  provider: ExternalRefProviderSchema,
  external_id: z.string().min(1).max(200),
  deep_link_url: z.string().max(2000).nullable().optional(),
});
export type ExternalRef = z.infer<typeof ExternalRefSchema>;

/** 제안/POI 출처 태그. */
export const FeatureRequestSourceSchema = z.enum(['user', 'kakao', 'naver']);
export type FeatureRequestSource = z.infer<typeof FeatureRequestSourceSchema>;

export const FeatureRequestCreateSchema = z
  .object({
    type: FeatureRequestTypeSchema.optional().default('new_place'),
    kind: FeatureSuggestionKindSchema,
    title: z.string().min(1).max(200),
    coord: CoordSchema,
    categories: z.array(FeatureRequestCategorySchema).max(10).optional().default([]),
    note: z.string().max(2000).nullable().optional(),
    // correction/closure(기존 feature 참조) 시 필수, new_place 시 금지.
    target_feature_id: z.string().min(1).max(200).nullable().optional(),
    // ADR-054: Kakao/Naver pick에서 온 제안이면 source + external_ref(전역 dedup 키).
    source: FeatureRequestSourceSchema.optional().default('user'),
    external_ref: ExternalRefSchema.nullable().optional(),
    // 좌표 출처(T-329). 기본은 지도에서 고른 지점 — 이 다이얼로그의 실사용 흐름이 그렇다.
    // (`source`는 provider 출처라 이름이 겹치지 않게 `coord_source`로 둔다.)
    coord_source: CoordSourceSchema.optional().default('map_pick'),
  })
  .refine((v) => v.type === 'new_place' || v.target_feature_id != null, {
    message: 'correction/closure 제안은 target_feature_id가 필요합니다.',
    path: ['target_feature_id'],
  })
  .refine((v) => v.type !== 'new_place' || v.target_feature_id == null, {
    message: 'new_place 제안은 target_feature_id를 가질 수 없습니다.',
    path: ['target_feature_id'],
  })
  .refine((v) => v.type !== 'new_place' || v.coord.lat <= 39.5, {
    message: 'new_place 제안 좌표의 lat은 39.5 이하여야 합니다.',
    path: ['coord', 'lat'],
  })
  .refine((v) => v.external_ref == null || v.type === 'new_place', {
    message: '외부 참조(external_ref) 제안은 new_place만 가능합니다.',
    path: ['external_ref'],
  })
  .refine((v) => v.external_ref == null || v.source === v.external_ref.provider, {
    message: 'source는 external_ref.provider와 일치해야 합니다.',
    path: ['source'],
  });
export type FeatureRequestCreate = z.infer<typeof FeatureRequestCreateSchema>;

export const FeatureRequestStatusSchema = z.enum([
  'pending',
  'approved',
  'rejected',
  'added',
  'duplicate',
]);
export type FeatureRequestStatus = z.infer<typeof FeatureRequestStatusSchema>;

export const FeatureRequestResponseSchema = z.object({
  request_id: z.string().uuid(),
  status: FeatureRequestStatusSchema,
  type: FeatureRequestTypeSchema,
  kind: FeatureKindSchema,
  title: z.string().min(1).max(200),
  coord: CoordSchema,
  categories: z.array(FeatureRequestCategorySchema).max(10),
  note: z.string().nullable().optional(),
  target_feature_id: z.string().nullable().optional(),
  source: z.string().default('user'),
  external_ref: ExternalRefSchema.nullable().default(null),
  created_at: Iso8601Schema,
  resolved_at: Iso8601Schema.nullable().optional(),
});
export type FeatureRequestResponse = z.infer<typeof FeatureRequestResponseSchema>;
