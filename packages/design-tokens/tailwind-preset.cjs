/**
 * Tailwind preset — `apps/web/tailwind.config.ts`가 import.
 * 모바일 NativeWind5는 이 preset에서 생성한 theme.css를 사용한다.
 */

const markerPalette = require('./src/marker-palette.json');

/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        // 브랜드
        primary: {
          DEFAULT: '#ff385c',
          active: '#e00b41',
          disabled: '#ffd1da',
        },
        // 채운 CTA 배경(white 라벨 4.9:1) — 본문 크기 CTA는 primary 대신 이것(DESIGN.md 잠금 시스템).
        cta: {
          DEFAULT: '#e00b41',
          hover: '#c8093a',
        },
        focus: '#ff385c',
        luxe: '#460479',
        plus: '#92174d',
        // 표면
        canvas: '#ffffff',
        'surface-soft': '#f7f7f7',
        'surface-strong': '#f2f2f2',
        // 보더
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
        // 주의(오래된 값 등). admin-warning과 같은 값 — tint 위 5.76:1, 흰 배경 6.33:1.
        'warning-text': '#8a5300',
        'warning-bg': '#fdf3e3',
        'legal-link': '#428bff',
        // 비치는 색. `bg-x/50` 대신 이름으로 쓴다(공용 규칙 P5). 값은 위 색에 투명도만 더한 것이다.
        scrim: { DEFAULT: '#000000', modal: 'rgb(0 0 0 / 0.5)', sheet: 'rgb(0 0 0 / 0.3)' },
        'canvas-veil': { DEFAULT: 'rgb(255 255 255 / 0.95)', soft: 'rgb(255 255 255 / 0.9)' },
        'primary-tint': { DEFAULT: 'rgb(255 56 92 / 0.1)', soft: 'rgb(255 56 92 / 0.05)' },
        'ink-ring': 'rgb(34 34 34 / 0.2)',
        // 고른 값(해·달 화면의 시각). 앱의 pv-selected와 같은 값이다.
        picked: '#ffd9df',
        'on-picked': '#5c0018',
        // 장소 검색 결과의 출처 배지 = marker p-03 20%, p-05 15%.
        'source-kakao': 'rgb(253 216 53 / 0.2)',
        'source-naver': 'rgb(67 160 71 / 0.15)',
        // 사진 위 글자를 받치는 그늘.
        'photo-shade': { DEFAULT: 'rgb(0 0 0 / 0.9)', mid: 'rgb(0 0 0 / 0.4)' },
        // 첫 화면·로그인의 지도 색. 새 색이 아니라 marker p-16을 흰색에 섞은 값(15%·45%)이고, far는 sea와 surface-soft의 중간이다.
        'map-sea': '#d9f0fb',
        'map-far': '#e7f3f9',
        'map-water': '#8ed2f3',
        marker: Object.fromEntries(
          Object.entries(markerPalette).map(([code, { hex }]) => [code.toLowerCase(), hex]),
        ),
      },
      fontFamily: {
        sans: [
          '"Pretendard Variable"',
          'Pretendard',
          '"Apple SD Gothic Neo"',
          'system-ui',
          '-apple-system',
          'Roboto',
          'sans-serif',
        ],
        // 로드하지 않는 웹폰트 이름을 1순위에 두지 않는다 — 시스템 mono 스택(DESIGN.md Typography).
        mono: ['ui-monospace', '"SF Mono"', 'Menlo', 'Consolas', 'monospace'],
      },
      borderRadius: {
        sm: '8px',
        md: '14px',
        lg: '20px',
        xl: '32px',
        // 20px 체크박스와 지도 가격 칩.
        checkbox: '4px',
        // 로그인 소개 사진. 넓은 화면은 wide.
        photo: '16px',
        'photo-wide': '24px',
      },
      // 그림자 티어는 둘뿐(≤8% opacity, DESIGN.md/StyleSeed): card(hover 카드·드롭다운) / overlay(모달·시트).
      boxShadow: {
        card: '0 0 0 1px rgba(0,0,0,0.02), 0 2px 6px rgba(0,0,0,0.04), 0 4px 8px rgba(0,0,0,0.08)',
        overlay: '0 0 0 1px rgba(0,0,0,0.02), 0 8px 24px rgba(0,0,0,0.08)',
        // 지도 가격 마커 전용(DESIGN.md의 마커 예외).
        'marker-chip': '0 1px 3px rgb(0 0 0 / 0.3)',
        'marker-label': '0 1px 4px rgb(0 0 0 / 0.24)',
      },
      // 이름 있는 z-index 5단 — 임의 숫자(z-[70]) 대신.
      zIndex: {
        nav: '30',
        panel: '40',
        overlay: '50',
        modal: '60',
        toast: '70',
      },
      spacing: {
        section: '64px',
      },
      minHeight: {
        touch: '44px',
      },
      minWidth: {
        touch: '44px',
      },
      transitionDuration: {
        fast: '100ms',
        normal: '200ms',
        moderate: '300ms',
      },
      // overshoot(spring)는 UI 상태 전환에 쓰지 않는다 — Hallmark 잠금 시스템(DESIGN.md).
      transitionTimingFunction: {
        pinvi: 'cubic-bezier(0.2, 0, 0, 1)',
      },
    },
  },
};
