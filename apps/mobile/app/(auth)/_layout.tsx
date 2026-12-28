import { weatherLink } from '../../lib/travelAlerts';
import { Redirect, Stack, useGlobalSearchParams } from 'expo-router';
import { Loading } from '../../components/ui';
import { invitePath } from '../../lib/invites';
import { useAuth } from '../../lib/auth';

/**
 * 비인증 그룹(로그인/회원가입/이메일 인증). 이미 인증된 사용자는 초대 또는 홈으로 보낸다.
 * 웹 `apps/web/app/(auth)/*` route group 대응 — 단, 프로필/계정 화면은 모바일에서
 * 인증 그룹 `(app)/profile`로 둔다(클라이언트 가드 경계, expo-implementation-plan §7).
 */
export default function AuthLayout() {
  const { status, pendingInvite } = useAuth();
  const { weatherPath, date } = useGlobalSearchParams();

  if (status === 'loading') return <Loading />;
  if (status === 'authenticated') {
    // 이메일 인증 이후에도 pending_profile이 유지될 수 있다. 추가 입력은 프로필에서 제공한다.
    return (
      <Redirect
        href={pendingInvite ? invitePath(pendingInvite) : (weatherLink(weatherPath, date) ?? '/')}
      />
    );
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
