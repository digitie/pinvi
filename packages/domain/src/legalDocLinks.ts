/**
 * 법무 문서 링크 목록 — 본문 없이 slug·짧은 라벨만. 로그인한 앱의 설정 화면(클라이언트 컴포넌트)이 문서 본문
 * 묶음(`lib/legalDocs.ts`)을 브라우저로 끌어오지 않고 링크를 걸 수 있게 따로 둔다. 공개 colophon 라벨
 * (`LEGAL_DOC_TITLES`)도 이 목록에서 만든다. slug·순서는 `LEGAL_DOCS`와 같아야 한다(tests/legalDocsSync.test.ts).
 */
export const LEGAL_DOC_LINKS = [
  { slug: 'terms-of-service', label: '이용약관' },
  { slug: 'privacy-policy', label: '개인정보 처리방침' },
  { slug: 'lbs-terms', label: '위치기반서비스 이용약관' },
  { slug: 'location-consent', label: '개인위치정보 수집·이용' },
  { slug: 'data-sources', label: '데이터 출처·라이선스' },
] as const;

export function legalDocHref(slug: string): string {
  return `/legal/${slug}`;
}
