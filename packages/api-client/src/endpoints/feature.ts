import {
  FeatureCategorySchema,
  FeatureDetailCardSchema,
  FeatureDetailSchema,
  FeatureRequestCreateSchema,
  FeatureRequestResponseSchema,
  FeatureSafetySchema,
  FeatureSummarySchema,
  FeatureWeatherCardSchema,
  FeaturesInBoundsResponseSchema,
  HeritageZonesSchema,
  LandslideNoticeResponseSchema,
} from '@pinvi/schemas';
import { z } from 'zod';
import type { ApiClient } from '../client';
import type { FeatureKind, FeatureRequestCreate } from '@pinvi/schemas';
import { setViewport } from '../viewport';

/** `docs/api/features.md` — Sprint 4 (v0.1.0 게이트). */
export const featureApi = (client: ApiClient) => ({
  /**
   * viewport 내 feature + cluster 응답. zoom별 라이브러리 측 클러스터링.
   * bbox format: `min_lon,min_lat,max_lon,max_lat`.
   */
  inBounds: (
    params: {
      bbox: string;
      zoom: number;
      kinds?: FeatureKind[];
      /**
       * 장소(place) 분류 그룹(8자리 분류 코드 — 그 하위 분류 전체). `kinds`와 **OR**로 합친다. 반복 파라미터
       * `category_groups=a&category_groups=b`로 보낸다. 옛 단일 `category`는 서버가 422 `PARAMETER_REMOVED`로 막는다.
       */
      categoryGroups?: readonly string[];
      /** 결과와 묶음 개수에서 뺄 장소 분류(`exclude_category_groups`). */
      excludeCategoryGroups?: readonly string[];
      /** 묶음으로 세지 않고 `items`로 하나씩 받을 장소 분류(`unclustered_category_groups`). */
      unclusteredCategoryGroups?: readonly string[];
      recommendations?: readonly string[];
      /** 숲·산 묶음(`FOREST_GROUPS`의 id). `kinds`·`categoryGroups`와 OR로 합친다. */
      forestGroups?: readonly string[];
      clusterUnit?: string;
      limit?: number;
      includeGeometry?: boolean;
    },
    // viewport pan은 빠르게 superseded되므로 호출부가 AbortSignal을 넘겨 직전 요청을
    // 취소할 수 있다. signal은 client.fetch가 upstream fetch로 그대로 전달한다.
    opts?: { signal?: AbortSignal },
  ) => {
    const qs = new URLSearchParams();
    setViewport(qs, params.bbox);
    qs.set('zoom', String(params.zoom));
    if (params.includeGeometry) qs.set('include_geometry', 'true');
    if (params.kinds) for (const k of params.kinds) qs.append('kinds', k);
    for (const id of params.recommendations ?? []) qs.append('recommendations', id);
    for (const id of params.forestGroups ?? []) qs.append('forest_groups', id);
    if (params.categoryGroups)
      for (const g of params.categoryGroups) qs.append('category_groups', g);
    for (const g of params.excludeCategoryGroups ?? []) qs.append('exclude_category_groups', g);
    for (const g of params.unclusteredCategoryGroups ?? [])
      qs.append('unclustered_category_groups', g);
    if (params.clusterUnit) qs.set('cluster_unit', params.clusterUnit);
    if (params.limit) qs.set('limit', String(params.limit));
    return client.request(`/features/in-bounds?${qs.toString()}`, {
      method: 'GET',
      schema: FeaturesInBoundsResponseSchema,
      signal: opts?.signal,
    });
  },

  /**
   * 반경 검색 (distance_m 포함). 좌표는 **언제나 사용자 자신의 위치**로 취급되므로 서버가
   * 위치 동의를 요구한다 — 없으면 403 `LOCATION_CONSENT_REQUIRED`이고, 호출부는
   * `isLocationConsentRequired`로 판별해 동의 재요청으로 연결해야 한다(T-334).
   */
  nearby: (
    params: {
      lat: number;
      lon: number;
      radius_m: number;
      kinds?: FeatureKind[];
      category?: string;
      limit?: number;
    },
    opts?: { signal?: AbortSignal },
  ) => {
    const qs = new URLSearchParams();
    qs.set('lat', String(params.lat));
    qs.set('lon', String(params.lon));
    qs.set('radius_m', String(params.radius_m));
    if (params.kinds) for (const k of params.kinds) qs.append('kinds', k);
    if (params.category) qs.set('category', params.category);
    if (params.limit) qs.set('limit', String(params.limit));
    return client.request(`/features/nearby?${qs.toString()}`, {
      method: 'GET',
      schema: z.array(FeatureSummarySchema),
      signal: opts?.signal,
    });
  },

  // NOTE: 자유 텍스트 feature 검색은 통합 `GET /search`(geoApi.searchPlaces, ADR-054)로 이전됐다.
  // `/features/search`는 삭제됐고 feature는 통합 검색의 source=feature 행으로 나온다.

  /** feature 1건 상세(raw/debug passthrough). 사용자 표시는 detailCard를 쓴다(ADR-056). */
  get: (featureId: string, opts?: { signal?: AbortSignal }) =>
    client.request(`/features/${featureId}`, {
      method: 'GET',
      schema: FeatureDetailSchema,
      signal: opts?.signal,
    }),

  /**
   * 사용자 상세 읽기 — kind별 투영 detail-card. `providers`(kakao/naver)로 옵트인 외부
   * enrichment(display-only, ADR-056). 미지정이 기본(내부만).
   */
  detailCard: (
    featureId: string,
    params: { providers?: Array<'kakao' | 'naver'> } = {},
    opts?: { signal?: AbortSignal },
  ) => {
    const qs = new URLSearchParams();
    if (params.providers && params.providers.length > 0) {
      qs.set('providers', params.providers.join(','));
    }
    return client.request(`/features/${featureId}/detail-card${qs.toString() ? `?${qs}` : ''}`, {
      method: 'GET',
      schema: FeatureDetailCardSchema,
      signal: opts?.signal,
    });
  },

  /**
   * KMA 시간축 weather card. 선택이 바뀌면 호출부가 signal로 직전 요청을 취소한다 — 느린
   * 날씨 응답이 브라우저 연결 슬롯을 붙잡아 다른 요청을 줄 세우지 않게(2026-11-02 prod 점검).
   */
  weather: (
    featureId: string,
    params: { asof?: string | null; coord?: { lat: number; lon: number } | null } = {},
    opts?: { signal?: AbortSignal },
  ) => {
    const qs = new URLSearchParams();
    if (params.coord) {
      qs.set('lat', String(params.coord.lat));
      qs.set('lon', String(params.coord.lon));
    }
    if (params.asof) qs.set('asof', params.asof);
    return client.request(`/features/${featureId}/weather${qs.toString() ? `?${qs}` : ''}`, {
      method: 'GET',
      schema: FeatureWeatherCardSchema,
      signal: opts?.signal,
    });
  },

  /** 이 장소의 시군구에 발효 중인 산사태 예보. 상세 카드의 `landslide_notice_available`이 true일 때만 부른다. */
  landslideNotice: (featureId: string, opts?: { signal?: AbortSignal }) =>
    client.request(`/features/${featureId}/landslide-notice`, {
      method: 'GET',
      schema: LandslideNoticeResponseSchema,
      signal: opts?.signal,
    }),

  /** "출발 전 확인". 상세 카드의 `safety_available`이 true일 때만 부른다. */
  safety: (featureId: string, opts?: { signal?: AbortSignal }) =>
    client.request(`/features/${featureId}/safety`, {
      method: 'GET',
      schema: FeatureSafetySchema,
      signal: opts?.signal,
    }),

  /** 국가유산 지정·보호구역의 선. 상세 카드의 `heritage_zones_available`이 true일 때만 부른다. */
  heritageZones: (featureId: string, opts?: { signal?: AbortSignal }) =>
    client.request(`/features/${featureId}/heritage-zones`, {
      method: 'GET',
      schema: HeritageZonesSchema,
      signal: opts?.signal,
    }),

  /** 카테고리 카탈로그 (마커 범례 / 필터 칩). 저빈도 → 긴 staleTime 권장. */
  categories: (params: { activeOnly?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.activeOnly === false) qs.set('active_only', 'false');
    const path = `/features/categories${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, { method: 'GET', schema: z.array(FeatureCategorySchema) });
  },

  /** feature 요청 큐 등록 (Sprint 6 Admin 검토). */
  request: (body: FeatureRequestCreate, opts?: { signal?: AbortSignal }) =>
    client.request('/features/requests', {
      method: 'POST',
      body: JSON.stringify(FeatureRequestCreateSchema.parse(body)),
      schema: FeatureRequestResponseSchema,
      signal: opts?.signal,
    }),

  /** feature 요청 큐 상세. */
  getRequest: (requestId: string) =>
    client.request(`/features/requests/${requestId}`, {
      method: 'GET',
      schema: FeatureRequestResponseSchema,
    }),
});
