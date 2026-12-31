'use client';

import { useMediaQuery } from '@kor-travel/ui/use-media-query';
import { usePathname } from 'next/navigation';
import { LoginDiscovery } from '@/components/app/LoginDiscovery';
import type { ReactNode } from 'react';
import { PublicColophon, PublicMasthead } from '@/components/app/PublicChrome';

/* Hallmark · genre: modern-minimal · macrostructure: Workbench(폼 표면) · design-system: DESIGN.md · designed-as-app
 * nav: N1(워드마크만 — 폼 자체가 로그인/가입 CTA) · footer: Ft2 · enrichment: none
 * removed: 회색 좌패널의 스캐폴딩 문구("v1.0 출시 전 — Sprint 1 scaffolding"), h2>h1 순서 역전
 */
/**
 * 본문 바탕은 첫 화면 지도의 바다색이다(DESIGN.md '지도 바탕색'). 그 위에서 대비가 모자란 역할 토큰만 여기서 다시 묶는다 —
 * 머리말·꼬리말은 흰색 그대로다.
 */
const ON_MAP_SEA =
  '[--color-focus:var(--color-ink)] [--color-primary:var(--color-cta)] [--color-hairline:var(--color-map-water)] ' +
  '[--color-border-strong:var(--color-muted)] [--color-surface-soft:var(--color-map-far)] ' +
  '[--color-legal-link:var(--color-ink)] [--input-border:var(--color-muted)] [--secondary-bg:var(--color-canvas)]';

const FACTS = [
  '국내 지도·장소 검색으로 일자별 계획',
  '메모·예산·첨부와 날씨·공휴일 기록',
  '읽기 전용 링크와 동행자 초대로 공유',
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  const login = usePathname() === '/login';
  // 좁은 화면에서는 로그인 칸이 먼저 보인다. DOM 순서도 같이 바꿔 초점과 낭독 순서를 보이는 순서에 맞춘다.
  // 소식의 `order-last`는 첫 화면(서버 HTML)에서 자리가 바뀌어 보이지 않게 남긴다.
  const formFirst = useMediaQuery('(max-width: 767.98px)');
  const discovery = login && <LoginDiscovery key="discovery" />;
  return (
    <div className="flex min-h-dvh flex-col bg-map-sea text-ink">
      <PublicMasthead />
      <div
        className={
          ON_MAP_SEA +
          ' mx-auto grid w-full max-w-6xl flex-1 px-6 md:grid-cols-12 md:gap-x-[min(3rem,6.25vw)] md:py-16 ' +
          (login ? 'items-center gap-6 py-6 md:gap-y-12' : 'gap-12 py-10')
        }
      >
        {/* 좌: flat 문장 패널(카드·회색 ground 없음). 폼 h1이 페이지 제목이므로 여기는 p. */}
        {!login && (
          <aside className="hidden md:col-span-5 md:block md:pt-2">
            <p className="max-w-[16ch] text-3xl font-bold leading-snug tracking-tight">
              한국 여행을 한 화면에서 계획하고, 기록하고, 나눠요.
            </p>
            <ul className="mt-8 max-w-[34ch] space-y-3 pl-0 text-base text-body">
              {FACTS.map((fact) => (
                <li key={fact} className="flex gap-3">
                  <span
                    className="mt-2.5 size-1.5 shrink-0 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                  <span>{fact}</span>
                </li>
              ))}
            </ul>
          </aside>
        )}
        {!formFirst && discovery}
        <main key="main" id="main" tabIndex={-1} className="min-w-0 md:col-span-6 md:col-start-7">
          <div className="mx-auto w-full max-w-sm">{children}</div>
        </main>
        {formFirst && discovery}
      </div>
      <PublicColophon />
    </div>
  );
}
