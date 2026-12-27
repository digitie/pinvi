'use client';

import { useEffect, useState } from 'react';
import { authApi } from '@pinvi/api-client';
import { sharedApiClient } from '@/lib/api';
import { useParams } from 'next/navigation';
import { PublicColophon, PublicMasthead } from '@/components/app/PublicChrome';
import { ButtonLink } from '@/components/ui/Button';
import { SharedTripView, type SharedViewer } from '@/components/trips/SharedTripView';
import { sharedLoginHref } from '@/lib/loginReturnTo';
import { stashSharedToken } from '@/lib/sharedTokenStash';

// 확인 중에는 로그인 안내를 보이지 않는다. 다른 탭에서 로그인·로그아웃한 뒤 돌아오면 다시 확인한다.
function useSharedViewer() {
  const [viewer, setViewer] = useState<SharedViewer>();
  useEffect(() => {
    let revision = 0;
    const check = async () => {
      const current = ++revision;
      try {
        const me = await authApi(sharedApiClient).me();
        if (current === revision) {
          setViewer({ viewerId: me.user_id, draftOwnerId: me.user_id, authRevision: current });
        }
      } catch {
        if (current !== revision) return;
        // 인증되지 않은 동안에는 초안의 소유자만 기억하고 입력을 숨긴다.
        setViewer((previous) => ({
          viewerId: null,
          draftOwnerId: previous?.draftOwnerId,
          authRevision: previous?.authRevision ?? 0,
        }));
      }
    };
    void check();
    window.addEventListener('focus', check);
    return () => {
      revision++;
      window.removeEventListener('focus', check);
    };
  }, []);
  return viewer;
}

/* Hallmark · genre: modern-minimal · macrostructure: Long Document(읽기 전용 콘텐츠) · design-system: DESIGN.md · designed-as-app
 * nav: N1(워드마크 + 로그인/시작하기) · footer: Ft2 — 익명 방문자의 첫 접점이라 공개 chrome을 붙인다.
 */
export default function SharedTripPage() {
  const params = useParams<{ tripId: string; token: string }>();
  const viewer = useSharedViewer();
  const viewerId = viewer?.viewerId;
  // 로그인 복귀 경로에는 토큰을 싣지 않는다(#671) — 같은 탭이 로그인 뒤 `/shared/{tripId}`에서 되찾는다.
  useEffect(() => stashSharedToken(params.tripId, params.token), [params.tripId, params.token]);
  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <PublicMasthead
        actions={
          viewerId ? (
            <ButtonLink href="/home" variant="secondary">
              내 홈
            </ButtonLink>
          ) : viewerId === null ? (
            <>
              <ButtonLink
                href={sharedLoginHref(params.tripId)}
                prefetch={false}
                variant="ghost"
                target={viewer?.draftOwnerId ? '_blank' : undefined}
                rel="noopener noreferrer"
              >
                로그인
              </ButtonLink>
              <ButtonLink href="/signup" variant="secondary">
                시작하기
              </ButtonLink>
            </>
          ) : null
        }
      />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <SharedTripView tripId={params.tripId} token={params.token} viewer={viewer} />
      </main>
      <PublicColophon />
    </div>
  );
}
