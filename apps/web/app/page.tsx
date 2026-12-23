import { LandingHero } from '@/components/landing/LandingHero';
import {
  LandingEnd,
  LandingList,
  LandingPlan,
  LandingWays,
} from '@/components/landing/LandingSections';
import { LandingSessionActions } from '@/components/app/LandingSessionActions';
import { PublicColophon, PublicMasthead } from '@/components/app/PublicChrome';
import { festivalFeed, kstDate } from '@/lib/landing/feed';
import { landingView } from '@/lib/landing/view';

/* Hallmark · genre: modern-minimal · macrostructure: Map / Diagram(지도가 첫 화면) · design-system: DESIGN.md · designed-as-app
 * cta: 채운 primary는 hero 1개(masthead·하단 마무리는 secondary/ghost) · nav: N1 · footer: Ft2
 * enrichment: Tier-B SVG 전국 지도와 길 모양(토큰 색만) + 이용 조건을 확인한 사진 1장
 */

// '지금 열려요'와 날짜가 오늘 기준이라 요청마다 그린다. 축제 목록은 서버가 기억하고, 그리는 동안 기다리지 않는다.
export const dynamic = 'force-dynamic';

export default function HomePage() {
  const now = Date.now();
  const view = landingView(festivalFeed.read(now), kstDate(now));
  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      {/* 로그인 사용자에게는 로그인·시작하기 대신 '내 홈'(/home)을 보인다. */}
      <PublicMasthead actions={<LandingSessionActions />} />
      <main id="main" tabIndex={-1} className="flex-1">
        <LandingHero kind={view.kind} placed={view.placed} provinces={view.provinces} />
        <LandingList kind={view.kind} columns={view.columns} range={view.range} />
        <LandingPlan />
        <LandingWays />
        <LandingEnd />
      </main>
      <PublicColophon />
    </div>
  );
}
