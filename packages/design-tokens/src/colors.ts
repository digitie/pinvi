/**
 * 디자인 토큰 — Airbnb 톤 reference (저장소 루트 DESIGN.md + airbnb-marker-palette.html 기준).
 * `docs/architecture/frontend.md` §3.2 / `docs/architecture/map-marker-design.md` mirror.
 */

import markerPalette from './marker-palette.json';

export const colors = {
  // 브랜드 / accent
  primary: '#ff385c', // Rausch — 브랜드 accent: 아이콘·워드마크·포커스 링·≥24px 텍스트(white 위 3.5:1)
  'primary-active': '#e00b41',
  'primary-disabled': '#ffd1da',
  // 채운(filled) CTA 배경 — white 라벨 4.9:1(AA). Rausch #ff385c 위 white 14~16px는 3.5:1로 미달이라
  // 본문 크기 CTA는 이 토큰을 쓴다(DESIGN.md "Hallmark 잠금 시스템" 대비 결정).
  cta: '#e00b41',
  'cta-hover': '#c8093a', // hover/pressed — 5.9:1
  focus: '#ff385c', // focus-visible outline — UI 컴포넌트 대비 3:1 충족
  luxe: '#460479',
  plus: '#92174d',

  // 표면
  canvas: '#ffffff',
  'surface-soft': '#f7f7f7',
  'surface-strong': '#f2f2f2',

  // 헤어라인 / 보더
  hairline: '#dddddd',
  'hairline-soft': '#ebebeb',
  'border-strong': '#c1c1c1',

  // 텍스트
  ink: '#222222',
  body: '#3f3f3f',
  muted: '#6a6a6a',
  'muted-soft': '#929292',
  'star-rating': '#222222',
  'on-primary': '#ffffff',

  // 시맨틱
  'error-text': '#c13515',
  'error-text-hover': '#b32505',
  'error-bg': '#fdecea',
  'success-text': '#1b873f',
  'success-bg': '#e6f4ea',
  'warning-text': '#8a5300', // 주의(오래된 값 등) — warning-bg 위 5.76:1, 흰 배경 6.33:1
  'warning-bg': '#fdf3e3',
  'legal-link': '#428bff',

  // 첫 화면·로그인의 지도 색 — P-16을 흰색에 섞은 값(15%·45%), far는 sea와 surface-soft의 중간
  'map-sea': '#d9f0fb',
  'map-far': '#e7f3f9',
  'map-water': '#8ed2f3',

  // 스크림
  scrim: '#000000',
} as const;

/**
 * 웹과 모바일에서 같은 공용 색표를 사용한다. 색표를 바꿀 때는 저장소 루트에서
 * node apps/web/scripts/generate-marker-palette.mjs 실행 후 테마를 다시 생성한다.
 */
export type MarkerColorKey = keyof typeof markerPalette;
export type MarkerColor = Readonly<(typeof markerPalette)[MarkerColorKey]>;
export const MARKER_PALETTE: Readonly<Record<MarkerColorKey, MarkerColor>> = markerPalette;
