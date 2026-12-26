import type { ExternalEnrichment } from '@pinvi/schemas';

/*
 * 화면이 붙이는 출처 문구 중 컴포넌트 안에 있던 것 — 데이터 출처 고지 대조 시험(`tests/dataSourcesCoverage.test.ts`)이
 * 읽을 수 있게 여기 둔다. 문구를 바꾸거나 더하면 고지(docs/legal/data-sources.md ↔ lib/legalDataSources.ts) 3절 표기
 * 방법도 고친다.
 */

/** 외부 보강(카카오·네이버) 출처 표시 — 가시적 출처 필수(ADR-054 M19). */
export const EXTERNAL_PROVIDER_LABEL: Record<ExternalEnrichment['provider'], string> = {
  kakao: '카카오',
  naver: '네이버 검색',
};

/** transport `collectionSourceLabel`의 주유소·유가 문구 + 원천 기관(주유소 상세 "데이터 출처"). */
export const FUEL_SOURCE = '전국 주유소·유가 정보 · 한국석유공사 오피넷';
/** 휴게소 주유소 상세 "데이터 출처". */
export const REST_AREA_FUEL_SOURCE = '고속도로 휴게소 유가 정보 · 한국도로공사';
/** 교통 상세 아래 출처 줄. */
export const TRANSPORT_SOURCE_LINE =
  '출처: 한국석유공사·한국도로공사·한국공항공사(kor-travel-transport 경유)';

/** 교통 상세가 붙이는 출처 문구 전부. */
export const TRANSPORT_ATTRIBUTION_LINES = [
  FUEL_SOURCE,
  REST_AREA_FUEL_SOURCE,
  TRANSPORT_SOURCE_LINE,
] as const;
