import { lazy, Suspense } from 'react';
import { Redirect, Stack } from 'expo-router';
import { Loading } from '../../components/ui';
import { invitePath } from '../../lib/invites';
import { useAuth } from '../../lib/auth';

const ProfileCompleteScreen = lazy(() => import('./profile-complete'));

/**
 * 비인증 그룹(로그인/회원가입/이메일 인증). 이미 인증된 사용자는 초대 또는 홈으로 보낸다.
 * 웹 `apps/web/app/(auth)/*` route group 대응 — 단, 프로필/계정 화면은 모바일에서
 * 인증 그룹 `(app)/profile`로 둔다(클라이언트 가드 경계, expo-implementation-plan §7).
 */
export default function AuthLayout() {
  const { status, pendingInvite, user } = useAuth();

  if (status === 'loading') return <Loading />;
  if (status === 'authenticated') {
    if (user?.status === 'pending_profile')
      return (
        <Suspense fallback={<Loading />}>
          <ProfileCompleteScreen />
        </Suspense>
      );
    return <Redirect href={pendingInvite ? invitePath(pendingInvite) : '/'} />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
