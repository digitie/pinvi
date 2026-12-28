import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import type { AuthUser } from '@pinvi/schemas';
import { useAuth } from '../../lib/auth';
import { AccountCompletion } from '../../components/AccountCompletion';
import { AccountConnections } from '../../components/AccountConnections';
import { AccountPassword } from '../../components/AccountPassword';
import { AccountPhoto } from '../../components/AccountPhoto';
import {
  Badge,
  Body,
  Button,
  Muted,
  ErrorBanner,
  Heading,
  Screen,
  Subheading,
} from '../../components/ui';

const STATUS_LABELS: Record<string, string> = {
  pending_verification: '이메일 인증 대기',
  pending_profile: '프로필 작성 대기',
  active: '활성',
  disabled: '비활성',
};

export default function ProfileScreen() {
  const { user } = useAuth();
  return user ? <Profile key={user.user_id} user={user} /> : null;
}
function Profile({ user }: { user: AuthUser }) {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onLogout = async () => {
    setBusy(true);
    try {
      await logout();
    } catch {
      setError('로그아웃하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen hasHeader>
      <View className="gap-5 py-2">
        <Heading>프로필</Heading>
        <ErrorBanner message={error} />

        <View className="gap-2 rounded-pv-group bg-surface-soft p-4">
          <Subheading>{user.nickname ?? '닉네임 미설정'}</Subheading>
          <Muted>로그인 계정</Muted>
          <Body>{user.email}</Body>
          <View className="flex-row flex-wrap gap-2 pt-1">
            <Badge label={STATUS_LABELS[user.status] ?? user.status} />
            {user.roles
              .filter((r) => r !== 'user')
              .map((r) => (
                <Badge key={r} label={r} />
              ))}
            {user.email_verified_at ? <Badge label="이메일 인증됨" /> : null}
          </View>
        </View>

        {user.status === 'pending_profile' && <AccountCompletion user={user} />}
        {section === 'password' && <AccountPassword user={user} />}
        {section === 'social' && <AccountConnections user={user} />}
        <View className="gap-2">
          {!user.has_avatar && <Muted>등록된 이미지 없음</Muted>}
          <AccountPhoto user={user} />
        </View>
        {section !== 'password' && <AccountPassword user={user} />}
        {section !== 'social' && <AccountConnections user={user} />}
        <Button label="로그아웃" variant="secondary" onPress={onLogout} loading={busy} />
      </View>
    </Screen>
  );
}
